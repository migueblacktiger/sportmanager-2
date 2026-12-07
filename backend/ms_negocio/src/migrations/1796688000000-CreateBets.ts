import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * HU-GC-11. Apuestas de los aficionados sobre partidos. fan_id es el id de usuario de ms_security
 * (sin FK). La cuota se guarda al apostar (odd) y no cambia. Las FK a matches y payment_methods son
 * RESTRICT: un partido o un metodo de pago con apuestas no se elimina (los metodos solo se desactivan).
 * Requiere MySQL 8.0.16+ (CHECK).
 */
export class CreateBets1796688000000 implements MigrationInterface {
  name = 'CreateBets1796688000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE \`bets\` (
        \`id\` int NOT NULL AUTO_INCREMENT,
        \`fan_id\` int NOT NULL,
        \`match_id\` int NOT NULL,
        \`payment_method_id\` int NOT NULL,
        \`selection\` varchar(4) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
        \`stake\` decimal(14,2) NOT NULL,
        \`odd\` decimal(8,2) NOT NULL,
        \`created_at\` datetime(3) NOT NULL,
        \`updated_at\` datetime(3) NOT NULL,
        PRIMARY KEY (\`id\`),
        INDEX \`IDX_bets_fan_id\` (\`fan_id\`),
        INDEX \`IDX_bets_match_id\` (\`match_id\`),
        INDEX \`IDX_bets_payment_method_id\` (\`payment_method_id\`),
        CONSTRAINT \`CHK_bets_selection\` CHECK (\`selection\` IN ('home', 'draw', 'away')),
        CONSTRAINT \`CHK_bets_stake\` CHECK (\`stake\` > 0),
        CONSTRAINT \`CHK_bets_odd\` CHECK (\`odd\` > 1),
        CONSTRAINT \`FK_bets_match_id\`
          FOREIGN KEY (\`match_id\`) REFERENCES \`matches\` (\`id\`)
          ON DELETE RESTRICT ON UPDATE RESTRICT,
        CONSTRAINT \`FK_bets_payment_method_id\`
          FOREIGN KEY (\`payment_method_id\`) REFERENCES \`payment_methods\` (\`id\`)
          ON DELETE RESTRICT ON UPDATE RESTRICT
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE `bets`');
  }
}
