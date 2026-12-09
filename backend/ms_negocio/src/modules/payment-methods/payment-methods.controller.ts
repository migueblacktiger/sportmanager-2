import {
  Body, Controller, Delete, Get, Headers, Param, ParseIntPipe, Patch, Post, Query, UseFilters,
} from '@nestjs/common';
import { CreatePaymentMethodDto } from './dto/create-payment-method.dto';
import { PaymentMethodQueryDto } from './dto/payment-method-query.dto';
import { PaymentMethodResponseDto } from './dto/payment-method-response.dto';
import { UpdatePaymentMethodDto } from './dto/update-payment-method.dto';
import { PaymentMethodsHttpExceptionFilter } from './payment-methods-http-exception.filter';
import { PaymentMethodsService } from './payment-methods.service';

@Controller('fans/:fanId/payment-methods')
@UseFilters(PaymentMethodsHttpExceptionFilter)
export class PaymentMethodsController {
  constructor(private readonly service: PaymentMethodsService) {}

  @Post()
  create(
    @Param('fanId', ParseIntPipe) fanId: number,
    @Body() dto: CreatePaymentMethodDto,
    @Headers('authorization') authorization?: string,
  ): Promise<PaymentMethodResponseDto> {
    return this.service.create(fanId, dto, authorization);
  }

  @Get()
  findAll(
    @Param('fanId', ParseIntPipe) fanId: number,
    @Query() query: PaymentMethodQueryDto,
    @Headers('authorization') authorization?: string,
  ): Promise<PaymentMethodResponseDto[]> {
    return this.service.findAll(fanId, query, authorization);
  }

  @Get(':id')
  findOne(
    @Param('fanId', ParseIntPipe) fanId: number,
    @Param('id', ParseIntPipe) id: number,
    @Headers('authorization') authorization?: string,
  ): Promise<PaymentMethodResponseDto> {
    return this.service.findOne(fanId, id, authorization);
  }

  @Patch(':id')
  update(
    @Param('fanId', ParseIntPipe) fanId: number,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdatePaymentMethodDto,
    @Headers('authorization') authorization?: string,
  ): Promise<PaymentMethodResponseDto> {
    return this.service.update(fanId, id, dto, authorization);
  }

  @Delete(':id')
  remove(
    @Param('fanId', ParseIntPipe) fanId: number,
    @Param('id', ParseIntPipe) id: number,
    @Headers('authorization') authorization?: string,
  ): Promise<{ message: string }> {
    return this.service.remove(fanId, id, authorization);
  }
}
