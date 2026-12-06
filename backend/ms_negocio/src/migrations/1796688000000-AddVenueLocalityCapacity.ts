import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AddVenueLocalityCapacity1796688000000 implements MigrationInterface {
  name = 'AddVenueLocalityCapacity1796688000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE \`venue_localities\`
        ADD COLUMN \`capacity\` int unsigned NULL,
        ADD CONSTRAINT \`CHK_venue_localities_capacity_positive\`
          CHECK (\`capacity\` IS NULL OR \`capacity\` > 0)
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE \`venue_localities\`
        DROP CHECK \`CHK_venue_localities_capacity_positive\`,
        DROP COLUMN \`capacity\`
    `);
  }
}
