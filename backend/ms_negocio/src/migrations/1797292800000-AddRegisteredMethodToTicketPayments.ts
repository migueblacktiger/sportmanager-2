import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AddRegisteredMethodToTicketPayments1797292800000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.query(
      'ALTER TABLE ticket_payments ADD COLUMN payment_method_id INT NULL, '
      + 'ADD CONSTRAINT FK_ticket_payment_registered_method FOREIGN KEY (payment_method_id) '
      + 'REFERENCES payment_methods(id) ON DELETE RESTRICT',
    );
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query(
      'ALTER TABLE ticket_payments DROP FOREIGN KEY FK_ticket_payment_registered_method, DROP COLUMN payment_method_id',
    );
  }
}
