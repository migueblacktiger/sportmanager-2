import { TicketPaymentMethodsService } from './ticket-payment-methods.service';
import {
  Body, Controller, Get, Header, Headers, HttpCode, Param, ParseIntPipe, Post, Query, Req, UnauthorizedException,
} from '@nestjs/common';
import { IsIn, IsInt, Min, Max } from 'class-validator';
import { Public } from '../../common/decorators/public.decorator';
import { PAYMENT_CHANNELS, type PaymentChannel } from './entities/ticket-payment.entity';
import { TicketPaymentsService } from './ticket-payments.service';

class CheckoutDto {
  @IsIn(PAYMENT_CHANNELS)
  channel!: PaymentChannel;

  @IsInt()
  @Min(1)
  @Max(2147483647)
  paymentMethodId!: number;
}

type AuthenticatedRequest = { authenticatedUserId?: string };

@Controller()
export class TicketPaymentsController {
  constructor(private readonly payments: TicketPaymentsService, private readonly methods: TicketPaymentMethodsService) {}

  @Get('me/ticket-payment-methods')
  compatibleMethods(@Req() request: AuthenticatedRequest) {
    return this.methods.list(this.identity(request));
  }

  @Post('me/ticket-reservations/:reservationId/checkout')
  @HttpCode(200)
  checkout(@Param('reservationId', ParseIntPipe) id: number, @Req() request: AuthenticatedRequest,
    @Body() body: CheckoutDto) {
    return this.payments.checkout(id, this.identity(request), body.channel, body.paymentMethodId);
  }

  @Get('me/ticket-reservations/:reservationId/payment')
  @Header('Cache-Control', 'private, no-store')
  payment(@Param('reservationId', ParseIntPipe) id: number, @Req() request: AuthenticatedRequest) {
    return this.payments.status(id, this.identity(request));
  }

  @Public()
  @Post('ticket-sales/mercado-pago/webhook')
  @HttpCode(200)
  async confirm(
    @Query('data.id') paymentId: unknown,
    @Headers('x-signature') signature: string | undefined,
    @Headers('x-request-id') requestId: string | undefined,
    @Body() body: unknown,
  ): Promise<string> {
    await this.payments.confirm({ paymentId, signature, requestId, body });
    return 'OK';
  }

  @Get('me/tickets')
  own(@Req() request: AuthenticatedRequest) {
    return this.payments.listOwn(this.identity(request));
  }

  @Get('matches/:matchId/sold-tickets')
  sold(@Param('matchId', ParseIntPipe) id: number) {
    return this.payments.listSold(id);
  }

  private identity(request: AuthenticatedRequest): string {
    if (!request.authenticatedUserId) throw new UnauthorizedException('Identidad autenticada requerida');
    return request.authenticatedUserId;
  }
}
