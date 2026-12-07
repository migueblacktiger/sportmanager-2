import type { CreatePaymentMethodDto } from './dto/create-payment-method.dto';
import type { UpdatePaymentMethodDto } from './dto/update-payment-method.dto';
import { BankAccountType, CARD_TYPES, CardBrand, MAX_DATABASE_ID, PaymentMethodType } from './payment-methods.constants';
import { PaymentMethodInputInvalidError } from './payment-methods.errors';

type TypeField =
  | 'holderName' | 'brand' | 'lastDigits' | 'expirationMonth' | 'expirationYear'
  | 'bankName' | 'accountType' | 'walletProvider' | 'phoneNumber';

const ALL_TYPE_FIELDS: readonly TypeField[] = [
  'holderName', 'brand', 'lastDigits', 'expirationMonth', 'expirationYear',
  'bankName', 'accountType', 'walletProvider', 'phoneNumber',
];

const CARD_FIELDS: readonly TypeField[] = ['holderName', 'brand', 'lastDigits', 'expirationMonth', 'expirationYear'];

/** Datos obligatorios por tipo; todo campo que no figure aqui esta prohibido para ese tipo. */
export const REQUIRED_FIELDS: Readonly<Record<PaymentMethodType, readonly TypeField[]>> = {
  [PaymentMethodType.CreditCard]: CARD_FIELDS,
  [PaymentMethodType.DebitCard]: CARD_FIELDS,
  [PaymentMethodType.BankAccount]: ['holderName', 'bankName', 'accountType', 'lastDigits'],
  [PaymentMethodType.DigitalWallet]: ['holderName', 'walletProvider', 'phoneNumber'],
};

export interface PaymentMethodInput {
  type: PaymentMethodType;
  alias: string | null;
  holderName: string;
  brand: CardBrand | null;
  lastDigits: string | null;
  expirationMonth: number | null;
  expirationYear: number | null;
  bankName: string | null;
  accountType: BankAccountType | null;
  walletProvider: string | null;
  phoneNumber: string | null;
  fingerprint: string;
}

export interface PaymentMethodChanges {
  alias?: string | null;
  holderName?: string;
  expirationMonth?: number;
  expirationYear?: number;
  accountType?: BankAccountType;
  isDefault?: boolean;
}

export interface ExpirableMethod {
  type: PaymentMethodType;
  expirationMonth: number | null;
  expirationYear: number | null;
}

export function validateId(id: number): void {
  if (!Number.isSafeInteger(id) || id < 1 || id > MAX_DATABASE_ID) {
    throw new PaymentMethodInputInvalidError('El identificador debe ser un entero positivo de hasta 2147483647');
  }
}

export function normalizeText(value: string): string {
  return value.trim().replace(/\s+/gu, ' ');
}

export function isCard(type: PaymentMethodType): boolean {
  return CARD_TYPES.includes(type);
}

/** Mes y ano actuales en Bogota (UTC-5, sin horario de verano), que es el calendario del proyecto. */
export function currentMonth(now: Date): { year: number; month: number } {
  const local = new Date(now.getTime() - 5 * 60 * 60 * 1000);
  return { year: local.getUTCFullYear(), month: local.getUTCMonth() + 1 };
}

/** Una tarjeta es valida durante todo su mes de vencimiento. */
export function isExpired(month: number, year: number, now: Date): boolean {
  const current = currentMonth(now);
  return year < current.year || (year === current.year && month < current.month);
}

export function isMethodExpired(method: ExpirableMethod, now: Date): boolean | null {
  if (!isCard(method.type)) return null;
  if (method.expirationMonth === null || method.expirationYear === null) return null;
  return isExpired(method.expirationMonth, method.expirationYear, now);
}

function fingerprintOf(input: Omit<PaymentMethodInput, 'fingerprint'>): string {
  switch (input.type) {
    case PaymentMethodType.CreditCard:
    case PaymentMethodType.DebitCard:
      return `${input.type}|${input.brand}|${input.lastDigits}`;
    case PaymentMethodType.BankAccount:
      return `${input.type}|${input.bankName?.toLowerCase()}|${input.lastDigits}`;
    case PaymentMethodType.DigitalWallet:
      return `${input.type}|${input.walletProvider?.toLowerCase()}|${input.phoneNumber?.replace(/^\+/, '')}`;
  }
}

/**
 * Valida los datos obligatorios segun el tipo, rechaza los que no corresponden y normaliza el texto.
 * Reune todos los problemas en un unico error 400.
 */
export function normalizeCreate(dto: CreatePaymentMethodDto, now: Date): PaymentMethodInput {
  const required = REQUIRED_FIELDS[dto.type];
  if (!required) throw new PaymentMethodInputInvalidError('El tipo de metodo de pago no es valido');
  const problems: string[] = [];
  for (const field of required) {
    if (dto[field] === undefined) problems.push(`${field} es obligatorio para ${dto.type}`);
  }
  for (const field of ALL_TYPE_FIELDS.filter(item => !required.includes(item))) {
    if (dto[field] !== undefined) problems.push(`${field} no corresponde al tipo ${dto.type}`);
  }
  if (problems.length === 0 && isCard(dto.type)
      && isExpired(dto.expirationMonth as number, dto.expirationYear as number, now)) {
    problems.push('La tarjeta esta vencida');
  }
  if (problems.length > 0) throw new PaymentMethodInputInvalidError(problems.join('; '));

  const base = {
    type: dto.type,
    alias: dto.alias === undefined ? null : normalizeText(dto.alias),
    holderName: normalizeText(dto.holderName as string),
    brand: dto.brand ?? null,
    lastDigits: dto.lastDigits ?? null,
    expirationMonth: dto.expirationMonth ?? null,
    expirationYear: dto.expirationYear ?? null,
    bankName: dto.bankName === undefined ? null : normalizeText(dto.bankName),
    accountType: dto.accountType ?? null,
    walletProvider: dto.walletProvider === undefined ? null : normalizeText(dto.walletProvider),
    phoneNumber: dto.phoneNumber ?? null,
  };
  if (base.alias === '') base.alias = null;
  return { ...base, fingerprint: fingerprintOf(base) };
}

/** Valida los cambios de una actualizacion contra el tipo del metodo y devuelve los valores normalizados. */
export function normalizeUpdate(
  method: ExpirableMethod,
  dto: UpdatePaymentMethodDto,
  now: Date,
): PaymentMethodChanges {
  const changes: PaymentMethodChanges = {};
  const problems: string[] = [];
  if (dto.alias !== undefined) changes.alias = dto.alias === null ? null : (normalizeText(dto.alias) || null);
  if (dto.holderName !== undefined) changes.holderName = normalizeText(dto.holderName);
  if (dto.isDefault !== undefined) changes.isDefault = dto.isDefault;
  if (dto.expirationMonth !== undefined || dto.expirationYear !== undefined) {
    if (!isCard(method.type)) {
      problems.push(`La fecha de vencimiento no corresponde al tipo ${method.type}`);
    } else {
      const month = dto.expirationMonth ?? (method.expirationMonth as number);
      const year = dto.expirationYear ?? (method.expirationYear as number);
      if (isExpired(month, year, now)) problems.push('La fecha de vencimiento indicada ya paso');
      changes.expirationMonth = month;
      changes.expirationYear = year;
    }
  }
  if (dto.accountType !== undefined) {
    if (method.type !== PaymentMethodType.BankAccount) {
      problems.push(`accountType no corresponde al tipo ${method.type}`);
    } else {
      changes.accountType = dto.accountType;
    }
  }
  if (problems.length > 0) throw new PaymentMethodInputInvalidError(problems.join('; '));
  return changes;
}

export function hasUpdateFields(dto: UpdatePaymentMethodDto): boolean {
  return Object.values(dto).some(value => value !== undefined);
}

/** Texto seguro para mostrar el metodo sin exponer datos completos. */
export function displayNameOf(method: {
  type: PaymentMethodType; brand: string | null; lastDigits: string | null;
  bankName: string | null; walletProvider: string | null; phoneNumber: string | null;
}): string {
  switch (method.type) {
    case PaymentMethodType.CreditCard:
    case PaymentMethodType.DebitCard:
      return `${method.brand} **** ${method.lastDigits}`;
    case PaymentMethodType.BankAccount:
      return `${method.bankName} **** ${method.lastDigits}`;
    case PaymentMethodType.DigitalWallet:
      return `${method.walletProvider} ****${(method.phoneNumber ?? '').slice(-4)}`;
  }
}
