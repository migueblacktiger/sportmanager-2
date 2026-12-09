import { CreatePaymentMethodDto } from './dto/create-payment-method.dto';
import { BankAccountType, CardBrand, PaymentMethodType } from './payment-methods.constants';
import { PaymentMethodInputInvalidError } from './payment-methods.errors';
import {
  currentMonth, displayNameOf, hasUpdateFields, isExpired, normalizeCreate, normalizeUpdate, validateId,
} from './payment-methods.rules';

const NOW = new Date('2026-12-06T15:00:00.000Z');

const card: CreatePaymentMethodDto = {
  type: PaymentMethodType.CreditCard,
  holderName: '  Ana   Perez ',
  brand: CardBrand.Visa,
  lastDigits: '4242',
  expirationMonth: 12,
  expirationYear: 2030,
};
const bank: CreatePaymentMethodDto = {
  type: PaymentMethodType.BankAccount,
  holderName: 'Ana Perez',
  bankName: ' Bancolombia ',
  accountType: BankAccountType.Savings,
  lastDigits: '0099',
};
const wallet: CreatePaymentMethodDto = {
  type: PaymentMethodType.DigitalWallet,
  holderName: 'Ana Perez',
  walletProvider: 'Nequi',
  phoneNumber: '+573001234567',
};

describe('payment method rules', () => {
  it('normalizes each type and builds its identity key', () => {
    expect(normalizeCreate(card, NOW)).toMatchObject({
      holderName: 'Ana Perez', alias: null, bankName: null, fingerprint: 'credit_card|visa|4242',
    });
    expect(normalizeCreate(bank, NOW)).toMatchObject({
      bankName: 'Bancolombia', brand: null, fingerprint: 'bank_account|bancolombia|0099',
    });
    expect(normalizeCreate(wallet, NOW)).toMatchObject({
      walletProvider: 'Nequi', lastDigits: null, fingerprint: 'digital_wallet|nequi|573001234567',
    });
  });

  it('requires the mandatory data of each type and reports every problem', () => {
    const missing = { type: PaymentMethodType.CreditCard, holderName: 'Ana' } as CreatePaymentMethodDto;
    expect(() => normalizeCreate(missing, NOW)).toThrow(PaymentMethodInputInvalidError);
    expect(() => normalizeCreate(missing, NOW)).toThrow(/brand es obligatorio.*lastDigits es obligatorio.*expirationMonth es obligatorio/);
    expect(() => normalizeCreate({ type: PaymentMethodType.BankAccount, holderName: 'Ana' }, NOW))
      .toThrow(/bankName es obligatorio.*accountType es obligatorio.*lastDigits es obligatorio/);
    expect(() => normalizeCreate({ type: PaymentMethodType.DigitalWallet, holderName: 'Ana' }, NOW))
      .toThrow(/walletProvider es obligatorio.*phoneNumber es obligatorio/);
  });

  it('rejects data that does not belong to the chosen type', () => {
    expect(() => normalizeCreate({ ...card, phoneNumber: '3001234567' }, NOW)).toThrow(/phoneNumber no corresponde/);
    expect(() => normalizeCreate({ ...bank, expirationMonth: 1 }, NOW)).toThrow(/expirationMonth no corresponde/);
    expect(() => normalizeCreate({ ...wallet, lastDigits: '1234' }, NOW)).toThrow(/lastDigits no corresponde/);
    expect(() => normalizeCreate({ ...wallet, type: 'cheque' as PaymentMethodType }, NOW))
      .toThrow(PaymentMethodInputInvalidError);
  });

  it('rejects expired cards but accepts the current month', () => {
    expect(() => normalizeCreate({ ...card, expirationMonth: 11, expirationYear: 2026 }, NOW)).toThrow(/vencida/);
    expect(normalizeCreate({ ...card, expirationMonth: 12, expirationYear: 2026 }, NOW).expirationYear).toBe(2026);
  });

  it('uses the Bogota calendar to decide the current month', () => {
    // 2027-01-01 02:00 UTC todavia es 2026-12-31 en Bogota.
    expect(currentMonth(new Date('2027-01-01T02:00:00.000Z'))).toEqual({ year: 2026, month: 12 });
    expect(isExpired(12, 2026, new Date('2027-01-01T02:00:00.000Z'))).toBe(false);
    expect(isExpired(12, 2026, new Date('2027-01-01T05:00:00.000Z'))).toBe(true);
  });

  it('only lets updates touch data valid for the type of the method', () => {
    const method = { type: PaymentMethodType.CreditCard, expirationMonth: 6, expirationYear: 2030 };
    expect(normalizeUpdate(method, { alias: '  Personal ', holderName: ' Ana  P ', isDefault: true }, NOW))
      .toEqual({ alias: 'Personal', holderName: 'Ana P', isDefault: true });
    expect(normalizeUpdate(method, { alias: null }, NOW)).toEqual({ alias: null });
    expect(normalizeUpdate(method, { expirationYear: 2031 }, NOW)).toEqual({ expirationMonth: 6, expirationYear: 2031 });
    expect(() => normalizeUpdate(method, { expirationYear: 2020 }, NOW)).toThrow(/ya paso/);
    expect(() => normalizeUpdate(method, { accountType: BankAccountType.Checking }, NOW)).toThrow(/accountType no corresponde/);
    const wallets = { type: PaymentMethodType.DigitalWallet, expirationMonth: null, expirationYear: null };
    expect(() => normalizeUpdate(wallets, { expirationMonth: 1 }, NOW)).toThrow(/no corresponde/);
  });

  it('detects empty updates and invalid ids', () => {
    expect(hasUpdateFields({})).toBe(false);
    expect(hasUpdateFields({ alias: null })).toBe(true);
    expect(() => validateId(0)).toThrow(PaymentMethodInputInvalidError);
    expect(() => validateId(2147483648)).toThrow(PaymentMethodInputInvalidError);
    expect(() => validateId(1.5)).toThrow(PaymentMethodInputInvalidError);
    expect(() => validateId(7)).not.toThrow();
  });

  it('builds a display name that never exposes full data', () => {
    expect(displayNameOf({ ...base(), type: PaymentMethodType.CreditCard, brand: 'visa', lastDigits: '4242' }))
      .toBe('visa **** 4242');
    expect(displayNameOf({ ...base(), type: PaymentMethodType.BankAccount, bankName: 'Bancolombia', lastDigits: '0099' }))
      .toBe('Bancolombia **** 0099');
    expect(displayNameOf({
      ...base(), type: PaymentMethodType.DigitalWallet, walletProvider: 'Nequi', phoneNumber: '+573001234567',
    })).toBe('Nequi ****4567');
  });
});

function base() {
  return { brand: null, lastDigits: null, bankName: null, walletProvider: null, phoneNumber: null };
}
