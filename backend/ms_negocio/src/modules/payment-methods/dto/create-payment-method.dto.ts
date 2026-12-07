import {
  IsBoolean, IsIn, IsInt, IsOptional, IsString, Matches, Max, MaxLength, Min, MinLength,
} from 'class-validator';
import { BankAccountType, CardBrand, PaymentMethodType } from '../payment-methods.constants';

/**
 * Solo se aceptan datos NO sensibles: nunca el numero completo de la tarjeta ni el CVV. Cualquier
 * otra propiedad (cardNumber, cvv...) es rechazada por el ValidationPipe global (forbidNonWhitelisted).
 * Los campos obligatorios u prohibidos segun el tipo se validan en payment-methods.rules.ts.
 */
export class CreatePaymentMethodDto {
  @IsIn(Object.values(PaymentMethodType))
  type!: PaymentMethodType;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  @Matches(/\S/u, { message: 'El alias no puede contener solo espacios' })
  alias?: string;

  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  @Matches(/\S/u, { message: 'El titular no puede contener solo espacios' })
  holderName?: string;

  @IsOptional()
  @IsIn(Object.values(CardBrand))
  brand?: CardBrand;

  /** Ultimos 4 digitos de la tarjeta o de la cuenta. */
  @IsOptional()
  @IsString()
  @Matches(/^\d{4}$/, { message: 'lastDigits debe tener exactamente 4 digitos' })
  lastDigits?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(12)
  expirationMonth?: number;

  @IsOptional()
  @IsInt()
  @Min(2000)
  @Max(2200)
  expirationYear?: number;

  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  @Matches(/\S/u, { message: 'El banco no puede contener solo espacios' })
  bankName?: string;

  @IsOptional()
  @IsIn(Object.values(BankAccountType))
  accountType?: BankAccountType;

  /** Proveedor de la billetera digital (por ejemplo Nequi o Daviplata). */
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(40)
  @Matches(/\S/u, { message: 'El proveedor no puede contener solo espacios' })
  walletProvider?: string;

  @IsOptional()
  @IsString()
  @Matches(/^\+?\d{7,15}$/, { message: 'phoneNumber debe tener entre 7 y 15 digitos, con + inicial opcional' })
  phoneNumber?: string;

  @IsOptional()
  @IsBoolean()
  isDefault?: boolean;
}
