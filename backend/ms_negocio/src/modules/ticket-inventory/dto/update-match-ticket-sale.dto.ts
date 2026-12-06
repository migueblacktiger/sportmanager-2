import { IsBoolean } from 'class-validator';

export class UpdateMatchTicketSaleDto {
  @IsBoolean()
  enabled!: boolean;
}
