import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateTicketInventory1796774400000 implements MigrationInterface {
  name = 'CreateTicketInventory1796774400000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE \`match_ticket_sales\` (
        \`id\` int NOT NULL AUTO_INCREMENT,
        \`match_id\` int NOT NULL,
        \`enabled\` tinyint NOT NULL DEFAULT 0,
        \`created_at\` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        \`updated_at\` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
          ON UPDATE CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`id\`),
        UNIQUE INDEX \`UQ_match_ticket_sales_match_id\` (\`match_id\`),
        CONSTRAINT \`CHK_match_ticket_sales_enabled_boolean\`
          CHECK (\`enabled\` IN (0, 1)),
        CONSTRAINT \`FK_match_ticket_sales_match_id\`
          FOREIGN KEY (\`match_id\`) REFERENCES \`matches\` (\`id\`)
          ON DELETE CASCADE ON UPDATE RESTRICT
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin
    `);
    await queryRunner.query(`
      CREATE TABLE \`match_locality_inventories\` (
        \`id\` int NOT NULL AUTO_INCREMENT,
        \`match_id\` int NOT NULL,
        \`locality_id\` int NOT NULL,
        \`capacity_limit\` int unsigned NOT NULL,
        \`reserved_count\` int unsigned NOT NULL DEFAULT 0,
        \`sold_count\` int unsigned NOT NULL DEFAULT 0,
        \`price_cop\` decimal(15, 0) unsigned NOT NULL,
        PRIMARY KEY (\`id\`),
        UNIQUE INDEX \`UQ_match_locality_inventories_match_locality\`
          (\`match_id\`, \`locality_id\`),
        INDEX \`IDX_match_locality_inventories_locality_id\` (\`locality_id\`),
        CONSTRAINT \`CHK_match_locality_inventories_capacity_positive\`
          CHECK (\`capacity_limit\` > 0),
        CONSTRAINT \`CHK_match_locality_inventories_counts_within_capacity\`
          CHECK (\`reserved_count\` + \`sold_count\` <= \`capacity_limit\`),
        CONSTRAINT \`CHK_match_locality_inventories_price_nonnegative\`
          CHECK (\`price_cop\` >= 0),
        CONSTRAINT \`FK_match_locality_inventories_match_id\`
          FOREIGN KEY (\`match_id\`) REFERENCES \`matches\` (\`id\`)
          ON DELETE CASCADE ON UPDATE RESTRICT,
        CONSTRAINT \`FK_match_locality_inventories_locality_id\`
          FOREIGN KEY (\`locality_id\`) REFERENCES \`venue_localities\` (\`id\`)
          ON DELETE RESTRICT ON UPDATE RESTRICT
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE `match_locality_inventories`');
    await queryRunner.query('DROP TABLE `match_ticket_sales`');
  }
}
