import { Check, Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

@Entity('chat_conversations')
@Check('CHK_chat_conversations_ordered_users', '`first_user_id` > 0 AND `first_user_id` < `second_user_id`')
@Index('UQ_chat_conversations_participants', ['firstUserId', 'secondUserId'], { unique: true })
@Index('IDX_chat_conversations_first_updated', ['firstUserId', 'updatedAt', 'id'])
@Index('IDX_chat_conversations_second_updated', ['secondUserId', 'updatedAt', 'id'])
export class ChatConversation {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  id!: string;

  @Column({ name: 'first_user_id', type: 'bigint' })
  firstUserId!: string;

  @Column({ name: 'second_user_id', type: 'bigint' })
  secondUserId!: string;

  @Column({ name: 'created_at', type: 'datetime', precision: 3, default: () => '(UTC_TIMESTAMP(3))' })
  createdAt!: Date;

  @Column({ name: 'updated_at', type: 'datetime', precision: 3, default: () => '(UTC_TIMESTAMP(3))' })
  updatedAt!: Date;
}
