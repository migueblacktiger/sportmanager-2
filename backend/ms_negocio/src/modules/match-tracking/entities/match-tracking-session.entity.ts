import {
  Check, Column, Entity, Index, JoinColumn, OneToOne, PrimaryGeneratedColumn,
} from 'typeorm';
import { Match } from '../../matches/entities/match.entity';
import { TrackingStatus } from '../match-tracking.constants';

/**
 * Sesion de seguimiento de un partido (1-1 con matches). Guarda la pelota utilizada en el partido.
 * Finalizar el seguimiento cambia status/finished_at; no elimina el partido, los jugadores, la pelota
 * ni las posiciones registradas.
 */
@Entity('match_tracking_sessions')
@Index('UQ_match_tracking_sessions_match_id', ['matchId'], { unique: true })
@Check('CHK_match_tracking_sessions_status', "`status` IN ('active', 'finished')")
@Check(
  'CHK_match_tracking_sessions_finished',
  "(`status` = 'active' AND `finished_at` IS NULL) OR (`status` = 'finished' AND `finished_at` IS NOT NULL)",
)
@Check('CHK_match_tracking_sessions_ball_name', 'CHAR_LENGTH(TRIM(`ball_name`)) > 0')
export class MatchTrackingSession {
  @PrimaryGeneratedColumn()
  id!: number;

  @Column({ name: 'match_id', type: 'int' })
  matchId!: number;

  @Column({ name: 'ball_name', type: 'varchar', length: 80, charset: 'utf8mb4', collation: 'utf8mb4_bin' })
  ballName!: string;

  @Column({ name: 'ball_identifier', type: 'varchar', length: 80, charset: 'utf8mb4', collation: 'utf8mb4_bin', nullable: true })
  ballIdentifier!: string | null;

  @Column({ name: 'ball_id', type: 'int', nullable: true })
  ballId!: number | null;

  @Column({
    type: 'varchar', length: 20, charset: 'utf8mb4', collation: 'utf8mb4_bin', default: TrackingStatus.Active,
  })
  status!: TrackingStatus;

  @Column({ name: 'started_at', type: 'datetime', precision: 3 })
  startedAt!: Date;

  @Column({ name: 'finished_at', type: 'datetime', precision: 3, nullable: true })
  finishedAt!: Date | null;

  @OneToOne(() => Match, {
    nullable: false, cascade: false, onDelete: 'RESTRICT', onUpdate: 'RESTRICT', orphanedRowAction: 'disable',
  })
  @JoinColumn({ name: 'match_id', foreignKeyConstraintName: 'FK_match_tracking_sessions_match_id' })
  match!: Match;
}
