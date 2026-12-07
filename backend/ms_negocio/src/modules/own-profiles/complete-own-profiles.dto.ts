import { Type } from 'class-transformer';
import { IsBoolean, IsObject, ValidateIf, ValidateNested } from 'class-validator';
import { CreatePlayerDto } from '../players/dto/create-player.dto';

export class CompleteOwnProfilesDto {
  @ValidateIf((_, value) => value !== undefined)
  @IsBoolean()
  hincha?: boolean;

  @ValidateIf((_, value) => value !== undefined)
  @IsObject()
  @ValidateNested()
  @Type(() => CreatePlayerDto)
  jugador?: CreatePlayerDto;
}
