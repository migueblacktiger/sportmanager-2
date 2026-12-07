import { Check, Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';
import {
  BankAccountType, CardBrand, PaymentMethodStatus, PaymentMethodType,
} from '../payment-methods.constants';

const TYPE_FIELDS_CHECK = [
  "(`type` IN ('credit_card', 'debit_card') AND `holder_name` IS NOT NULL AND `brand` IS NOT NULL",
  'AND `last_digits` IS NOT NULL AND `expiration_month` IS NOT NULL AND `expiration_year` IS NOT NULL',
  'AND `bank_name` IS NULL AND `account_type` IS NULL AND `wallet_provider` IS NULL AND `phone_number` IS NULL)',
  "OR (`type` = 'bank_account' AND `holder_name` IS NOT NULL AND `bank_name` IS NOT NULL",
  'AND `account_type` IS NOT NULL AND `last_digits` IS NOT NULL AND `brand` IS NULL',
  'AND `expiration_month` IS NULL AND `expiration_year` IS NULL AND `wallet_provider` IS NULL AND `phone_number` IS NULL)',
  "OR (`type` = 'digital_wallet' AND `holder_name` IS NOT NULL AND `wallet_provider` IS NOT NULL",
  'AND `phone_number` IS NOT NULL AND `brand` IS NULL AND `last_digits` IS NULL',
  'AND `expiration_month` IS NULL AND `expiration_year` IS NULL AND `bank_name` IS NULL AND `account_type` IS NULL)',
].join(' ');

const text = (length: number) => ({
  type: 'varchar' as const, length, charset: 'utf8mb4', collation: 'utf8mb4_bin',
});

/**
 * Metodo de pago de un aficionado. fan_id es el id del usuario en ms_security (sin FK: esa base es
 * ajena a este servicio). Nunca se guarda el numero completo ni el CVV: solo los ultimos 4 digitos.
 * Eliminar un metodo lo desactiva (status = inactive): la fila se conserva para que las operaciones
 * previas sigan referenciandola; las futuras operaciones deben apuntar aqui con FK ON DELETE RESTRICT.
 */
@Entity('payment_methods')
@Index('IDX_payment_methods_fan_id', ['fanId'])
@Index('UQ_payment_methods_fan_active_fingerprint', ['fanId', 'activeFingerprint'], { unique: true })
@Index('UQ_payment_methods_fan_default', ['fanId', 'defaultKey'], { unique: true })
@Check('CHK_payment_methods_type', "`type` IN ('credit_card', 'debit_card', 'bank_account', 'digital_wallet')")
@Check('CHK_payment_methods_status', "`status` IN ('active', 'inactive')")
@Check('CHK_payment_methods_is_default_boolean', '`is_default` IN (0, 1)')
@Check('CHK_payment_methods_default_active', "`is_default` = 0 OR `status` = 'active'")
@Check(
  'CHK_payment_methods_deactivated',
  "(`status` = 'active' AND `deactivated_at` IS NULL) OR (`status` = 'inactive' AND `deactivated_at` IS NOT NULL)",
)
@Check('CHK_payment_methods_expiration_month', '`expiration_month` IS NULL OR (`expiration_month` BETWEEN 1 AND 12)')
@Check('CHK_payment_methods_last_digits', "`last_digits` IS NULL OR `last_digits` REGEXP '^[0-9]{4}$'")
@Check('CHK_payment_methods_type_fields', TYPE_FIELDS_CHECK)
export class PaymentMethod {
  @PrimaryGeneratedColumn()
  id!: number;

  @Column({ name: 'fan_id', type: 'int' })
  fanId!: number;

  @Column({ ...text(20) })
  type!: PaymentMethodType;

  @Column({ ...text(80), nullable: true })
  alias!: string | null;

  @Column({ name: 'holder_name', ...text(120) })
  holderName!: string;

  @Column({ ...text(20), nullable: true })
  brand!: CardBrand | null;

  @Column({ name: 'last_digits', type: 'char', length: 4, nullable: true })
  lastDigits!: string | null;

  @Column({ name: 'expiration_month', type: 'tinyint', nullable: true })
  expirationMonth!: number | null;

  @Column({ name: 'expiration_year', type: 'smallint', nullable: true })
  expirationYear!: number | null;

  @Column({ name: 'bank_name', ...text(80), nullable: true })
  bankName!: string | null;

  @Column({ name: 'account_type', ...text(10), nullable: true })
  accountType!: BankAccountType | null;

  @Column({ name: 'wallet_provider', ...text(40), nullable: true })
  walletProvider!: string | null;

  @Column({ name: 'phone_number', ...text(20), nullable: true })
  phoneNumber!: string | null;

  @Column({ name: 'is_default', type: 'boolean', default: false })
  isDefault!: boolean;

  @Column({ ...text(10), default: PaymentMethodStatus.Active })
  status!: PaymentMethodStatus;

  /** Clave de identidad (tipo + datos que lo identifican); evita duplicados entre metodos activos. */
  @Column({ ...text(255) })
  fingerprint!: string;

  // Solo los metodos activos participan en la unicidad: uno desactivado puede registrarse de nuevo.
  @Column({
    name: 'active_fingerprint',
    ...text(255),
    nullable: true,
    asExpression: "IF(`status` = 'active', `fingerprint`, NULL)",
    generatedType: 'STORED',
    select: false,
    insert: false,
    update: false,
  })
  readonly activeFingerprint!: string | null;

  // Garantiza en MySQL un unico metodo predeterminado activo por aficionado.
  @Column({
    name: 'default_key',
    type: 'tinyint',
    nullable: true,
    asExpression: "IF(`is_default` = 1 AND `status` = 'active', 1, NULL)",
    generatedType: 'STORED',
    select: false,
    insert: false,
    update: false,
  })
  readonly defaultKey!: number | null;

  @Column({ name: 'deactivated_at', type: 'datetime', precision: 3, nullable: true })
  deactivatedAt!: Date | null;

  @Column({ name: 'created_at', type: 'datetime', precision: 3 })
  createdAt!: Date;

  @Column({ name: 'updated_at', type: 'datetime', precision: 3 })
  updatedAt!: Date;
}
