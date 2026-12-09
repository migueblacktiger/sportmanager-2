import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { PaymentMethod } from './entities/payment-method.entity';
import { FanRegistryClient } from './fan-registry.client';
import { PaymentMethodMapper } from './mappers/payment-method.mapper';
import { PaymentMethodsController } from './payment-methods.controller';
import { PaymentMethodsService } from './payment-methods.service';
import { PaymentMethodsRepository } from './repositories/payment-methods.repository';

@Module({
  imports: [TypeOrmModule.forFeature([PaymentMethod])],
  controllers: [PaymentMethodsController],
  providers: [PaymentMethodsService, PaymentMethodsRepository, PaymentMethodMapper, FanRegistryClient],
  exports: [PaymentMethodsService],
})
export class PaymentMethodsModule {}
