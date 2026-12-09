import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateDirectChat1797033600000 implements MigrationInterface {
  name = 'CreateDirectChat1797033600000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE \`chat_conversations\` (
        \`id\` bigint NOT NULL AUTO_INCREMENT,
        \`first_user_id\` bigint NOT NULL,
        \`second_user_id\` bigint NOT NULL,
        \`created_at\` datetime(3) NOT NULL DEFAULT (UTC_TIMESTAMP(3)),
        \`updated_at\` datetime(3) NOT NULL DEFAULT (UTC_TIMESTAMP(3)),
        PRIMARY KEY (\`id\`),
        UNIQUE INDEX \`UQ_chat_conversations_participants\` (\`first_user_id\`, \`second_user_id\`),
        INDEX \`IDX_chat_conversations_first_updated\` (\`first_user_id\`, \`updated_at\`, \`id\`),
        INDEX \`IDX_chat_conversations_second_updated\` (\`second_user_id\`, \`updated_at\`, \`id\`),
        CONSTRAINT \`CHK_chat_conversations_ordered_users\`
          CHECK (\`first_user_id\` > 0 AND \`first_user_id\` < \`second_user_id\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin
    `);

    await queryRunner.query(`
      CREATE TABLE \`chat_messages\` (
        \`id\` bigint NOT NULL AUTO_INCREMENT,
        \`conversation_id\` bigint NOT NULL,
        \`sender_user_id\` bigint NOT NULL,
        \`content\` text NOT NULL,
        \`client_message_id\` varchar(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`created_at\` datetime(3) NOT NULL DEFAULT (UTC_TIMESTAMP(3)),
        PRIMARY KEY (\`id\`),
        UNIQUE INDEX \`UQ_chat_messages_client_id\` (\`conversation_id\`, \`sender_user_id\`, \`client_message_id\`),
        INDEX \`IDX_chat_messages_history\` (\`conversation_id\`, \`id\`),
        CONSTRAINT \`CHK_chat_messages_sender\` CHECK (\`sender_user_id\` > 0),
        CONSTRAINT \`CHK_chat_messages_content\` CHECK (CHAR_LENGTH(TRIM(\`content\`)) > 0),
        CONSTRAINT \`CHK_chat_messages_client_id\` CHECK (CHAR_LENGTH(TRIM(\`client_message_id\`)) > 0),
        CONSTRAINT \`FK_chat_messages_conversation\`
          FOREIGN KEY (\`conversation_id\`) REFERENCES \`chat_conversations\` (\`id\`)
          ON DELETE RESTRICT ON UPDATE RESTRICT
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE `chat_messages`');
    await queryRunner.query('DROP TABLE `chat_conversations`');
  }
}
