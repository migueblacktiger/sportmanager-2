import { IsString, Matches } from 'class-validator';

export const MAX_CHAT_MESSAGE_BYTES = 4096;

export class SendChatMessageDto {
  @IsString()
  @Matches(/^[1-9][0-9]{0,18}$/)
  conversationId!: string;

  @IsString()
  @Matches(/^[A-Za-z0-9_-]{1,64}$/)
  clientMessageId!: string;

  @IsString()
  @Matches(/\S/u)
  content!: string;
}

export interface LiveChatMessage {
  id: string;
  conversationId: string;
  senderUserId: string;
  content: string;
  createdAt: string;
}
