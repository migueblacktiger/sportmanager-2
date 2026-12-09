import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AddMercadoPagoTicketCheckout1797206400000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.query(
      "ALTER TABLE ticket_payments ADD COLUMN provider VARCHAR(16) NOT NULL DEFAULT 'epayco', "
      + "ADD COLUMN checkout_url VARCHAR(2048) NULL",
    );
  }

  async down(runner: QueryRunner): Promise<void> {
    const [row] = await runner.query("SELECT COUNT(*) AS count FROM ticket_payments WHERE provider <> 'epayco'");
    if (Number(row.count) > 0) throw new Error('Existen pagos Mercado Pago; no se puede revertir esta migración');
    await runner.query('ALTER TABLE ticket_payments DROP COLUMN checkout_url, DROP COLUMN provider');
  }
}
