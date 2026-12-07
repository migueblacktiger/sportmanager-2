import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * HU-GC-10. Metodos de pago de los aficionados. fan_id es el id de usuario de ms_security (sin FK).
 * Solo se guardan los ultimos 4 digitos; eliminar un metodo lo desactiva (la fila se conserva para
 * las operaciones previas; las futuras operaciones deben referenciarla con FK ON DELETE RESTRICT).
 * Requiere MySQL 8.0.16+ (CHECK).
 */
export class CreatePaymentMethods1796515200000 implements MigrationInterface {
  name = 'CreatePaymentMethods1796515200000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE \`payment_methods\` (
        \`id\` int NOT NULL AUTO_INCREMENT,
        \`fan_id\` int NOT NULL,
        \`type\` varchar(20) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
        \`alias\` varchar(80) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NULL,
        \`holder_name\` varchar(120) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
        \`brand\` varchar(20) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NULL,
        \`last_digits\` char(4) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NULL,
        \`expiration_month\` tinyint NULL,
        \`expiration_year\` smallint NULL,
        \`bank_name\` varchar(80) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NULL,
        \`account_type\` varchar(10) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NULL,
        \`wallet_provider\` varchar(40) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NULL,
        \`phone_number\` varchar(20) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NULL,
        \`is_default\` tinyint NOT NULL DEFAULT 0,
        \`status\` varchar(10) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL DEFAULT 'active',
        \`fingerprint\` varchar(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
        \`active_fingerprint\` varchar(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin
          GENERATED ALWAYS AS (IF(\`status\` = 'active', \`fingerprint\`, NULL)) STORED,
        \`default_key\` tinyint
          GENERATED ALWAYS AS (IF(\`is_default\` = 1 AND \`status\` = 'active', 1, NULL)) STORED,
        \`deactivated_at\` datetime(3) NULL,
        \`created_at\` datetime(3) NOT NULL,
        \`updated_at\` datetime(3) NOT NULL,
        PRIMARY KEY (\`id\`),
        INDEX \`IDX_payment_methods_fan_id\` (\`fan_id\`),
        UNIQUE INDEX \`UQ_payment_methods_fan_active_fingerprint\` (\`fan_id\`, \`active_fingerprint\`),
        UNIQUE INDEX \`UQ_payment_methods_fan_default\` (\`fan_id\`, \`default_key\`),
        CONSTRAINT \`CHK_payment_methods_type\`
          CHECK (\`type\` IN ('credit_card', 'debit_card', 'bank_account', 'digital_wallet')),
        CONSTRAINT \`CHK_payment_methods_status\` CHECK (\`status\` IN ('active', 'inactive')),
        CONSTRAINT \`CHK_payment_methods_is_default_boolean\` CHECK (\`is_default\` IN (0, 1)),
        CONSTRAINT \`CHK_payment_methods_default_active\` CHECK (\`is_default\` = 0 OR \`status\` = 'active'),
        CONSTRAINT \`CHK_payment_methods_deactivated\` CHECK (
          (\`status\` = 'active' AND \`deactivated_at\` IS NULL)
          OR (\`status\` = 'inactive' AND \`deactivated_at\` IS NOT NULL)
        ),
        CONSTRAINT \`CHK_payment_methods_expiration_month\`
          CHECK (\`expiration_month\` IS NULL OR (\`expiration_month\` BETWEEN 1 AND 12)),
        CONSTRAINT \`CHK_payment_methods_last_digits\`
          CHECK (\`last_digits\` IS NULL OR \`last_digits\` REGEXP '^[0-9]{4}$'),
        CONSTRAINT \`CHK_payment_methods_type_fields\` CHECK (
          (\`type\` IN ('credit_card', 'debit_card') AND \`holder_name\` IS NOT NULL AND \`brand\` IS NOT NULL
            AND \`last_digits\` IS NOT NULL AND \`expiration_month\` IS NOT NULL AND \`expiration_year\` IS NOT NULL
            AND \`bank_name\` IS NULL AND \`account_type\` IS NULL AND \`wallet_provider\` IS NULL AND \`phone_number\` IS NULL)
          OR (\`type\` = 'bank_account' AND \`holder_name\` IS NOT NULL AND \`bank_name\` IS NOT NULL
            AND \`account_type\` IS NOT NULL AND \`last_digits\` IS NOT NULL AND \`brand\` IS NULL
            AND \`expiration_month\` IS NULL AND \`expiration_year\` IS NULL AND \`wallet_provider\` IS NULL AND \`phone_number\` IS NULL)
          OR (\`type\` = 'digital_wallet' AND \`holder_name\` IS NOT NULL AND \`wallet_provider\` IS NOT NULL
            AND \`phone_number\` IS NOT NULL AND \`brand\` IS NULL AND \`last_digits\` IS NULL
            AND \`expiration_month\` IS NULL AND \`expiration_year\` IS NULL AND \`bank_name\` IS NULL AND \`account_type\` IS NULL)
        )
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE `payment_methods`');
  }
}
