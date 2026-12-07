import { Injectable, Logger } from '@nestjs/common';
import { BetSelection, BetStatus } from '../../bets/bets.constants';
import { NotificationSummaryDto } from '../../match-management/dto/managed-match-response.dto';
import { FanDirectoryClient } from '../../match-management/notifications/fan-directory.client';
import { MailMessage, MailSenderClient } from '../../match-management/notifications/mail-sender.client';
import { SettlementReason } from '../bet-settlements.constants';
import { BetNotificationsRepository } from '../repositories/bet-notifications.repository';

export interface RegisteredBetInfo {
  betId: number;
  fanId: number;
  homeTeamName: string;
  awayTeamName: string;
  scheduledAt: Date;
  selection: BetSelection;
  stake: number;
  odd: number;
  potentialPayout: number;
  paymentMethodName: string;
}

export interface SettledBetInfo {
  betId: number;
  fanId: number;
  homeTeamName: string;
  awayTeamName: string;
  scheduledAt: Date;
  selection: BetSelection;
  stake: number;
  odd: number;
  status: BetStatus.Won | BetStatus.Lost | BetStatus.Void;
  reason: SettlementReason;
  homeScore: number | null;
  awayScore: number | null;
  payout: number;
}

const BATCH_SIZE = 10;

const escapeHtml = (value: string): string => value
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

const money = (value: number): string => new Intl.NumberFormat('es-CO', {
  style: 'currency', currency: 'COP', minimumFractionDigits: 2, maximumFractionDigits: 2,
}).format(value);

const dateText = (date: Date): string => new Intl.DateTimeFormat('es-CO', {
  timeZone: 'America/Bogota', dateStyle: 'full', timeStyle: 'short',
}).format(date);

const selectionText = (selection: BetSelection, home: string, away: string): string => {
  if (selection === BetSelection.Home) return `Gana ${home}`;
  if (selection === BetSelection.Away) return `Gana ${away}`;
  return 'Empate';
};

const STATUS_WORD: Record<SettledBetInfo['status'], string> = {
  [BetStatus.Won]: 'ganada', [BetStatus.Lost]: 'perdida', [BetStatus.Void]: 'anulada',
};

/**
 * Notifica al aficionado por correo cuando su apuesta se registra y cuando se liquida. Reutiliza sin
 * modificarlos el directorio de aficionados (ms_security) y el adaptador de correo de HU-GC-06.
 * Nunca lanza: un fallo de correo no debe deshacer una apuesta ni una liquidacion ya confirmadas.
 */
@Injectable()
export class BetNotificationService {
  private readonly logger = new Logger(BetNotificationService.name);

  constructor(
    private readonly directory: FanDirectoryClient,
    private readonly mail: MailSenderClient,
    private readonly notifications: BetNotificationsRepository,
  ) {}

  async notifyBetRegistered(info: RegisteredBetInfo, authorization?: string): Promise<NotificationSummaryDto> {
    const title = `${info.homeTeamName} vs ${info.awayTeamName}`;
    await this.persistBetRegistered(info);
    return this.emailBetRegistered(info, authorization);
  }

  async persistBetRegistered(info: RegisteredBetInfo): Promise<void> {
    const match = `${info.homeTeamName} vs ${info.awayTeamName}`;
    await this.notifications.saveIdempotently([{
      betId: info.betId,
      fanId: info.fanId,
      eventType: 'registered',
      title: `Apuesta registrada: ${match}`,
      message: `Tu apuesta sobre ${match} fue registrada. Seleccion: ${
        selectionText(info.selection, info.homeTeamName, info.awayTeamName)
      }. Valor: ${money(info.stake)}. Cuota: ${info.odd.toFixed(2)}. Metodo de pago: ${info.paymentMethodName}.`,
      createdAt: new Date(),
    }]);
  }

  emailBetRegistered(info: RegisteredBetInfo, authorization?: string): Promise<NotificationSummaryDto> {
    const title = `${info.homeTeamName} vs ${info.awayTeamName}`;
    return this.dispatch([{ fanId: info.fanId, build: contact => this.message(contact, {
      subject: `Apuesta registrada: ${title}`,
      intro: `Tu apuesta sobre ${title} fue registrada correctamente.`,
      details: [
        `Partido: ${title}`,
        `Fecha: ${dateText(info.scheduledAt)} (hora de Colombia)`,
        `Tu seleccion: ${selectionText(info.selection, info.homeTeamName, info.awayTeamName)}`,
        `Valor apostado: ${money(info.stake)}`,
        `Cuota registrada: ${info.odd.toFixed(2)}`,
        `Valor a recibir si ganas: ${money(info.potentialPayout)}`,
        `Metodo de pago: ${info.paymentMethodName}`,
      ],
    }) }], authorization);
  }

  async notifyBetsSettled(infos: SettledBetInfo[], authorization?: string): Promise<NotificationSummaryDto> {
    await this.persistBetsSettled(infos);
    return this.emailBetsSettled(infos, authorization);
  }

  async persistBetsSettled(infos: SettledBetInfo[]): Promise<void> {
    await this.notifications.saveIdempotently(infos.map(info => {
      const title = `${info.homeTeamName} vs ${info.awayTeamName}`;
      const status = STATUS_WORD[info.status];
      const result = info.homeScore === null || info.awayScore === null
        ? ''
        : ` Resultado oficial: ${info.homeTeamName} ${info.homeScore} - ${info.awayScore} ${info.awayTeamName}.`;
      const payout = info.status === BetStatus.Won
        ? ` Valor pagado: ${money(info.payout)}.`
        : info.status === BetStatus.Lost
          ? ` Valor a pagar: ${money(info.payout)}.`
          : ` Valor devuelto: ${money(info.payout)}.`;
      return {
        betId: info.betId,
        fanId: info.fanId,
        eventType: 'settled' as const,
        title: `Apuesta ${status}: ${title}`,
        message: `Tu apuesta sobre ${title} quedo ${status}.${result}${payout}`,
        createdAt: new Date(),
      };
    }));
  }

  emailBetsSettled(infos: SettledBetInfo[], authorization?: string): Promise<NotificationSummaryDto> {
    return this.dispatch(
      infos.map(info => ({ fanId: info.fanId, build: contact => this.settledMessage(contact, info) })),
      authorization,
    );
  }

  private settledMessage(contact: Contact, info: SettledBetInfo): MailMessage {
    const title = `${info.homeTeamName} vs ${info.awayTeamName}`;
    const details = [`Partido: ${title}`, `Fecha: ${dateText(info.scheduledAt)} (hora de Colombia)`];
    if (info.homeScore !== null && info.awayScore !== null) {
      details.push(`Resultado oficial: ${info.homeTeamName} ${info.homeScore} - ${info.awayScore} ${info.awayTeamName}`);
    }
    details.push(
      `Tu seleccion: ${selectionText(info.selection, info.homeTeamName, info.awayTeamName)}`,
      `Valor apostado: ${money(info.stake)}`,
      `Cuota registrada: ${info.odd.toFixed(2)}`,
    );
    let intro: string;
    if (info.status === BetStatus.Won) {
      intro = `Tu apuesta sobre ${title} resulto ganadora.`;
      details.push(`Valor pagado: ${money(info.payout)}`);
    } else if (info.status === BetStatus.Lost) {
      intro = `Tu apuesta sobre ${title} resulto perdida.`;
      details.push(`Valor a pagar: ${money(info.payout)}`);
    } else {
      intro = info.reason === SettlementReason.BetCancelled
        ? `Tu apuesta sobre ${title} fue cancelada y quedo anulada.`
        : `El partido ${title} fue cancelado, por lo que tu apuesta quedo anulada.`;
      details.push(`Valor devuelto: ${money(info.payout)}`);
    }
    return this.message(contact, { subject: `Apuesta ${STATUS_WORD[info.status]}: ${title}`, intro, details });
  }

  private message(contact: Contact, content: { subject: string; intro: string; details: string[] }): MailMessage {
    const greeting = contact.name ? `Hola ${contact.name},` : 'Hola,';
    return {
      to: contact.email,
      subject: content.subject,
      text: [greeting, '', content.intro, '', ...content.details].join('\n'),
      html: `<p>${escapeHtml(greeting)}</p><p>${escapeHtml(content.intro)}</p><ul>${
        content.details.map(line => `<li>${escapeHtml(line)}</li>`).join('')}</ul>`,
    };
  }

  /** Un correo por mensaje (una apuesta puede liquidarse a la vez que otras del mismo aficionado). */
  private async dispatch(items: Pending[], authorization?: string): Promise<NotificationSummaryDto> {
    if (items.length === 0) return { recipients: 0, sent: 0, failed: 0, skipped: false };
    if (!this.directory.isConfigured() || !this.mail.isConfigured()) {
      this.logger.warn('Notificacion omitida: directorio de aficionados o MAIL_SERVICE_URL sin configurar');
      return { recipients: 0, sent: 0, failed: 0, skipped: true, reason: 'El envio de correos no esta configurado' };
    }
    try {
      const contacts = await this.directory.findContacts(items.map(item => item.fanId), authorization);
      const byFan = new Map(contacts.map(contact => [contact.id, contact]));
      const messages = items
        .map(item => ({ item, contact: byFan.get(item.fanId) }))
        .filter((entry): entry is { item: Pending; contact: Contact } => entry.contact !== undefined)
        .map(({ item, contact }) => item.build(contact));
      let sent = 0;
      let failed = 0;
      for (let index = 0; index < messages.length; index += BATCH_SIZE) {
        const results = await Promise.allSettled(
          messages.slice(index, index + BATCH_SIZE).map(message => this.mail.send(message)),
        );
        for (const result of results) {
          if (result.status === 'fulfilled') sent += 1;
          else failed += 1;
        }
      }
      if (failed > 0) this.logger.warn(`${failed} correos de apuestas no se pudieron enviar`);
      return { recipients: messages.length, sent, failed, skipped: false };
    } catch (error: unknown) {
      this.logger.error(
        'No se pudo notificar a los aficionados sobre sus apuestas',
        error instanceof Error ? error.stack : String(error),
      );
      return {
        recipients: 0, sent: 0, failed: 0, skipped: false,
        reason: 'No fue posible notificar a los aficionados',
      };
    }
  }
}

interface Contact { id: number; email: string; name?: string }
interface Pending { fanId: number; build: (contact: Contact) => MailMessage }
