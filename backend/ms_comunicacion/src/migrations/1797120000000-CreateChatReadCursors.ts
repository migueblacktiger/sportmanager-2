import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateChatReadCursors1797120000000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE chat_read_cursors (
        conversation_id BIGINT NOT NULL,
        user_id BIGINT NOT NULL,
        last_read_message_id BIGINT NOT NULL,
        PRIMARY KEY (conversation_id, user_id),
        CONSTRAINT fk_chat_cursor_conversation FOREIGN KEY (conversation_id)
          REFERENCES chat_conversations(id) ON DELETE CASCADE
      ) ENGINE=InnoDB
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE chat_read_cursors');
  }
}
