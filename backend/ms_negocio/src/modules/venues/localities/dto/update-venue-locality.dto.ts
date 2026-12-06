import {
  IsBoolean, IsByteLength, IsInt, IsOptional, IsString, Matches, Max, MaxLength, Min, ValidateIf,
} from 'class-validator';

const MAX_CAPACITY = 4_294_967_295;

export class UpdateVenueLocalityDto {
  @ValidateIf((_object: unknown, value: unknown) => value !== undefined)
  @IsString()
  @MaxLength(180)
  @Matches(/\S/u, { message: 'El nombre no puede estar vacio ni contener solo espacios' })
  name?: string;

  @ValidateIf((_object: unknown, value: unknown) => value !== undefined && value !== null)
  @IsString()
  @IsByteLength(0, 65535)
  description?: string | null;

  @ValidateIf((_object: unknown, value: unknown) => value !== undefined)
  @IsBoolean()
  active?: boolean;

  @IsOptional()
  @IsInt({ message: 'La capacidad debe ser un numero entero' })
  @Min(1, { message: 'La capacidad debe ser mayor que cero' })
  @Max(MAX_CAPACITY, { message: `La capacidad no puede superar ${MAX_CAPACITY}` })
  capacity?: number | null;
}
