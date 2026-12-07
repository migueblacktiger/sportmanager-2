import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { CreatePaymentMethodDto } from './dto/create-payment-method.dto';
import { PaymentMethodQueryDto } from './dto/payment-method-query.dto';
import { UpdatePaymentMethodDto } from './dto/update-payment-method.dto';

const errors = (type: new () => object, value: object) => validate(plainToInstance(type, value));

describe('payment method DTOs', () => {
  it('accepts a valid card, bank account and wallet', async () => {
    expect(await errors(CreatePaymentMethodDto, {
      type: 'credit_card', holderName: 'Ana Perez', brand: 'visa', lastDigits: '4242',
      expirationMonth: 12, expirationYear: 2030, alias: 'Personal', isDefault: true,
    })).toHaveLength(0);
    expect(await errors(CreatePaymentMethodDto, {
      type: 'bank_account', holderName: 'Ana', bankName: 'Bancolombia', accountType: 'savings', lastDigits: '0099',
    })).toHaveLength(0);
    expect(await errors(CreatePaymentMethodDto, {
      type: 'digital_wallet', holderName: 'Ana', walletProvider: 'Nequi', phoneNumber: '3001234567',
    })).toHaveLength(0);
  });

  it.each([
    [{ holderName: 'Ana' }],
    [{ type: 'cheque', holderName: 'Ana' }],
    [{ type: 'credit_card', holderName: 'A' }],
    [{ type: 'credit_card', holderName: '   ' }],
    [{ type: 'credit_card', holderName: 'Ana', brand: 'unknown' }],
    [{ type: 'credit_card', holderName: 'Ana', lastDigits: '4242424242424242' }],
    [{ type: 'credit_card', holderName: 'Ana', lastDigits: '42a2' }],
    [{ type: 'credit_card', holderName: 'Ana', expirationMonth: 13 }],
    [{ type: 'credit_card', holderName: 'Ana', expirationMonth: 1.5 }],
    [{ type: 'bank_account', holderName: 'Ana', accountType: 'other' }],
    [{ type: 'digital_wallet', holderName: 'Ana', phoneNumber: '123' }],
    [{ type: 'digital_wallet', holderName: 'Ana', phoneNumber: 'abc1234567' }],
    [{ type: 'credit_card', holderName: 'Ana', isDefault: 'yes' }],
  ])('rejects invalid create bodies %#', async body => {
    expect((await errors(CreatePaymentMethodDto, body)).length).toBeGreaterThan(0);
  });

  it('validates updates and the status filter', async () => {
    expect(await errors(UpdatePaymentMethodDto, { alias: null, isDefault: false })).toHaveLength(0);
    expect(await errors(UpdatePaymentMethodDto, { holderName: 'Ana', expirationMonth: 3 })).toHaveLength(0);
    expect((await errors(UpdatePaymentMethodDto, { holderName: null })).length).toBeGreaterThan(0);
    expect((await errors(UpdatePaymentMethodDto, { expirationMonth: 0 })).length).toBeGreaterThan(0);
    expect((await errors(UpdatePaymentMethodDto, { isDefault: 1 })).length).toBeGreaterThan(0);
    expect(await errors(PaymentMethodQueryDto, {})).toHaveLength(0);
    expect(await errors(PaymentMethodQueryDto, { status: 'inactive' })).toHaveLength(0);
    expect((await errors(PaymentMethodQueryDto, { status: 'all' })).length).toBeGreaterThan(0);
  });
});
