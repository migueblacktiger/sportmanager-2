import {
  Check, Column, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn,
} from 'typeorm';
import { BetSelection, BetStatus } from '../../bets/bets.constants';
import { Bet } from '../../bets/entities/bet.entity';
import { decimalTransformer } from '../../bets/bets.transformers';
import { SettlementReason } from '../bet-settlements.constants';

/**
 * Liquidacion definitiva de una apuesta (1-1 con bets). Guarda el estado final y el valor pagado o
 * devuelto; `stake` y `odd` son una copia de la apuesta al liquidar. La unicidad de `bet_id` garantiza
 * que una apuesta no se liquide mas de una vez. fan_id es el id de usuario en ms_security (sin FK).
 */
@Entity('bet_settlements')
@Index('UQ_bet_settlements_bet_id', ['betId'], { unique: true })
@Index('IDX_bet_settlements_match_id', ['matchId'])
@Index('IDX_bet_settlements_fan_id', ['fanId'])
@Check('CHK_bet_settlements_status', "`status` IN ('won', 'lost', 'void')")
@Check('CHK_bet_settlements_reason', "`reason` IN ('match_finished', 'match_cancelled', 'bet_cancelled')")
@Check('CHK_bet_settlements_payout', '`payout` >= 0')
export class BetSettlement {
  @PrimaryGeneratedColumn()
  id!: number;

  @Column({ name: 'bet_id', type: 'int' })
  betId!: number;

  @Column({ name: 'match_id', type: 'int' })
  matchId!: number;

  @Column({ name: 'fan_id', type: 'int' })
  fanId!: number;

  @Column({ type: 'varchar', length: 4, charset: 'utf8mb4', collation: 'utf8mb4_bin' })
  status!: BetStatus.Won | BetStatus.Lost | BetStatus.Void;

  @Column({ type: 'varchar', length: 16, charset: 'utf8mb4', collation: 'utf8mb4_bin' })
  reason!: SettlementReason;

  /** Resultado del partido segun el marcador; null si se anulo. */
  @Column({ type: 'varchar', length: 4, nullable: true, charset: 'utf8mb4', collation: 'utf8mb4_bin' })
  outcome!: BetSelection | null;

  @Column({ name: 'home_score', type: 'int', nullable: true })
  homeScore!: number | null;

  @Column({ name: 'away_score', type: 'int', nullable: true })
  awayScore!: number | null;

  @Column({ type: 'decimal', precision: 14, scale: 2, transformer: decimalTransformer })
  stake!: number;

  @Column({ type: 'decimal', precision: 8, scale: 2, transformer: decimalTransformer })
  odd!: number;

  /** Valor pagado (ganada), cero (perdida) o devuelto (anulada). */
  @Column({ type: 'decimal', precision: 14, scale: 2, transformer: decimalTransformer })
  payout!: number;

  @Column({ name: 'settled_at', type: 'datetime', precision: 3 })
  settledAt!: Date;

  @ManyToOne(() => Bet, {
    nullable: false, cascade: false, onDelete: 'RESTRICT', onUpdate: 'RESTRICT',
    orphanedRowAction: 'disable',
  })
  @JoinColumn({ name: 'bet_id', foreignKeyConstraintName: 'FK_bet_settlements_bet_id' })
  bet!: Bet;
}
