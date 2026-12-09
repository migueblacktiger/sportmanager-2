export const COMMUNICATION_HTTP_METHODS = ['GET', 'POST', 'PUT'];

function port(value: unknown, fallback: number, key: string): number {
  const text = String(value ?? fallback);
  const number = Number(text);
  if (!/^\d+$/.test(text) || !Number.isInteger(number) || number < 1 || number > 65535) {
    throw new Error(`${key} debe ser un entero entre 1 y 65535`);
  }
  return number;
}

export function validateEnvironment(env: Record<string, unknown>): Record<string, unknown> {
  for (const key of ['DB_USERNAME', 'DB_PASSWORD']) {
    if (typeof env[key] !== 'string' || !(env[key] as string).trim()) {
      throw new Error(`${key} es obligatoria`);
    }
  }
  return {
    ...env,
    PORT: port(env.PORT, 3002, 'PORT'),
    DB_HOST: env.DB_HOST ?? '127.0.0.1',
    DB_PORT: port(env.DB_PORT, 3306, 'DB_PORT'),
    DB_DATABASE: env.DB_DATABASE ?? 'sportmanager_comunicacion_db',
  };
}

export function validateChatIntegrationEnvironment(env: Record<string, unknown>): Record<string, unknown> {
  const origins = Object.fromEntries(['MS_SECURITY', 'MS_NEGOCIO'].map(key => {
    const url = URL.parse(String(env[key] ?? ''));
    if (!url || !['http:', 'https:'].includes(url.protocol) || url.username || url.password
      || url.pathname !== '/' || url.search || url.hash) {
      throw new Error(`${key} debe ser un origen HTTP(S) sin ruta ni credenciales`);
    }
    return [key, url.origin];
  }));
  for (const key of ['CHAT_SECURITY_TOKEN', 'CHAT_NEGOCIO_TOKEN']) {
    if (typeof env[key] !== 'string' || !/^[A-Za-z0-9_-]{43,128}$/.test(env[key])) {
      throw new Error(`${key} debe ser una credencial interna de 43 a 128 caracteres base64url o hexadecimales`);
    }
  }
  if (env.CHAT_SECURITY_TOKEN === env.CHAT_NEGOCIO_TOKEN) {
    throw new Error('Configura una credencial distinta para cada servicio destinatario');
  }
  const corsOrigins = String(env.CORS_ORIGINS ?? 'http://localhost:4200,http://127.0.0.1:4200').split(',').map(value => {
    const url = URL.parse(value.trim());
    if (!url || !['http:', 'https:'].includes(url.protocol) || url.username || url.password
      || url.pathname !== '/' || url.search || url.hash) {
      throw new Error('CORS_ORIGINS debe contener orígenes HTTP(S) explícitos');
    }
    return url.origin;
  });
  return {
    ...env, ...origins, CORS_ORIGINS: [...new Set(corsOrigins)],
    CHAT_INTERNAL_TIMEOUT_MS: port(env.CHAT_INTERNAL_TIMEOUT_MS, 5000, 'CHAT_INTERNAL_TIMEOUT_MS'),
    CHAT_SOCKET_TICKET_TTL_MS: port(env.CHAT_SOCKET_TICKET_TTL_MS, 30_000, 'CHAT_SOCKET_TICKET_TTL_MS'),
    CHAT_SOCKET_REVALIDATE_MS: port(env.CHAT_SOCKET_REVALIDATE_MS, 30_000, 'CHAT_SOCKET_REVALIDATE_MS'),
  };
}
