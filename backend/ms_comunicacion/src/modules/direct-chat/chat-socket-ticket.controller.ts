import { Controller, Header, Headers, HttpCode, HttpStatus, Post, Req, UnauthorizedException } from '@nestjs/common';
import { isUserId } from '../../common/internal-http';
import { ChatSocketTicketService } from './chat-socket-ticket.service';

@Controller('me/chat')
export class ChatSocketTicketController {
  constructor(private readonly tickets: ChatSocketTicketService) {}

  @Post('socket-ticket')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  issue(@Req() request: { authenticatedUserId?: string }, @Headers('authorization') authorization?: string) {
    if (!isUserId(request.authenticatedUserId) || !authorization || !/^Bearer [^\s]+$/i.test(authorization)) {
      throw new UnauthorizedException('Se requiere una sesión autenticada');
    }
    return this.tickets.issue({ userId: request.authenticatedUserId, authorization });
  }
}
