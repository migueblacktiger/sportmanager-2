import type { MigrationInterface, QueryRunner } from 'typeorm';

/** HU-GC-11: avisos persistentes para el registro y la liquidacion de apuestas. */
export class CreateBetNotifications1796947200000 implements MigrationInterface {
  name = 'CreateBetNotifications1796947200000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE \`bet_notifications\` (
        \`id\` int NOT NULL AUTO_INCREMENT,
        \`bet_id\` int NOT NULL,
        \`fan_id\` int NOT NULL,
        \`event_type\` varchar(16) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
        \`title\` varchar(200) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
        \`message\` text CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
        \`created_at\` datetime(3) NOT NULL,
        \`read_at\` datetime(3) NULL,
        PRIMARY KEY (\`id\`),
        UNIQUE INDEX \`UQ_bet_notifications_bet_event\` (\`bet_id\`, \`event_type\`),
        INDEX \`IDX_bet_notifications_fan_created\` (\`fan_id\`, \`created_at\`),
        CONSTRAINT \`CHK_bet_notifications_event_type\`
          CHECK (\`event_type\` IN ('registered', 'settled')),
        CONSTRAINT \`FK_bet_notifications_bet_id\`
          FOREIGN KEY (\`bet_id\`) REFERENCES \`bets\` (\`id\`)
          ON DELETE RESTRICT ON UPDATE RESTRICT
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE `bet_notifications`');
  }
}
