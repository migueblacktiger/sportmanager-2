import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ChatDirectoryClient } from './chat-directory.client';
import { ChatProfilesClient } from './chat-profiles.client';
import { ChatSocketGuard } from './chat-socket.guard';
import { ChatSocketTicketController } from './chat-socket-ticket.controller';
import { ChatSocketTicketService } from './chat-socket-ticket.service';
import { ChatLookupLimiter } from './chat-lookup-limiter';
import { DirectChatController } from './direct-chat.controller';
import { DirectChatGateway } from './direct-chat.gateway';
import { DirectChatService } from './direct-chat.service';
import { ChatConversation } from './entities/chat-conversation.entity';
import { ChatMessage } from './entities/chat-message.entity';
import { ChatConversationsRepository } from './repositories/chat-conversations.repository';
import { ChatMessagesRepository } from './repositories/chat-messages.repository';

@Module({
  imports: [TypeOrmModule.forFeature([ChatConversation, ChatMessage])],
  controllers: [DirectChatController, ChatSocketTicketController],
  providers: [ChatConversationsRepository, ChatMessagesRepository, ChatDirectoryClient, ChatProfilesClient,
    DirectChatService, ChatLookupLimiter, ChatSocketTicketService, ChatSocketGuard, DirectChatGateway],
  exports: [ChatConversationsRepository, ChatMessagesRepository, ChatDirectoryClient, ChatProfilesClient],
})
export class DirectChatModule {}
