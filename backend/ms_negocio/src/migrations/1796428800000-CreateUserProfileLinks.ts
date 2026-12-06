import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateUserProfileLinks1796428800000 implements MigrationInterface {
  name = 'CreateUserProfileLinks1796428800000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE \`hinchas\` (
        \`user_id\` bigint NOT NULL,
        PRIMARY KEY (\`user_id\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin
    `);

    await queryRunner.query(`
      ALTER TABLE \`players\`
        ADD COLUMN \`user_id\` bigint NULL,
        ADD UNIQUE INDEX \`UQ_players_user_id\` (\`user_id\`)
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE \`players\`
        DROP INDEX \`UQ_players_user_id\`,
        DROP COLUMN \`user_id\`
    `);

    await queryRunner.query('DROP TABLE `hinchas`');
  }
}
