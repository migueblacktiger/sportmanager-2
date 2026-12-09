import {
  IsBoolean, IsIn, IsInt, IsOptional, IsString, Matches, Max, MaxLength, Min, MinLength, ValidateIf,
} from 'class-validator';
import { BankAccountType } from '../payment-methods.constants';

const defined = (_object: unknown, value: unknown): boolean => value !== undefined;

/**
 * Solo se actualizan datos que no definen la identidad del metodo. Tipo, marca, ultimos digitos,
 * banco, proveedor y telefono son inmutables: cambiarlos equivale a otro metodo, que se registra
 * de nuevo. Los campos omitidos conservan su valor; solo `alias` acepta null (lo borra).
 */
export class UpdatePaymentMethodDto {
  @IsOptional()
  @IsString()
  @MaxLength(80)
  @Matches(/\S/u, { message: 'El alias no puede contener solo espacios' })
  alias?: string | null;

  @ValidateIf(defined)
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  @Matches(/\S/u, { message: 'El titular no puede contener solo espacios' })
  holderName?: string;

  @ValidateIf(defined)
  @IsInt()
  @Min(1)
  @Max(12)
  expirationMonth?: number;

  @ValidateIf(defined)
  @IsInt()
  @Min(2000)
  @Max(2200)
  expirationYear?: number;

  @ValidateIf(defined)
  @IsIn(Object.values(BankAccountType))
  accountType?: BankAccountType;

  @ValidateIf(defined)
  @IsBoolean()
  isDefault?: boolean;
}
