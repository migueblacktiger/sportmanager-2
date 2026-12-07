import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * HU-GC-11 (liquidacion). Liquidacion definitiva de las apuestas: estado final (won, lost, void) y valor
 * pagado, cero o devuelto. La unicidad de bet_id impide liquidar una apuesta mas de una vez. La FK a bets es
 * RESTRICT: una apuesta liquidada no se elimina. fan_id es el id de usuario de ms_security (sin FK).
 * Requiere MySQL 8.0.16+ (CHECK).
 */
export class CreateBetSettlements1796774400000 implements MigrationInterface {
  name = 'CreateBetSettlements1796774400000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE \`bet_settlements\` (
        \`id\` int NOT NULL AUTO_INCREMENT,
        \`bet_id\` int NOT NULL,
        \`match_id\` int NOT NULL,
        \`fan_id\` int NOT NULL,
        \`status\` varchar(4) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
        \`reason\` varchar(16) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
        \`outcome\` varchar(4) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NULL,
        \`home_score\` int NULL,
        \`away_score\` int NULL,
        \`stake\` decimal(14,2) NOT NULL,
        \`odd\` decimal(8,2) NOT NULL,
        \`payout\` decimal(14,2) NOT NULL,
        \`settled_at\` datetime(3) NOT NULL,
        PRIMARY KEY (\`id\`),
        UNIQUE INDEX \`UQ_bet_settlements_bet_id\` (\`bet_id\`),
        INDEX \`IDX_bet_settlements_match_id\` (\`match_id\`),
        INDEX \`IDX_bet_settlements_fan_id\` (\`fan_id\`),
        CONSTRAINT \`CHK_bet_settlements_status\` CHECK (\`status\` IN ('won', 'lost', 'void')),
        CONSTRAINT \`CHK_bet_settlements_reason\`
          CHECK (\`reason\` IN ('match_finished', 'match_cancelled', 'bet_cancelled')),
        CONSTRAINT \`CHK_bet_settlements_payout\` CHECK (\`payout\` >= 0),
        CONSTRAINT \`FK_bet_settlements_bet_id\`
          FOREIGN KEY (\`bet_id\`) REFERENCES \`bets\` (\`id\`)
          ON DELETE RESTRICT ON UPDATE RESTRICT
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE `bet_settlements`');
  }
}
