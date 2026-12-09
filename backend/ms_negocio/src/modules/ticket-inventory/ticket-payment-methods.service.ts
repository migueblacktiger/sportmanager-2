import { ConflictException, HttpException, Injectable } from '@nestjs/common';
import { PaymentMethodError } from '../payment-methods/payment-methods.errors';
import { PaymentMethodsService } from '../payment-methods/payment-methods.service';
import type { PaymentChannel } from './entities/ticket-payment.entity';

function channelFor(type: string): PaymentChannel | null {
  if (type === 'credit_card' || type === 'debit_card') return 'card';
  if (type === 'bank_account') return 'pse';
  return null;
}

function walletOwner(userId: string): number | null {
  if (!/^[1-9]\d{0,18}$/.test(userId) || BigInt(userId) > 2147483647n) return null;
  // The wallet still uses INT. Guard before conversion so an out-of-range User.id never aliases another owner.
  return Number(userId);
}

@Injectable()
export class TicketPaymentMethodsService {
  constructor(private readonly paymentMethods: PaymentMethodsService) {}

  async list(userId: string) {
    const owner = walletOwner(userId);
    if (owner === null) return [];
    const methods = await this.paymentMethods.findUsableForOwner(owner);
    return methods.flatMap(method => {
      const channel = channelFor(method.type);
      return channel ? [{ id: method.id, label: method.alias || method.displayName, channel }] : [];
    });
  }

  async authorize(userId: string, id: number, channel: PaymentChannel): Promise<void> {
    const owner = walletOwner(userId);
    if (owner === null) throw new ConflictException('La cuenta no tiene un método compatible registrado');
    try {
      const method = await this.paymentMethods.assertUsable(owner, id);
      if (channelFor(method.type) !== channel) throw new ConflictException('El método no corresponde al canal seleccionado');
    } catch (error) {
      if (error instanceof PaymentMethodError) throw new HttpException(error.message, error.status);
      throw error;
    }
  }
}
