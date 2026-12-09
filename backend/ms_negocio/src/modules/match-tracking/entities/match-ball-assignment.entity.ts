import { Column, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';
import { Match } from '../../matches/entities/match.entity';
import { MatchBall } from './match-ball.entity';

@Entity('match_ball_assignments')
@Index('UQ_match_ball_assignments_match_id', ['matchId'], { unique: true })
@Index('IDX_match_ball_assignments_ball_id', ['ballId'])
export class MatchBallAssignment {
  @PrimaryGeneratedColumn()
  id!: number;

  @Column({ name: 'match_id', type: 'int' })
  matchId!: number;

  @Column({ name: 'ball_id', type: 'int' })
  ballId!: number;

  @Column({ name: 'assigned_at', type: 'datetime', precision: 3 })
  assignedAt!: Date;

  @ManyToOne(() => Match, {
    nullable: false, cascade: false, onDelete: 'RESTRICT', onUpdate: 'RESTRICT', orphanedRowAction: 'disable',
  })
  @JoinColumn({ name: 'match_id', foreignKeyConstraintName: 'FK_match_ball_assignments_match_id' })
  match!: Match;

  @ManyToOne(() => MatchBall, {
    nullable: false, cascade: false, onDelete: 'RESTRICT', onUpdate: 'RESTRICT', orphanedRowAction: 'disable',
  })
  @JoinColumn({ name: 'ball_id', foreignKeyConstraintName: 'FK_match_ball_assignments_ball_id' })
  ball!: MatchBall;
}
