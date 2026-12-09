import { createHmac, timingSafeEqual } from 'node:crypto';
import { BadRequestException, ForbiddenException, Injectable, ServiceUnavailableException } from '@nestjs/common';
import type { PaymentChannel } from './entities/ticket-payment.entity';

type Json = Record<string, unknown>;
export interface CheckoutItem { id: string; title: string; quantity: number; unit_price: number }
export interface PaymentNotification { paymentId: unknown; signature?: string; requestId?: string; body: unknown }
export interface VerifiedPayment {
  invoice: string;
  reference: string;
  transactionId: string;
  amount: string;
  status: 'APPROVED' | 'PENDING' | 'REJECTED';
  channel: PaymentChannel;
  preferenceId?: string;
}

function object(value: unknown): Json {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Json : {};
}

function decimalId(value: unknown): string {
  if (typeof value === 'number' && Number.isSafeInteger(value) && value > 0) return String(value);
  return typeof value === 'string' && /^[1-9]\d{0,29}$/.test(value) ? value : '';
}

@Injectable()
export class MercadoPagoClient {
  configuration() {
    const { MERCADO_PAGO_TEST_MODE, MERCADO_PAGO_ACCESS_TOKEN, MERCADO_PAGO_COLLECTOR_ID,
      MERCADO_PAGO_WEBHOOK_SECRET, MERCADO_PAGO_RETURN_URL } = process.env;
    const collectorId = decimalId(MERCADO_PAGO_COLLECTOR_ID);
    const returnUrl = MERCADO_PAGO_RETURN_URL ? URL.parse(MERCADO_PAGO_RETURN_URL) : undefined;
    if (MERCADO_PAGO_TEST_MODE !== 'true' || !MERCADO_PAGO_ACCESS_TOKEN || !collectorId
      || (MERCADO_PAGO_RETURN_URL && (returnUrl?.protocol !== 'https:' || returnUrl.username || returnUrl.password
        || ['localhost', '127.0.0.1', '[::1]'].includes(returnUrl.hostname)))) {
      throw new ServiceUnavailableException('Checkout de pruebas de Mercado Pago sin configurar');
    }
    return { token: MERCADO_PAGO_ACCESS_TOKEN, collectorId,
      secret: MERCADO_PAGO_WEBHOOK_SECRET, returnUrl: returnUrl?.href };
  }

  async createPreference(invoice: string, items: CheckoutItem[], channel: PaymentChannel, expiresAt: Date) {
    const { token, collectorId, returnUrl } = this.configuration();
    const disabled = channel === 'pse'
      ? ['credit_card', 'debit_card', 'prepaid_card', 'ticket', 'atm', 'account_money', 'digital_currency']
      : ['bank_transfer', 'ticket', 'atm', 'account_money', 'prepaid_card', 'digital_currency'];
    const result = await this.request('/checkout/preferences', token, {
      items: items.map(item => ({ ...item, currency_id: 'COP' })),
      external_reference: invoice, expires: true, expiration_date_to: expiresAt.toISOString(),
      ...(returnUrl ? { back_urls: { success: returnUrl, pending: returnUrl, failure: returnUrl } } : {}),
      payment_methods: { excluded_payment_types: disabled.map(id => ({ id })),
        ...(channel === 'pse' ? { default_payment_method_id: 'pse' } : { installments: 1 }) },
    });
    const url = typeof result.sandbox_init_point === 'string' ? URL.parse(result.sandbox_init_point) : null;
    if (typeof result.id !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(result.id)
      || decimalId(result.collector_id) !== collectorId || result.external_reference !== invoice
      || url?.protocol !== 'https:' || url.username || url.password || url.port
      || !['sandbox.mercadopago.com', 'sandbox.mercadopago.com.co'].includes(url.hostname)
      || url.href.length > 2048) {
      throw new ServiceUnavailableException('Mercado Pago no entregó una preferencia de pruebas válida');
    }
    return { preferenceId: result.id, checkoutUrl: url.href };
  }

  async verify(notification: PaymentNotification): Promise<VerifiedPayment> {
    const { secret } = this.configuration();
    if (!secret) throw new ForbiddenException('Webhook de Mercado Pago deshabilitado');
    const paymentId = decimalId(notification.paymentId);
    const body = object(notification.body);
    const requestId = notification.requestId;
    const parts = (notification.signature ?? '').split(',').map(part => part.trim());
    const timestamps = parts.filter(part => part.startsWith('ts='));
    const hashes = parts.filter(part => part.startsWith('v1='));
    const ts = timestamps[0]?.slice(3);
    const hash = hashes[0]?.slice(3);
    if (!paymentId || !requestId || !/^[a-zA-Z0-9_-]{1,128}$/.test(requestId)
      || timestamps.length !== 1 || hashes.length !== 1 || !ts || !/^\d{1,16}$/.test(ts)
      || !hash || !/^[a-f0-9]{64}$/i.test(hash)) {
      throw new ForbiddenException('Firma de Mercado Pago incompleta');
    }
    const manifest = 'id:' + paymentId + ';request-id:' + requestId + ';ts:' + ts + ';';
    if (!timingSafeEqual(createHmac('sha256', secret).update(manifest).digest(), Buffer.from(hash, 'hex'))) {
      throw new ForbiddenException('Firma de Mercado Pago inválida');
    }
    if (body.type !== 'payment' || decimalId(object(body.data).id) !== paymentId) {
      throw new BadRequestException('Notificación de pago inconsistente');
    }

    return this.readPayment(paymentId);
  }

  async searchPayments(invoice: string, signal?: AbortSignal): Promise<{ id: string; approved: boolean }[]> {
    const { token, collectorId } = this.configuration();
    const query = new URLSearchParams({
      external_reference: invoice, 'collector.id': collectorId, sort: 'date_created',
      criteria: 'desc', range: 'date_created', limit: '20',
    });
    const result = await this.request('/v1/payments/search?' + query, token, undefined, signal);
    if (!Array.isArray(result.results)) {
      throw new ServiceUnavailableException('Mercado Pago no entregó una lista de pagos válida');
    }
    const candidates = new Map<string, { id: string; approved: boolean }>();
    for (const value of result.results.slice(0, 20)) {
      const row = object(value);
      const id = decimalId(row.id);
      if (id && row.external_reference === invoice) {
        candidates.set(id, { id, approved: row.status === 'approved' });
      }
    }
    return [...candidates.values()].sort((left, right) => Number(right.approved) - Number(left.approved));
  }

  async readPayment(id: string, signal?: AbortSignal): Promise<VerifiedPayment> {
    const { token, collectorId } = this.configuration();
    const paymentId = decimalId(id);
    if (!paymentId) throw new BadRequestException('ID de pago inválido');
    const payment = await this.request('/v1/payments/' + paymentId, token, undefined, signal);
    const invoice = payment.external_reference;
    const amount = String(payment.transaction_amount);
    const channel = payment.payment_type_id === 'bank_transfer' && payment.payment_method_id === 'pse' ? 'pse'
      : ['credit_card', 'debit_card'].includes(String(payment.payment_type_id))
          && typeof payment.payment_method_id === 'string' && payment.payment_method_id ? 'card' : null;
    if (decimalId(payment.id) !== paymentId || payment.live_mode !== false
      || decimalId(payment.collector_id) !== collectorId || payment.currency_id !== 'COP'
      || typeof invoice !== 'string' || !/^SM-[a-f0-9]{32}$/.test(invoice)
      || !/^\d{1,16}(?:\.0{1,2})?$/.test(amount) || !channel) {
      throw new BadRequestException('El pago no corresponde al comercio de pruebas o al canal permitido');
    }
    const status = payment.status === 'approved' ? 'APPROVED'
      : ['pending', 'in_process', 'authorized', 'in_mediation'].includes(String(payment.status)) ? 'PENDING'
      : ['rejected', 'cancelled', 'refunded', 'charged_back'].includes(String(payment.status)) ? 'REJECTED' : null;
    if (!status) throw new BadRequestException('Estado de Mercado Pago no admitido');
    let preferenceId: string | undefined;
    if (status === 'APPROVED') {
      const orderId = decimalId(object(payment.order).id);
      if (!orderId) throw new ServiceUnavailableException('Orden comercial de Mercado Pago pendiente de verificación');
      const order = await this.request('/merchant_orders/' + orderId, token, undefined, signal);
      if (decimalId(order.id) !== orderId || decimalId(object(order.collector).id) !== collectorId
        || order.external_reference !== invoice || typeof order.preference_id !== 'string' || !order.preference_id) {
        throw new BadRequestException('La orden comercial no corresponde a la factura');
      }
      preferenceId = order.preference_id;
    }
    const reference = 'MP-' + paymentId;
    return { invoice, reference, transactionId: reference, amount: BigInt(amount.split('.')[0]).toString(),
      status, channel, preferenceId };
  }

  private async request(path: string, token: string, body?: Json, signal?: AbortSignal): Promise<Json> {
    try {
      const response = await fetch('https://api.mercadopago.com' + path, {
        method: body ? 'POST' : 'GET', redirect: 'error', signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(8000)]) : AbortSignal.timeout(8000),
        headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: body ? JSON.stringify(body) : undefined,
      });
      if (response.ok) return object(await response.json());
    } catch {
      // Do not expose credentials or personal information from provider errors.
    }
    throw new ServiceUnavailableException('Mercado Pago no respondió correctamente');
  }
}
