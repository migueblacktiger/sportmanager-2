export const MAX_DATABASE_ID = 2147483647;

/** Maximo de metodos activos por aficionado (decision propia: el enunciado no fija un limite). */
export const MAX_ACTIVE_METHODS_PER_FAN = 10;

export enum PaymentMethodType {
  CreditCard = 'credit_card',
  DebitCard = 'debit_card',
  BankAccount = 'bank_account',
  DigitalWallet = 'digital_wallet',
}

export enum PaymentMethodStatus {
  Active = 'active',
  Inactive = 'inactive',
}

export enum CardBrand {
  Visa = 'visa',
  Mastercard = 'mastercard',
  AmericanExpress = 'american_express',
  DinersClub = 'diners_club',
  Other = 'other',
}

export enum BankAccountType {
  Savings = 'savings',
  Checking = 'checking',
}

export const CARD_TYPES: readonly PaymentMethodType[] = [
  PaymentMethodType.CreditCard,
  PaymentMethodType.DebitCard,
];
