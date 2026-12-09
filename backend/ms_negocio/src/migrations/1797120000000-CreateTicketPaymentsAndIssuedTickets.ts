import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateTicketPaymentsAndIssuedTickets1797120000000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.query(`
      CREATE TABLE ticket_payments (
        reservation_id INT PRIMARY KEY, invoice VARCHAR(40) NOT NULL,
        channel VARCHAR(8) NOT NULL, status VARCHAR(24) NOT NULL, session_id VARCHAR(128) NULL,
        UNIQUE KEY UQ_ticket_payment_invoice (invoice),
        FOREIGN KEY (reservation_id) REFERENCES ticket_reservations(id) ON DELETE RESTRICT
      ) ENGINE=InnoDB DEFAULT CHARSET=ascii COLLATE=ascii_bin
    `);
    await runner.query(`
      CREATE TABLE ticket_payment_transactions (
        reference VARCHAR(96) PRIMARY KEY, reservation_id INT NOT NULL,
        transaction_id VARCHAR(96) NOT NULL, status VARCHAR(24) NOT NULL,
        UNIQUE KEY UQ_ticket_provider_transaction (transaction_id),
        FOREIGN KEY (reservation_id) REFERENCES ticket_payments(reservation_id) ON DELETE RESTRICT
      ) ENGINE=InnoDB DEFAULT CHARSET=ascii COLLATE=ascii_bin
    `);
    await runner.query(`
      CREATE TABLE issued_tickets (
        id CHAR(36) PRIMARY KEY, item_id INT NOT NULL, sequence INT UNSIGNED NOT NULL,
        UNIQUE KEY UQ_issued_ticket_item_sequence (item_id, sequence),
        FOREIGN KEY (item_id) REFERENCES ticket_reservation_items(id) ON DELETE RESTRICT
      ) ENGINE=InnoDB DEFAULT CHARSET=ascii COLLATE=ascii_bin
    `);
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query('DROP TABLE issued_tickets');
    await runner.query('DROP TABLE ticket_payment_transactions');
    await runner.query('DROP TABLE ticket_payments');
  }
}
