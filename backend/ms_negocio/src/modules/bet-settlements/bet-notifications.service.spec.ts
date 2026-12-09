import { BetNotificationNotFoundError, BetsFanNotRegisteredError } from '../bets/bets.errors';
import { FanRegistryClient } from '../payment-methods/fan-registry.client';
import { BetNotification } from './entities/bet-notification.entity';
import { BetNotificationsService } from './bet-notifications.service';
import { BetNotificationsRepository } from './repositories/bet-notifications.repository';

describe('BetNotificationsService', () => {
  const repository = { findByFan: jest.fn(), markRead: jest.fn() };
  const registry = { isRegistered: jest.fn() };
  let service: BetNotificationsService;

  const notification = (overrides: Partial<BetNotification> = {}) => Object.assign(new BetNotification(), {
    id: 12, betId: 7, fanId: 8, eventType: 'registered', title: 'Apuesta registrada',
    message: 'Tu apuesta fue registrada.', createdAt: new Date('2026-12-01T10:00:00.000Z'),
    readAt: null, ...overrides,
  });

  beforeEach(() => {
    jest.resetAllMocks();
    registry.isRegistered.mockResolvedValue(true);
    service = new BetNotificationsService(
      repository as unknown as BetNotificationsRepository,
      registry as unknown as FanRegistryClient,
    );
  });

  it('lists only the registered fan notifications and maps timestamps', async () => {
    repository.findByFan.mockResolvedValue([notification()]);

    await expect(service.findByFan(8, 'Bearer t')).resolves.toEqual([{
      id: 12, betId: 7, eventType: 'registered', title: 'Apuesta registrada',
      message: 'Tu apuesta fue registrada.', createdAt: '2026-12-01T10:00:00.000Z', readAt: null,
    }]);
    expect(registry.isRegistered).toHaveBeenCalledWith(8, 'Bearer t');
    expect(repository.findByFan).toHaveBeenCalledWith(8);
  });

  it('refuses an unregistered fan without reading notifications', async () => {
    registry.isRegistered.mockResolvedValue(false);

    await expect(service.findByFan(8)).rejects.toBeInstanceOf(BetsFanNotRegisteredError);
    expect(repository.findByFan).not.toHaveBeenCalled();
  });

  it('marks a notification read only in the requesting fan scope', async () => {
    repository.markRead.mockResolvedValue(notification({ readAt: new Date('2026-12-02T10:00:00.000Z') }));

    await expect(service.markRead(8, 12, 'Bearer t')).resolves.toMatchObject({
      id: 12, betId: 7, readAt: '2026-12-02T10:00:00.000Z',
    });
    expect(repository.markRead).toHaveBeenCalledWith(12, 8, expect.any(Date));
  });

  it('does not disclose a notification owned by another fan', async () => {
    repository.markRead.mockResolvedValue(null);

    await expect(service.markRead(8, 12)).rejects.toBeInstanceOf(BetNotificationNotFoundError);
    expect(repository.markRead).toHaveBeenCalledWith(12, 8, expect.any(Date));
  });
});
