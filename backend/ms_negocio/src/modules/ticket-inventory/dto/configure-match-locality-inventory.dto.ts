import {
  IsInt, IsString, Matches, Max, Min,
} from 'class-validator';

const MAX_CAPACITY = 4_294_967_295;

export class ConfigureMatchLocalityInventoryDto {
  @IsInt({ message: 'El cupo debe ser un numero entero' })
  @Min(1, { message: 'El cupo debe ser mayor que cero' })
  @Max(MAX_CAPACITY, { message: `El cupo no puede superar ${MAX_CAPACITY}` })
  capacityLimit!: number;

  @IsString()
  @Matches(/^\d{1,15}$/u, {
    message: 'El precio COP debe ser un entero no negativo de hasta 15 digitos',
  })
  priceCop!: string;
}
