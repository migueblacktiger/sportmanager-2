import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import axios from 'axios';
import { PaymentMethodDirectoryUnavailableError } from './payment-methods.errors';

/**
 * Comprueba en ms_security (donde se registran los aficionados) que el usuario exista.
 *
 * Usa la ruta autenticada de identidad propia para evitar conceder lectura global de usuarios.
 * Un id distinto al del Bearer no se considera registrado para esta operacion.
 */
@Injectable()
export class FanRegistryClient {
  constructor(private readonly config: ConfigService) {}

  async isRegistered(fanId: number, authorization?: string): Promise<boolean> {
    const securityUrl = this.config.get<string>('MS_SECURITY')?.trim().replace(/\/+$/, '');
    if (!securityUrl) throw new PaymentMethodDirectoryUnavailableError();
    try {
      const response = await axios.get<unknown>(`${securityUrl}/api/auth/me`, {
        headers: authorization ? { Authorization: authorization } : {},
        timeout: this.config.getOrThrow<number>('SECURITY_TIMEOUT_MS'),
        maxRedirects: 0,
      });
      const data = response.data;
      if (response.status !== 200 || typeof data !== 'object' || data === null) {
        throw new PaymentMethodDirectoryUnavailableError();
      }
      const user = (data as Record<string, unknown>).user;
      if (typeof user !== 'object' || user === null) throw new PaymentMethodDirectoryUnavailableError();
      const userId = Number((user as Record<string, unknown>).id);
      if (!Number.isSafeInteger(userId) || userId < 1) throw new PaymentMethodDirectoryUnavailableError();
      return userId === fanId;
    } catch (error: unknown) {
      if (error instanceof PaymentMethodDirectoryUnavailableError) throw error;
      throw new PaymentMethodDirectoryUnavailableError();
    }
  }
}
