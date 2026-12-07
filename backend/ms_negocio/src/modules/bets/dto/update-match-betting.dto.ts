import { PartialType } from '@nestjs/mapped-types';
import { CreateMatchBettingDto } from './create-match-betting.dto';

/** Cualquiera de los campos; las apuestas ya hechas conservan la cuota con la que se registraron. */
export class UpdateMatchBettingDto extends PartialType(CreateMatchBettingDto) {}
