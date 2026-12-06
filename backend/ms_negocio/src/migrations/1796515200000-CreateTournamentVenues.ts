import type { MigrationInterface, QueryRunner } from 'typeorm';

/** HU-GE-02. Asigna escenarios existentes a torneos sin eliminar sus registros relacionados. */
export class CreateTournamentVenues1796515200000 implements MigrationInterface {
  name = 'CreateTournamentVenues1796515200000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE \`tournament_venues\` (
        \`tournament_id\` int NOT NULL,
        \`venue_id\` int NOT NULL,
        PRIMARY KEY (\`tournament_id\`, \`venue_id\`),
        INDEX \`IDX_tournament_venues_venue_id\` (\`venue_id\`),
        CONSTRAINT \`FK_tournament_venues_tournament_id\`
          FOREIGN KEY (\`tournament_id\`) REFERENCES \`tournaments\` (\`id\`)
          ON DELETE RESTRICT ON UPDATE RESTRICT,
        CONSTRAINT \`FK_tournament_venues_venue_id\`
          FOREIGN KEY (\`venue_id\`) REFERENCES \`venues\` (\`id\`)
          ON DELETE RESTRICT ON UPDATE RESTRICT
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE `tournament_venues`');
  }
}
