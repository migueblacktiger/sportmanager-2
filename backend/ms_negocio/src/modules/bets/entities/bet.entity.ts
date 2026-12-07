import {
  Check, Column, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn,
} from 'typeorm';
import { Match } from '../../matches/entities/match.entity';
import { PaymentMethod } from '../../payment-methods/entities/payment-method.entity';
import { BetSelection } from '../bets.constants';
import { decimalTransformer } from '../bets.transformers';

/**
 * Apuesta de un aficionado (fan_id = id del usuario en ms_security, sin FK) sobre un partido.
 * `odd` es la cuota vigente al apostar y no se modifica despues; `selection` tampoco cambia.
 */
@Entity('bets')
@Index('IDX_bets_fan_id', ['fanId'])
@Index('IDX_bets_match_id', ['matchId'])
@Index('IDX_bets_payment_method_id', ['paymentMethodId'])
@Check('CHK_bets_selection', "`selection` IN ('home', 'draw', 'away')")
@Check('CHK_bets_stake', '`stake` > 0')
@Check('CHK_bets_odd', '`odd` > 1')
export class Bet {
  @PrimaryGeneratedColumn()
  id!: number;

  @Column({ name: 'fan_id', type: 'int' })
  fanId!: number;

  @Column({ name: 'match_id', type: 'int' })
  matchId!: number;

  @Column({ name: 'payment_method_id', type: 'int' })
  paymentMethodId!: number;

  @Column({ type: 'varchar', length: 4, charset: 'utf8mb4', collation: 'utf8mb4_bin' })
  selection!: BetSelection;

  @Column({ type: 'decimal', precision: 14, scale: 2, transformer: decimalTransformer })
  stake!: number;

  @Column({ type: 'decimal', precision: 8, scale: 2, transformer: decimalTransformer })
  odd!: number;

  @Column({ name: 'created_at', type: 'datetime', precision: 3 })
  createdAt!: Date;

  @Column({ name: 'updated_at', type: 'datetime', precision: 3 })
  updatedAt!: Date;

  @ManyToOne(() => Match, {
    nullable: false, cascade: false, onDelete: 'RESTRICT', onUpdate: 'RESTRICT',
    orphanedRowAction: 'disable',
  })
  @JoinColumn({ name: 'match_id', foreignKeyConstraintName: 'FK_bets_match_id' })
  match!: Match;

  @ManyToOne(() => PaymentMethod, {
    nullable: false, cascade: false, onDelete: 'RESTRICT', onUpdate: 'RESTRICT',
    orphanedRowAction: 'disable',
  })
  @JoinColumn({ name: 'payment_method_id', foreignKeyConstraintName: 'FK_bets_payment_method_id' })
  paymentMethod!: PaymentMethod;
}
