import { Body, Controller, Get, Headers, HttpCode, HttpStatus, Param, Post, Put, Query, Req, StreamableFile, Header, UnauthorizedException } from '@nestjs/common';
import { isUserId } from '../../common/internal-http';
import { DirectChatService } from './direct-chat.service';
import { ChatHistoryQueryDto, MarkChatReadDto, StartConversationDto, type ChatConversationResponse, type ChatHistoryResponse } from './dto/direct-chat.dto';

type AuthenticatedRequest = { authenticatedUserId?: string };

@Controller('me/chat/conversations')
export class DirectChatController {
  constructor(private readonly chat: DirectChatService) {}

  @Post()
  @HttpCode(HttpStatus.OK)
  start(
    @Req() request: AuthenticatedRequest,
    @Body() body: StartConversationDto,
    @Headers('authorization') authorization?: string,
  ): Promise<ChatConversationResponse> {
    const userId = this.requireIdentity(request);
    if (!authorization || !/^Bearer [^\s]+$/i.test(authorization)) {
      throw new UnauthorizedException('Se requiere una sesión autenticada');
    }
    return this.chat.start(userId, body.email, authorization);
  }

  @Get()
  list(@Req() request: AuthenticatedRequest, @Headers('authorization') authorization?: string): Promise<ChatConversationResponse[]> {
    return this.chat.list(this.requireIdentity(request), authorization);
  }

  @Put(':conversationId/read')
  @HttpCode(HttpStatus.NO_CONTENT)
  markRead(@Req() request: AuthenticatedRequest, @Param('conversationId') conversationId: string,
    @Body() body: MarkChatReadDto): Promise<void> {
    return this.chat.markRead(this.requireIdentity(request), conversationId, body.messageId);
  }

  @Get(':conversationId/peer-photo')
  @Header('Cache-Control', 'private, no-store')
  @Header('X-Content-Type-Options', 'nosniff')
  async peerPhoto(@Req() request: AuthenticatedRequest, @Param('conversationId') conversationId: string,
    @Headers('authorization') authorization?: string): Promise<StreamableFile> {
    const photo = await this.chat.peerPhoto(this.requireIdentity(request), conversationId, authorization);
    return new StreamableFile(photo.bytes, { type: photo.type });
  }

  @Get(':conversationId/messages')
  history(
    @Req() request: AuthenticatedRequest,
    @Param('conversationId') conversationId: string,
    @Query() query: ChatHistoryQueryDto,
  ): Promise<ChatHistoryResponse> {
    return this.chat.history(this.requireIdentity(request), conversationId, query.beforeId,
      query.limit === undefined ? undefined : Number(query.limit));
  }

  private requireIdentity(request: AuthenticatedRequest): string {
    if (!isUserId(request.authenticatedUserId)) throw new UnauthorizedException('Identidad autenticada requerida');
    return request.authenticatedUserId;
  }
}
