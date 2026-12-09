import {
  Check, Column, Entity, Index, JoinColumn, OneToOne, PrimaryGeneratedColumn,
} from 'typeorm';
import { Match } from '../../matches/entities/match.entity';
import { BettingStatus } from '../bets.constants';
import { decimalTransformer } from '../bets.transformers';

/**
 * Habilitacion de un partido para apuestas (1-1 con matches): cuotas por resultado, limites del valor
 * apostado y apertura/cierre. Vive en su propia tabla para no alterar el modulo base de partidos.
 * ON DELETE CASCADE: al eliminar el partido se elimina su configuracion (las apuestas lo impiden).
 */
@Entity('match_betting')
@Index('UQ_match_betting_match_id', ['matchId'], { unique: true })
@Check('CHK_match_betting_status', "`status` IN ('open', 'closed')")
@Check('CHK_match_betting_odds', '`home_odd` > 1 AND `draw_odd` > 1 AND `away_odd` > 1')
@Check('CHK_match_betting_stakes', '`min_stake` > 0 AND `max_stake` >= `min_stake`')
export class MatchBetting {
  @PrimaryGeneratedColumn()
  id!: number;

  @Column({ name: 'match_id', type: 'int' })
  matchId!: number;

  @Column({ name: 'home_odd', type: 'decimal', precision: 8, scale: 2, transformer: decimalTransformer })
  homeOdd!: number;

  @Column({ name: 'draw_odd', type: 'decimal', precision: 8, scale: 2, transformer: decimalTransformer })
  drawOdd!: number;

  @Column({ name: 'away_odd', type: 'decimal', precision: 8, scale: 2, transformer: decimalTransformer })
  awayOdd!: number;

  @Column({ name: 'min_stake', type: 'decimal', precision: 14, scale: 2, transformer: decimalTransformer })
  minStake!: number;

  @Column({ name: 'max_stake', type: 'decimal', precision: 14, scale: 2, transformer: decimalTransformer })
  maxStake!: number;

  @Column({
    type: 'varchar', length: 10, charset: 'utf8mb4', collation: 'utf8mb4_bin', default: BettingStatus.Open,
  })
  status!: BettingStatus;

  @Column({ name: 'created_at', type: 'datetime', precision: 3 })
  createdAt!: Date;

  @Column({ name: 'updated_at', type: 'datetime', precision: 3 })
  updatedAt!: Date;

  @OneToOne(() => Match, {
    nullable: false, cascade: false, onDelete: 'CASCADE', onUpdate: 'RESTRICT',
    orphanedRowAction: 'disable',
  })
  @JoinColumn({ name: 'match_id', foreignKeyConstraintName: 'FK_match_betting_match_id' })
  match!: Match;
}
