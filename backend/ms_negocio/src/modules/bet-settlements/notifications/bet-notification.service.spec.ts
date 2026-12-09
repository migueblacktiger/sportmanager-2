import { Logger } from '@nestjs/common';
import { BetSelection, BetStatus } from '../../bets/bets.constants';
import { FanDirectoryClient } from '../../match-management/notifications/fan-directory.client';
import { MailSenderClient } from '../../match-management/notifications/mail-sender.client';
import { SettlementReason } from '../bet-settlements.constants';
import { BetNotificationsRepository } from '../repositories/bet-notifications.repository';
import { BetNotificationService, RegisteredBetInfo, SettledBetInfo } from './bet-notification.service';

const registered: RegisteredBetInfo = {
  betId: 7, fanId: 8, homeTeamName: 'Rojos <A>', awayTeamName: 'Azules',
  scheduledAt: new Date('2027-01-10T20:00:00.000Z'),
  selection: BetSelection.Home, stake: 10000, odd: 1.85, potentialPayout: 18500, paymentMethodName: 'Visa 4242',
};

function settled(overrides: Partial<SettledBetInfo> = {}): SettledBetInfo {
  return {
    betId: 7, fanId: 8, homeTeamName: 'Rojos', awayTeamName: 'Azules',
    scheduledAt: new Date('2027-01-10T20:00:00.000Z'),
    selection: BetSelection.Home, stake: 10000, odd: 1.85, status: BetStatus.Won,
    reason: SettlementReason.MatchFinished, homeScore: 2, awayScore: 1, payout: 18500, ...overrides,
  };
}

describe('BetNotificationService', () => {
  const directory = { isConfigured: jest.fn(), findContacts: jest.fn() };
  const mail = { isConfigured: jest.fn(), send: jest.fn() };
  const notifications = { saveIdempotently: jest.fn() };
  let service: BetNotificationService;

  beforeEach(() => {
    jest.resetAllMocks();
    jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    directory.isConfigured.mockReturnValue(true);
    mail.isConfigured.mockReturnValue(true);
    mail.send.mockResolvedValue(undefined);
    notifications.saveIdempotently.mockResolvedValue(undefined);
    directory.findContacts.mockResolvedValue([{ id: 8, email: 'ana@example.com', name: 'Ana' }]);
    service = new BetNotificationService(
      directory as unknown as FanDirectoryClient, mail as unknown as MailSenderClient,
      notifications as unknown as BetNotificationsRepository,
    );
  });

  it('emails the fan when the bet is registered, escaping the html and forwarding the token', async () => {
    await expect(service.notifyBetRegistered(registered, 'Bearer t')).resolves.toEqual({
      recipients: 1, sent: 1, failed: 0, skipped: false,
    });
    expect(directory.findContacts).toHaveBeenCalledWith([8], 'Bearer t');
    expect(notifications.saveIdempotently).toHaveBeenCalledWith([
      expect.objectContaining({ betId: 7, fanId: 8, eventType: 'registered' }),
    ]);
    const message = mail.send.mock.calls[0][0] as { to: string; subject: string; text: string; html: string };
    expect(message.to).toBe('ana@example.com');
    expect(message.subject).toBe('Apuesta registrada: Rojos <A> vs Azules');
    expect(message.text).toContain('Hola Ana,');
    expect(message.text).toContain('Cuota registrada: 1.85');
    expect(message.text).toContain('Metodo de pago: Visa 4242');
    expect(message.html).toContain('Rojos &lt;A&gt; vs Azules');
    expect(message.html).not.toContain('<A>');
  });

  it('emails a won bet with the paid value and the official result', async () => {
    await service.notifyBetsSettled([settled()]);
    expect(notifications.saveIdempotently).toHaveBeenCalledWith([
      expect.objectContaining({ betId: 7, fanId: 8, eventType: 'settled' }),
    ]);
    const message = mail.send.mock.calls[0][0] as { subject: string; text: string };
    expect(message.subject).toBe('Apuesta ganada: Rojos vs Azules');
    expect(message.text).toContain('Resultado oficial: Rojos 2 - 1 Azules');
    expect(message.text).toMatch(/Valor pagado: .*18\.500,00/);
  });

  it('emails a lost bet with a zero payout', async () => {
    await service.notifyBetsSettled([settled({ status: BetStatus.Lost, payout: 0, homeScore: 0, awayScore: 1 })]);
    const message = mail.send.mock.calls[0][0] as { subject: string; text: string };
    expect(message.subject).toBe('Apuesta perdida: Rojos vs Azules');
    expect(message.text).toMatch(/Valor a pagar: .*0,00/);
  });

  it('emails a voided bet with the refund, distinguishing a cancelled match from a cancelled bet', async () => {
    await service.notifyBetsSettled([
      settled({ status: BetStatus.Void, reason: SettlementReason.MatchCancelled, homeScore: null, awayScore: null, payout: 10000 }),
      settled({ status: BetStatus.Void, reason: SettlementReason.BetCancelled, homeScore: null, awayScore: null, payout: 10000 }),
    ]);
    const [first, second] = mail.send.mock.calls.map(call => call[0] as { subject: string; text: string });
    expect(first.subject).toBe('Apuesta anulada: Rojos vs Azules');
    expect(first.text).toContain('fue cancelado, por lo que tu apuesta quedo anulada');
    expect(first.text).toMatch(/Valor devuelto: .*10\.000,00/);
    expect(first.text).not.toContain('Resultado oficial');
    expect(second.text).toContain('fue cancelada y quedo anulada');
  });

  it('sends one email per bet and skips fans without a contact', async () => {
    directory.findContacts.mockResolvedValue([{ id: 8, email: 'ana@example.com' }]);
    await expect(service.notifyBetsSettled([settled(), settled({ stake: 500 }), settled({ fanId: 99 })]))
      .resolves.toEqual({ recipients: 2, sent: 2, failed: 0, skipped: false });
    expect(directory.findContacts).toHaveBeenCalledWith([8, 8, 99], undefined);
  });

  it('counts failed emails without throwing', async () => {
    mail.send.mockRejectedValue(new Error('smtp'));
    await expect(service.notifyBetsSettled([settled()])).resolves.toEqual({
      recipients: 1, sent: 0, failed: 1, skipped: false,
    });
  });

  it('is skipped, without querying anything, when the adapters are not configured', async () => {
    mail.isConfigured.mockReturnValue(false);
    await expect(service.notifyBetRegistered(registered)).resolves.toMatchObject({ skipped: true, sent: 0 });
    expect(directory.findContacts).not.toHaveBeenCalled();
  });

  it('never throws when the directory fails', async () => {
    directory.findContacts.mockRejectedValue(new Error('ms_security down'));
    await expect(service.notifyBetsSettled([settled()])).resolves.toMatchObject({
      sent: 0, reason: 'No fue posible notificar a los aficionados',
    });
  });

  it('does nothing without settlements', async () => {
    await expect(service.notifyBetsSettled([])).resolves.toEqual({ recipients: 0, sent: 0, failed: 0, skipped: false });
    expect(directory.findContacts).not.toHaveBeenCalled();
  });
});
