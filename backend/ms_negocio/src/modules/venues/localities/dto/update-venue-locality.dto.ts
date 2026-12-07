import {
  IsBoolean, IsByteLength, IsString, Matches, MaxLength, ValidateIf,
} from 'class-validator';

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
}
