import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AddVenueHierarchy1796428800000 implements MigrationInterface {
  name = 'AddVenueHierarchy1796428800000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    if (!await queryRunner.hasColumn('venues', 'parent_venue_id')) {
      await queryRunner.query(
        'ALTER TABLE `venues` ADD `parent_venue_id` int NULL',
      );
    }

    if (!await this.hasNamedObject(
      queryRunner,
      `SELECT 1 FROM information_schema.statistics
       WHERE table_schema = DATABASE()
         AND table_name = 'venues'
         AND index_name = ?
       LIMIT 1`,
      'IDX_venues_parent_venue_id',
    )) {
      await queryRunner.query(
        'CREATE INDEX `IDX_venues_parent_venue_id` ON `venues` (`parent_venue_id`)',
      );
    }

    if (!await this.hasNamedObject(
      queryRunner,
      `SELECT 1 FROM information_schema.table_constraints
       WHERE constraint_schema = DATABASE()
         AND table_name = 'venues'
         AND constraint_name = ?
         AND constraint_type = 'FOREIGN KEY'
       LIMIT 1`,
      'FK_venues_parent_venue_id',
    )) {
      await queryRunner.query(`
        ALTER TABLE \`venues\`
        ADD CONSTRAINT \`FK_venues_parent_venue_id\`
          FOREIGN KEY (\`parent_venue_id\`) REFERENCES \`venues\` (\`id\`)
          ON DELETE RESTRICT ON UPDATE RESTRICT
      `);
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    if (await this.hasNamedObject(
      queryRunner,
      `SELECT 1 FROM information_schema.table_constraints
       WHERE constraint_schema = DATABASE()
         AND table_name = 'venues'
         AND constraint_name = ?
         AND constraint_type = 'FOREIGN KEY'
       LIMIT 1`,
      'FK_venues_parent_venue_id',
    )) {
      await queryRunner.query(
        'ALTER TABLE `venues` DROP FOREIGN KEY `FK_venues_parent_venue_id`',
      );
    }

    if (await this.hasNamedObject(
      queryRunner,
      `SELECT 1 FROM information_schema.statistics
       WHERE table_schema = DATABASE()
         AND table_name = 'venues'
         AND index_name = ?
       LIMIT 1`,
      'IDX_venues_parent_venue_id',
    )) {
      await queryRunner.query(
        'DROP INDEX `IDX_venues_parent_venue_id` ON `venues`',
      );
    }

    if (await queryRunner.hasColumn('venues', 'parent_venue_id')) {
      await queryRunner.query(
        'ALTER TABLE `venues` DROP COLUMN `parent_venue_id`',
      );
    }
  }

  private async hasNamedObject(
    queryRunner: QueryRunner,
    query: string,
    name: string,
  ): Promise<boolean> {
    const rows: unknown = await queryRunner.query(query, [name]);
    return Array.isArray(rows) && rows.length > 0;
  }
}
