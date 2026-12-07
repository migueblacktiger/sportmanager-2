import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * HU-GC-09. Seguimiento deportivo de un partido sobre una pizarra.
 *
 * - match_tracking_sessions: una sesion por partido (UNIQUE match_id) con la pelota usada en el partido.
 *   Finalizar el seguimiento solo cambia su estado; nunca elimina filas.
 * - match_positions: historial de posiciones. Cada fila es un jugador (player_id + team_id) o la pelota
 *   (player_id y team_id NULL). x e y son porcentajes 0-100 del largo y ancho del campo.
 * Todas las FK son RESTRICT: el seguimiento conserva el partido, los jugadores y los equipos.
 */
export class CreateMatchTracking1796428800000 implements MigrationInterface {
  name = 'CreateMatchTracking1796428800000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE \`match_tracking_sessions\` (
        \`id\` int NOT NULL AUTO_INCREMENT,
        \`match_id\` int NOT NULL,
        \`ball_name\` varchar(80) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
        \`status\` varchar(20) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL DEFAULT 'active',
        \`started_at\` datetime(3) NOT NULL,
        \`finished_at\` datetime(3) NULL,
        PRIMARY KEY (\`id\`),
        UNIQUE INDEX \`UQ_match_tracking_sessions_match_id\` (\`match_id\`),
        CONSTRAINT \`CHK_match_tracking_sessions_status\`
          CHECK (\`status\` IN ('active', 'finished')),
        CONSTRAINT \`CHK_match_tracking_sessions_finished\`
          CHECK ((\`status\` = 'active' AND \`finished_at\` IS NULL)
              OR (\`status\` = 'finished' AND \`finished_at\` IS NOT NULL)),
        CONSTRAINT \`CHK_match_tracking_sessions_ball_name\`
          CHECK (CHAR_LENGTH(TRIM(\`ball_name\`)) > 0),
        CONSTRAINT \`FK_match_tracking_sessions_match_id\`
          FOREIGN KEY (\`match_id\`) REFERENCES \`matches\` (\`id\`)
          ON DELETE RESTRICT ON UPDATE RESTRICT
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin
    `);
    await queryRunner.query(`
      CREATE TABLE \`match_positions\` (
        \`id\` int NOT NULL AUTO_INCREMENT,
        \`match_id\` int NOT NULL,
        \`session_id\` int NOT NULL,
        \`subject_type\` varchar(10) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
        \`player_id\` int NULL,
        \`team_id\` int NULL,
        \`x\` decimal(5,2) NOT NULL,
        \`y\` decimal(5,2) NOT NULL,
        \`recorded_at\` datetime(3) NOT NULL,
        PRIMARY KEY (\`id\`),
        INDEX \`IDX_match_positions_match_subject\` (\`match_id\`, \`subject_type\`, \`player_id\`, \`team_id\`, \`id\`),
        INDEX \`IDX_match_positions_session_id\` (\`session_id\`),
        INDEX \`IDX_match_positions_player_id\` (\`player_id\`),
        INDEX \`IDX_match_positions_team_id\` (\`team_id\`),
        CONSTRAINT \`CHK_match_positions_subject\`
          CHECK ((\`subject_type\` = 'player' AND \`player_id\` IS NOT NULL AND \`team_id\` IS NOT NULL)
              OR (\`subject_type\` = 'ball' AND \`player_id\` IS NULL AND \`team_id\` IS NULL)),
        CONSTRAINT \`CHK_match_positions_x\` CHECK (\`x\` >= 0 AND \`x\` <= 100),
        CONSTRAINT \`CHK_match_positions_y\` CHECK (\`y\` >= 0 AND \`y\` <= 100),
        CONSTRAINT \`FK_match_positions_match_id\`
          FOREIGN KEY (\`match_id\`) REFERENCES \`matches\` (\`id\`)
          ON DELETE RESTRICT ON UPDATE RESTRICT,
        CONSTRAINT \`FK_match_positions_session_id\`
          FOREIGN KEY (\`session_id\`) REFERENCES \`match_tracking_sessions\` (\`id\`)
          ON DELETE RESTRICT ON UPDATE RESTRICT,
        CONSTRAINT \`FK_match_positions_player_id\`
          FOREIGN KEY (\`player_id\`) REFERENCES \`players\` (\`id\`)
          ON DELETE RESTRICT ON UPDATE RESTRICT,
        CONSTRAINT \`FK_match_positions_team_id\`
          FOREIGN KEY (\`team_id\`) REFERENCES \`teams\` (\`id\`)
          ON DELETE RESTRICT ON UPDATE RESTRICT
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE `match_positions`');
    await queryRunner.query('DROP TABLE `match_tracking_sessions`');
  }
}
