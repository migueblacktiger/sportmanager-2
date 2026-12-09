import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsInt, Max, Min, ValidateNested } from 'class-validator';

export class MatchTrackingParticipantInputDto {
  @IsInt()
  @Min(1)
  @Max(2147483647)
  playerId!: number;

  @IsInt()
  @Min(1)
  @Max(2147483647)
  teamId!: number;
}

export class ConfigureParticipantsDto {
  @IsArray()
  @ArrayMinSize(2)
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => MatchTrackingParticipantInputDto)
  participants!: MatchTrackingParticipantInputDto[];
}
