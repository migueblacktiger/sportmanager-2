import {
  BankAccountType, CardBrand, PaymentMethodStatus, PaymentMethodType,
} from '../payment-methods.constants';

export class PaymentMethodResponseDto {
  id!: number;
  fanId!: number;
  type!: PaymentMethodType;
  alias!: string | null;
  holderName!: string;
  /** Texto seguro para mostrar, por ejemplo "visa **** 4242". */
  displayName!: string;
  brand!: CardBrand | null;
  lastDigits!: string | null;
  expirationMonth!: number | null;
  expirationYear!: number | null;
  /** Solo tarjetas: true si el mes de vencimiento ya paso. */
  expired!: boolean | null;
  bankName!: string | null;
  accountType!: BankAccountType | null;
  walletProvider!: string | null;
  phoneNumber!: string | null;
  isDefault!: boolean;
  status!: PaymentMethodStatus;
  deactivatedAt!: string | null;
  createdAt!: string;
  updatedAt!: string;
}
