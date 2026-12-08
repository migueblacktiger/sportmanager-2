import { Transform } from 'class-transformer';
import { IsEmail, IsOptional, IsString, Matches, MaxLength } from 'class-validator';

export class StartConversationDto {
  @Transform(({ value }: { value: unknown }) => typeof value === 'string' ? value.trim() : value)
  @IsEmail()
  @MaxLength(150)
  email!: string;
}

export const MAX_HISTORY_PAGE_SIZE = 100;

export class ChatHistoryQueryDto {
  @IsOptional()
  @IsString()
  @Matches(/^[1-9][0-9]{0,18}$/)
  beforeId?: string;

  @IsOptional()
  @IsString()
  @Matches(/^(?:[1-9][0-9]?|100)$/)
  limit?: string;
}

export interface ChatConversationResponse {
  id: string;
  peerUserId: string;
  peerName?: string;
  unreadCount?: number;
  lastMessage?: ChatHistoryResponse['messages'][number];

  createdAt: string;
  updatedAt: string;
}

export interface ChatHistoryResponse {
  messages: { id: string; senderUserId: string; content: string; createdAt: string }[];
  nextBeforeId: string | null;
}

export class MarkChatReadDto {
  @IsString()
  @Matches(/^[1-9][0-9]{0,18}$/)
  messageId!: string;
}
