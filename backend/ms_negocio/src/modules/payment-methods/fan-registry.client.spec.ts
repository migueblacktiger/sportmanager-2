import axios, { AxiosHeaders, type AxiosResponse } from 'axios';
import type { ConfigService } from '@nestjs/config';
import { FanRegistryClient } from './fan-registry.client';
import { PaymentMethodDirectoryUnavailableError } from './payment-methods.errors';

const response = (data: unknown, status = 200): AxiosResponse<unknown> => ({
  data, status, statusText: 'OK', headers: new AxiosHeaders(), config: { headers: new AxiosHeaders() },
});

describe('FanRegistryClient', () => {
  const values: Record<string, string | number | undefined> = {
    MS_SECURITY: 'http://localhost:8181/', SECURITY_TIMEOUT_MS: 5000,
  };
  const config = {
    get: jest.fn((key: string) => values[key]),
    getOrThrow: jest.fn((key: string) => values[key]),
  };
  let client: FanRegistryClient;

  beforeEach(() => {
    jest.resetAllMocks();
    values.MS_SECURITY = 'http://localhost:8181/';
    config.get.mockImplementation((key: string) => values[key]);
    config.getOrThrow.mockImplementation((key: string) => values[key]);
    client = new FanRegistryClient(config as unknown as ConfigService);
  });

  afterEach(() => jest.restoreAllMocks());

  it('confirms a registered user with the caller token', async () => {
    const request = jest.spyOn(axios, 'get').mockResolvedValueOnce(response({ user: { id: 12, name: 'Ana' } }));
    await expect(client.isRegistered(12, 'Bearer abc')).resolves.toBe(true);
    expect(request).toHaveBeenCalledWith('http://localhost:8181/api/auth/me', expect.objectContaining({
      headers: { Authorization: 'Bearer abc' }, timeout: 5000, maxRedirects: 0,
    }));
  });

  it('does not confirm a different authenticated user as the requested fan', async () => {
    jest.spyOn(axios, 'get').mockResolvedValueOnce(response({ user: { id: 3 } }));
    await expect(client.isRegistered(12, 'Bearer abc')).resolves.toBe(false);
  });

  it('fails closed when the identity endpoint rejects the token or is unavailable', async () => {
    jest.spyOn(axios, 'get').mockRejectedValueOnce({ isAxiosError: true, response: { status: 401 } });
    await expect(client.isRegistered(99, 'Bearer abc')).rejects.toBeInstanceOf(PaymentMethodDirectoryUnavailableError);
  });

  it('fails closed on network errors, other statuses and unexpected bodies', async () => {
    jest.spyOn(axios, 'get').mockRejectedValueOnce(new Error('ECONNREFUSED'));
    await expect(client.isRegistered(1, 'Bearer abc')).rejects.toBeInstanceOf(PaymentMethodDirectoryUnavailableError);
    jest.spyOn(axios, 'get').mockRejectedValueOnce({ isAxiosError: true, response: { status: 500 } });
    await expect(client.isRegistered(1, 'Bearer abc')).rejects.toBeInstanceOf(PaymentMethodDirectoryUnavailableError);
    jest.spyOn(axios, 'get').mockResolvedValueOnce(response({ user: { name: 'Ana' } }));
    await expect(client.isRegistered(1, 'Bearer abc')).rejects.toBeInstanceOf(PaymentMethodDirectoryUnavailableError);
    jest.spyOn(axios, 'get').mockResolvedValueOnce(response('<html>'));
    await expect(client.isRegistered(1, 'Bearer abc')).rejects.toBeInstanceOf(PaymentMethodDirectoryUnavailableError);
  });

  it('is unavailable when MS_SECURITY is not configured', async () => {
    delete values.MS_SECURITY;
    await expect(client.isRegistered(1, 'Bearer abc')).rejects.toBeInstanceOf(PaymentMethodDirectoryUnavailableError);
  });
});
