import {
  Check, Column, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn,
} from 'typeorm';
import { Match } from '../../matches/entities/match.entity';
import { Player } from '../../players/entities/player.entity';
import { Team } from '../../teams/entities/team.entity';
import { TrackingSubject } from '../match-tracking.constants';
import { MatchTrackingSession } from './match-tracking-session.entity';

const decimal = {
  to: (value: number): number => value,
  from: (value: string | number | null): number => Number(value),
};

/**
 * Registro de posicion de un jugador o de la pelota durante un partido. x e y son porcentajes (0-100)
 * del largo y del ancho del campo, de modo que sirven para cualquier deporte. Los registros no se
 * sobrescriben: cada actualizacion agrega una fila y se conserva el historial del seguimiento.
 */
@Entity('match_positions')
@Index('IDX_match_positions_match_subject', ['matchId', 'subjectType', 'playerId', 'teamId', 'id'])
@Index('IDX_match_positions_session_id', ['sessionId'])
@Index('IDX_match_positions_player_id', ['playerId'])
@Index('IDX_match_positions_team_id', ['teamId'])
@Check(
  'CHK_match_positions_subject',
  "(`subject_type` = 'player' AND `player_id` IS NOT NULL AND `team_id` IS NOT NULL) "
  + "OR (`subject_type` = 'ball' AND `player_id` IS NULL AND `team_id` IS NULL)",
)
@Check('CHK_match_positions_x', '`x` >= 0 AND `x` <= 100')
@Check('CHK_match_positions_y', '`y` >= 0 AND `y` <= 100')
export class MatchPosition {
  @PrimaryGeneratedColumn()
  id!: number;

  @Column({ name: 'match_id', type: 'int' })
  matchId!: number;

  @Column({ name: 'session_id', type: 'int' })
  sessionId!: number;

  @Column({
    name: 'subject_type', type: 'varchar', length: 10, charset: 'utf8mb4', collation: 'utf8mb4_bin',
  })
  subjectType!: TrackingSubject;

  @Column({ name: 'player_id', type: 'int', nullable: true })
  playerId!: number | null;

  @Column({ name: 'team_id', type: 'int', nullable: true })
  teamId!: number | null;

  @Column({ type: 'decimal', precision: 5, scale: 2, transformer: decimal })
  x!: number;

  @Column({ type: 'decimal', precision: 5, scale: 2, transformer: decimal })
  y!: number;

  @Column({ name: 'recorded_at', type: 'datetime', precision: 3 })
  recordedAt!: Date;

  @ManyToOne(() => Match, {
    nullable: false, cascade: false, onDelete: 'RESTRICT', onUpdate: 'RESTRICT', orphanedRowAction: 'disable',
  })
  @JoinColumn({ name: 'match_id', foreignKeyConstraintName: 'FK_match_positions_match_id' })
  match!: Match;

  @ManyToOne(() => MatchTrackingSession, {
    nullable: false, cascade: false, onDelete: 'RESTRICT', onUpdate: 'RESTRICT', orphanedRowAction: 'disable',
  })
  @JoinColumn({ name: 'session_id', foreignKeyConstraintName: 'FK_match_positions_session_id' })
  session!: MatchTrackingSession;

  @ManyToOne(() => Player, {
    nullable: true, cascade: false, onDelete: 'RESTRICT', onUpdate: 'RESTRICT', orphanedRowAction: 'disable',
  })
  @JoinColumn({ name: 'player_id', foreignKeyConstraintName: 'FK_match_positions_player_id' })
  player!: Player | null;

  @ManyToOne(() => Team, {
    nullable: true, cascade: false, onDelete: 'RESTRICT', onUpdate: 'RESTRICT', orphanedRowAction: 'disable',
  })
  @JoinColumn({ name: 'team_id', foreignKeyConstraintName: 'FK_match_positions_team_id' })
  team!: Team | null;
}
