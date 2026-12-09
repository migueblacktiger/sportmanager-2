import { Raw } from 'typeorm';

const MAX_ID = 9223372036854775807n;

export function parseChatId(value: string): bigint {
  if (typeof value !== 'string' || !/^[1-9][0-9]{0,18}$/.test(value)) {
    throw new RangeError('Identificador de chat inválido');
  }
  const parsed = BigInt(value);
  if (parsed > MAX_ID) throw new RangeError('Identificador de chat fuera del rango BIGINT');
  return parsed;
}

export function exactChatId(value: string, parameter: string) {
  parseChatId(value);
  return Raw(column => `${column} = CAST(:${parameter} AS SIGNED)`, { [parameter]: value });
}
