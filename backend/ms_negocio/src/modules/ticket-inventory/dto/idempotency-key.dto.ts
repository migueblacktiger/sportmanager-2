import { BadRequestException, Injectable, PipeTransform } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { IsString, Length, Matches, validate } from 'class-validator';

class IdempotencyKeyValueDto {
  @IsString()
  @Length(1, 128)
  @Matches(/^\S(?:.*\S)?$/u)
  value!: string;
}

@Injectable()
export class IdempotencyKeyPipe implements PipeTransform<string | undefined, Promise<string>> {
  async transform(value: string | undefined): Promise<string> {
    const dto = plainToInstance(IdempotencyKeyValueDto, { value });
    const errors = await validate(dto);
    if (errors.length > 0) {
      throw new BadRequestException(
        'El header Idempotency-Key es obligatorio y debe tener entre 1 y 128 caracteres',
      );
    }
    return dto.value;
  }
}
