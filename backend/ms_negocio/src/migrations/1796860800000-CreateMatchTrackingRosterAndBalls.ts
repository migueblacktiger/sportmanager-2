import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * HU-GC-09: registra la convocatoria elegida para cada partido y el balon identificado asignado
 * antes de iniciar el seguimiento. Los registros historicos no se eliminan.
 */
export class CreateMatchTrackingRosterAndBalls1796860800000 implements MigrationInterface {
  name = 'CreateMatchTrackingRosterAndBalls1796860800000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE \`match_balls\` (
        \`id\` int NOT NULL AUTO_INCREMENT,
        \`identifier\` varchar(80) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
        \`name\` varchar(80) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
        \`created_at\` datetime(3) NOT NULL,
        PRIMARY KEY (\`id\`),
        UNIQUE INDEX \`UQ_match_balls_identifier\` (\`identifier\`),
        CONSTRAINT \`CHK_match_balls_identifier\` CHECK (CHAR_LENGTH(TRIM(\`identifier\`)) > 0),
        CONSTRAINT \`CHK_match_balls_name\` CHECK (CHAR_LENGTH(TRIM(\`name\`)) > 0)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin
    `);
    await queryRunner.query(`
      CREATE TABLE \`match_ball_assignments\` (
        \`id\` int NOT NULL AUTO_INCREMENT,
        \`match_id\` int NOT NULL,
        \`ball_id\` int NOT NULL,
        \`assigned_at\` datetime(3) NOT NULL,
        PRIMARY KEY (\`id\`),
        UNIQUE INDEX \`UQ_match_ball_assignments_match_id\` (\`match_id\`),
        INDEX \`IDX_match_ball_assignments_ball_id\` (\`ball_id\`),
        CONSTRAINT \`FK_match_ball_assignments_match_id\`
          FOREIGN KEY (\`match_id\`) REFERENCES \`matches\` (\`id\`)
          ON DELETE RESTRICT ON UPDATE RESTRICT,
        CONSTRAINT \`FK_match_ball_assignments_ball_id\`
          FOREIGN KEY (\`ball_id\`) REFERENCES \`match_balls\` (\`id\`)
          ON DELETE RESTRICT ON UPDATE RESTRICT
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin
    `);
    await queryRunner.query(`
      CREATE TABLE \`match_tracking_participants\` (
        \`id\` int NOT NULL AUTO_INCREMENT,
        \`match_id\` int NOT NULL,
        \`player_id\` int NOT NULL,
        \`team_id\` int NOT NULL,
        PRIMARY KEY (\`id\`),
        UNIQUE INDEX \`UQ_match_tracking_participants_member\` (\`match_id\`, \`player_id\`, \`team_id\`),
        INDEX \`IDX_match_tracking_participants_match_id\` (\`match_id\`),
        CONSTRAINT \`FK_match_tracking_participants_match_id\`
          FOREIGN KEY (\`match_id\`) REFERENCES \`matches\` (\`id\`)
          ON DELETE RESTRICT ON UPDATE RESTRICT,
        CONSTRAINT \`FK_match_tracking_participants_player_id\`
          FOREIGN KEY (\`player_id\`) REFERENCES \`players\` (\`id\`)
          ON DELETE RESTRICT ON UPDATE RESTRICT,
        CONSTRAINT \`FK_match_tracking_participants_team_id\`
          FOREIGN KEY (\`team_id\`) REFERENCES \`teams\` (\`id\`)
          ON DELETE RESTRICT ON UPDATE RESTRICT
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin
    `);
    await queryRunner.query(`
      ALTER TABLE \`match_tracking_sessions\`
        ADD \`ball_identifier\` varchar(80) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NULL,
        ADD \`ball_id\` int NULL,
        ADD INDEX \`IDX_match_tracking_sessions_ball_id\` (\`ball_id\`),
        ADD CONSTRAINT \`FK_match_tracking_sessions_ball_id\`
          FOREIGN KEY (\`ball_id\`) REFERENCES \`match_balls\` (\`id\`)
          ON DELETE RESTRICT ON UPDATE RESTRICT
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('ALTER TABLE `match_tracking_sessions` DROP FOREIGN KEY `FK_match_tracking_sessions_ball_id`');
    await queryRunner.query('ALTER TABLE `match_tracking_sessions` DROP INDEX `IDX_match_tracking_sessions_ball_id`');
    await queryRunner.query('ALTER TABLE `match_tracking_sessions` DROP COLUMN `ball_id`, DROP COLUMN `ball_identifier`');
    await queryRunner.query('DROP TABLE `match_tracking_participants`');
    await queryRunner.query('DROP TABLE `match_ball_assignments`');
    await queryRunner.query('DROP TABLE `match_balls`');
  }
}
