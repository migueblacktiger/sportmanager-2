import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * HU-GC-11. Configuracion de apuestas de un partido (cuotas, limites de valor y apertura/cierre),
 * 1-1 con matches. La tabla matches no se modifica. Se elimina junto con su partido (CASCADE);
 * las apuestas ya realizadas (tabla bets) si impiden eliminar el partido.
 * Requiere MySQL 8.0.16+ (CHECK).
 */
export class CreateMatchBetting1796601600000 implements MigrationInterface {
  name = 'CreateMatchBetting1796601600000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE \`match_betting\` (
        \`id\` int NOT NULL AUTO_INCREMENT,
        \`match_id\` int NOT NULL,
        \`home_odd\` decimal(8,2) NOT NULL,
        \`draw_odd\` decimal(8,2) NOT NULL,
        \`away_odd\` decimal(8,2) NOT NULL,
        \`min_stake\` decimal(14,2) NOT NULL,
        \`max_stake\` decimal(14,2) NOT NULL,
        \`status\` varchar(10) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL DEFAULT 'open',
        \`created_at\` datetime(3) NOT NULL,
        \`updated_at\` datetime(3) NOT NULL,
        PRIMARY KEY (\`id\`),
        UNIQUE INDEX \`UQ_match_betting_match_id\` (\`match_id\`),
        CONSTRAINT \`CHK_match_betting_status\` CHECK (\`status\` IN ('open', 'closed')),
        CONSTRAINT \`CHK_match_betting_odds\`
          CHECK (\`home_odd\` > 1 AND \`draw_odd\` > 1 AND \`away_odd\` > 1),
        CONSTRAINT \`CHK_match_betting_stakes\`
          CHECK (\`min_stake\` > 0 AND \`max_stake\` >= \`min_stake\`),
        CONSTRAINT \`FK_match_betting_match_id\`
          FOREIGN KEY (\`match_id\`) REFERENCES \`matches\` (\`id\`)
          ON DELETE CASCADE ON UPDATE RESTRICT
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE `match_betting`');
  }
}
