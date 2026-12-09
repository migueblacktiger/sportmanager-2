import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateHinchaTeamFollows1796688000000 implements MigrationInterface {
  name = 'CreateHinchaTeamFollows1796688000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE \`hincha_team_follows\` (
        \`hincha_user_id\` bigint NOT NULL,
        \`team_id\` int NOT NULL,
        PRIMARY KEY (\`hincha_user_id\`, \`team_id\`),
        INDEX \`IDX_hincha_team_follows_team_hincha\` (\`team_id\`, \`hincha_user_id\`),
        CONSTRAINT \`FK_hincha_team_follows_hincha\`
          FOREIGN KEY (\`hincha_user_id\`) REFERENCES \`hinchas\` (\`user_id\`)
          ON DELETE RESTRICT ON UPDATE RESTRICT,
        CONSTRAINT \`FK_hincha_team_follows_team\`
          FOREIGN KEY (\`team_id\`) REFERENCES \`teams\` (\`id\`)
          ON DELETE RESTRICT ON UPDATE RESTRICT
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE `hincha_team_follows`');
  }
}
