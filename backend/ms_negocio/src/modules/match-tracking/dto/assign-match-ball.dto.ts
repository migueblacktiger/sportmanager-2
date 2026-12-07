import { IsString, Matches, MaxLength } from 'class-validator';

export class AssignMatchBallDto {
  @IsString()
  @MaxLength(80)
  @Matches(/\S/u, { message: 'El identificador de la pelota no puede contener solo espacios' })
  identifier!: string;

  @IsString()
  @MaxLength(80)
  @Matches(/\S/u, { message: 'El nombre de la pelota no puede contener solo espacios' })
  name!: string;
}
