import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateTicketReservations1796860800000 implements MigrationInterface {
  name = 'CreateTicketReservations1796860800000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE \`ticket_reservations\` (
        \`id\` int NOT NULL AUTO_INCREMENT,
        \`user_id\` bigint NOT NULL,
        \`match_id\` int NOT NULL,
        \`status\` varchar(20) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin
          NOT NULL DEFAULT 'PENDING_PAYMENT',
        \`idempotency_key\` varchar(128) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
        \`request_hash\` char(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
        \`expires_at\` datetime(3) NOT NULL,
        \`total_cop\` decimal(30, 0) unsigned NOT NULL,
        \`created_at\` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        \`updated_at\` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
          ON UPDATE CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`id\`),
        UNIQUE INDEX \`UQ_ticket_reservations_user_idempotency\`
          (\`user_id\`, \`idempotency_key\`),
        INDEX \`IDX_ticket_reservations_status_expires_at\` (\`status\`, \`expires_at\`),
        INDEX \`IDX_ticket_reservations_match_id\` (\`match_id\`),
        CONSTRAINT \`CHK_ticket_reservations_status\`
          CHECK (\`status\` IN ('PENDING_PAYMENT', 'CONFIRMED', 'EXPIRED', 'CANCELLED')),
        CONSTRAINT \`CHK_ticket_reservations_total_nonnegative\`
          CHECK (\`total_cop\` >= 0),
        CONSTRAINT \`FK_ticket_reservations_hincha_user_id\`
          FOREIGN KEY (\`user_id\`) REFERENCES \`hinchas\` (\`user_id\`)
          ON DELETE RESTRICT ON UPDATE RESTRICT,
        CONSTRAINT \`FK_ticket_reservations_match_id\`
          FOREIGN KEY (\`match_id\`) REFERENCES \`matches\` (\`id\`)
          ON DELETE RESTRICT ON UPDATE RESTRICT
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin
    `);
    await queryRunner.query(`
      CREATE TABLE \`ticket_reservation_items\` (
        \`id\` int NOT NULL AUTO_INCREMENT,
        \`reservation_id\` int NOT NULL,
        \`inventory_id\` int NOT NULL,
        \`quantity\` int unsigned NOT NULL,
        \`unit_price_cop\` decimal(15, 0) unsigned NOT NULL,
        PRIMARY KEY (\`id\`),
        UNIQUE INDEX \`UQ_ticket_reservation_items_reservation_inventory\`
          (\`reservation_id\`, \`inventory_id\`),
        INDEX \`IDX_ticket_reservation_items_inventory_id\` (\`inventory_id\`),
        CONSTRAINT \`CHK_ticket_reservation_items_quantity_positive\`
          CHECK (\`quantity\` > 0),
        CONSTRAINT \`CHK_ticket_reservation_items_unit_price_nonnegative\`
          CHECK (\`unit_price_cop\` >= 0),
        CONSTRAINT \`FK_ticket_reservation_items_reservation_id\`
          FOREIGN KEY (\`reservation_id\`) REFERENCES \`ticket_reservations\` (\`id\`)
          ON DELETE CASCADE ON UPDATE RESTRICT,
        CONSTRAINT \`FK_ticket_reservation_items_inventory_id\`
          FOREIGN KEY (\`inventory_id\`) REFERENCES \`match_locality_inventories\` (\`id\`)
          ON DELETE RESTRICT ON UPDATE RESTRICT
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE `ticket_reservation_items`');
    await queryRunner.query('DROP TABLE `ticket_reservations`');
  }
}
