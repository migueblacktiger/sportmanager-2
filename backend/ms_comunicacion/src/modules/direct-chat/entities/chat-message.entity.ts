import { Check, Column, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';
import { ChatConversation } from './chat-conversation.entity';

@Entity('chat_messages')
@Check('CHK_chat_messages_sender', '`sender_user_id` > 0')
@Check('CHK_chat_messages_content', 'CHAR_LENGTH(TRIM(`content`)) > 0')
@Check('CHK_chat_messages_client_id', 'CHAR_LENGTH(TRIM(`client_message_id`)) > 0')
@Index('UQ_chat_messages_client_id', ['conversationId', 'senderUserId', 'clientMessageId'], { unique: true })
@Index('IDX_chat_messages_history', ['conversationId', 'id'])
export class ChatMessage {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  id!: string;

  @Column({ name: 'conversation_id', type: 'bigint' })
  conversationId!: string;

  @ManyToOne(() => ChatConversation, { nullable: false, onDelete: 'RESTRICT', onUpdate: 'RESTRICT' })
  @JoinColumn({ name: 'conversation_id', foreignKeyConstraintName: 'FK_chat_messages_conversation' })
  conversation!: ChatConversation;

  @Column({ name: 'sender_user_id', type: 'bigint' })
  senderUserId!: string;

  @Column({ type: 'text', charset: 'utf8mb4', collation: 'utf8mb4_bin' })
  content!: string;

  @Column({ name: 'client_message_id', type: 'varchar', length: 64, charset: 'ascii', collation: 'ascii_bin' })
  clientMessageId!: string;

  @Column({ name: 'created_at', type: 'datetime', precision: 3, default: () => '(UTC_TIMESTAMP(3))' })
  createdAt!: Date;
}
