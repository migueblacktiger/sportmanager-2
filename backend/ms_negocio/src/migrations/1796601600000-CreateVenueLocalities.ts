import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateVenueLocalities1796601600000 implements MigrationInterface {
  name = 'CreateVenueLocalities1796601600000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE \`venue_localities\` (
        \`id\` int NOT NULL AUTO_INCREMENT,
        \`venue_id\` int NOT NULL,
        \`name\` varchar(180) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
        \`normalized_name\` varchar(180) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
        \`description\` text NULL,
        \`active\` tinyint NOT NULL DEFAULT 1,
        PRIMARY KEY (\`id\`),
        UNIQUE INDEX \`UQ_venue_localities_venue_normalized_name\`
          (\`venue_id\`, \`normalized_name\`),
        CONSTRAINT \`CHK_venue_localities_name_not_blank\`
          CHECK (CHAR_LENGTH(TRIM(REPLACE(REPLACE(REPLACE(\`name\`, CHAR(9), ''), CHAR(10), ''), CHAR(13), ''))) > 0),
        CONSTRAINT \`CHK_venue_localities_active_boolean\` CHECK (\`active\` IN (0, 1)),
        CONSTRAINT \`FK_venue_localities_venue_id\`
          FOREIGN KEY (\`venue_id\`) REFERENCES \`venues\` (\`id\`)
          ON DELETE RESTRICT ON UPDATE RESTRICT
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE `venue_localities`');
  }
}
