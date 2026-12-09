import { Injectable } from '@nestjs/common';
import { PaymentMethodResponseDto } from '../dto/payment-method-response.dto';
import { PaymentMethod } from '../entities/payment-method.entity';
import { PaymentMethodStatus } from '../payment-methods.constants';
import {
  displayNameOf, isMethodExpired, PaymentMethodChanges, PaymentMethodInput,
} from '../payment-methods.rules';

@Injectable()
export class PaymentMethodMapper {
  toEntity(fanId: number, input: PaymentMethodInput, isDefault: boolean, now: Date): PaymentMethod {
    const entity = new PaymentMethod();
    entity.fanId = fanId;
    entity.type = input.type;
    entity.alias = input.alias;
    entity.holderName = input.holderName;
    entity.brand = input.brand;
    entity.lastDigits = input.lastDigits;
    entity.expirationMonth = input.expirationMonth;
    entity.expirationYear = input.expirationYear;
    entity.bankName = input.bankName;
    entity.accountType = input.accountType;
    entity.walletProvider = input.walletProvider;
    entity.phoneNumber = input.phoneNumber;
    entity.fingerprint = input.fingerprint;
    entity.isDefault = isDefault;
    entity.status = PaymentMethodStatus.Active;
    entity.deactivatedAt = null;
    entity.createdAt = now;
    entity.updatedAt = now;
    return entity;
  }

  mergeEntity(entity: PaymentMethod, changes: PaymentMethodChanges, now: Date): PaymentMethod {
    if (changes.alias !== undefined) entity.alias = changes.alias;
    if (changes.holderName !== undefined) entity.holderName = changes.holderName;
    if (changes.expirationMonth !== undefined) entity.expirationMonth = changes.expirationMonth;
    if (changes.expirationYear !== undefined) entity.expirationYear = changes.expirationYear;
    if (changes.accountType !== undefined) entity.accountType = changes.accountType;
    if (changes.isDefault !== undefined) entity.isDefault = changes.isDefault;
    entity.updatedAt = now;
    return entity;
  }

  toResponseDto(entity: PaymentMethod, now: Date): PaymentMethodResponseDto {
    return {
      id: entity.id,
      fanId: entity.fanId,
      type: entity.type,
      alias: entity.alias,
      holderName: entity.holderName,
      displayName: displayNameOf(entity),
      brand: entity.brand,
      lastDigits: entity.lastDigits,
      expirationMonth: entity.expirationMonth,
      expirationYear: entity.expirationYear,
      expired: isMethodExpired(entity, now),
      bankName: entity.bankName,
      accountType: entity.accountType,
      walletProvider: entity.walletProvider,
      phoneNumber: entity.phoneNumber,
      isDefault: entity.isDefault,
      status: entity.status,
      deactivatedAt: entity.deactivatedAt ? entity.deactivatedAt.toISOString() : null,
      createdAt: entity.createdAt.toISOString(),
      updatedAt: entity.updatedAt.toISOString(),
    };
  }

  toResponseDtoList(entities: PaymentMethod[], now: Date): PaymentMethodResponseDto[] {
    return entities.map(entity => this.toResponseDto(entity, now));
  }
}
