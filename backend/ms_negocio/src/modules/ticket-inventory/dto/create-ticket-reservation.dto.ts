import { Type } from 'class-transformer';
import {
  ArrayMaxSize, ArrayNotEmpty, ArrayUnique, IsArray, IsInt, Max, Min, ValidateNested,
} from 'class-validator';

export class CreateTicketReservationItemDto {
  @IsInt()
  @Min(1)
  @Max(2_147_483_647)
  localityId!: number;

  @IsInt()
  @Min(1)
  @Max(20)
  quantity!: number;
}

export class CreateTicketReservationDto {
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(10)
  @ArrayUnique(item => item.localityId)
  @ValidateNested({ each: true })
  @Type(() => CreateTicketReservationItemDto)
  items!: CreateTicketReservationItemDto[];
}
