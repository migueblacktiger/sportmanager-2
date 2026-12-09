import { ForbiddenException, ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';

export type JsonObject = Record<string, unknown>;

export function isJsonObject(value: unknown): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function isUserId(value: unknown): value is string {
  return typeof value === 'string' && /^[1-9][0-9]{0,18}$/.test(value) && BigInt(value) <= 9223372036854775807n;
}

export async function postInternal(
  url: string, body: object, authorization: string | undefined, timeout: number, serviceToken?: string, allowNotFound = false,
): Promise<Response> {
  if (!authorization || !/^Bearer [^\s]+$/i.test(authorization)) {
    throw new UnauthorizedException('Se requiere una sesión autenticada');
  }
  const headers: Record<string, string> = { Authorization: authorization, 'Content-Type': 'application/json' };
  if (serviceToken) headers['X-Chat-Service-Token'] = serviceToken;
  const unavailable = () => new ServiceUnavailableException('No fue posible validar la solicitud con el servicio interno');

  let response: Response;
  try {
    response = await fetch(url, {
      method: 'POST', headers, body: JSON.stringify(body), redirect: 'error', signal: AbortSignal.timeout(timeout),
    });
  } catch {
    throw unavailable();
  }
  if (response.status === 401) throw new UnauthorizedException('Sesión no válida o expirada');
  if (response.status === 403) throw new ForbiddenException('Operación no permitida');
  if (response.status !== 200 && !(allowNotFound && response.status === 404)) throw unavailable();
  return response;
}

export async function postInternalJson(
  url: string, body: object, authorization: string | undefined, timeout: number, serviceToken?: string,
): Promise<unknown> {
  const response = await postInternal(url, body, authorization, timeout, serviceToken);
  try {
    return await response.json();
  } catch {
    throw new ServiceUnavailableException('Respuesta interna no válida');
  }
}
