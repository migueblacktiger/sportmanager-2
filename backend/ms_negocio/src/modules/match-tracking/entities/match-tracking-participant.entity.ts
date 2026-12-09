import { Column, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn, Unique } from 'typeorm';
import { Match } from '../../matches/entities/match.entity';
import { Player } from '../../players/entities/player.entity';
import { Team } from '../../teams/entities/team.entity';

@Entity('match_tracking_participants')
@Unique('UQ_match_tracking_participants_member', ['matchId', 'playerId', 'teamId'])
@Index('IDX_match_tracking_participants_match_id', ['matchId'])
export class MatchTrackingParticipant {
  @PrimaryGeneratedColumn()
  id!: number;

  @Column({ name: 'match_id', type: 'int' })
  matchId!: number;

  @Column({ name: 'player_id', type: 'int' })
  playerId!: number;

  @Column({ name: 'team_id', type: 'int' })
  teamId!: number;

  @ManyToOne(() => Match, {
    nullable: false, cascade: false, onDelete: 'RESTRICT', onUpdate: 'RESTRICT', orphanedRowAction: 'disable',
  })
  @JoinColumn({ name: 'match_id', foreignKeyConstraintName: 'FK_match_tracking_participants_match_id' })
  match!: Match;

  @ManyToOne(() => Player, {
    nullable: false, cascade: false, onDelete: 'RESTRICT', onUpdate: 'RESTRICT', orphanedRowAction: 'disable',
  })
  @JoinColumn({ name: 'player_id', foreignKeyConstraintName: 'FK_match_tracking_participants_player_id' })
  player!: Player;

  @ManyToOne(() => Team, {
    nullable: false, cascade: false, onDelete: 'RESTRICT', onUpdate: 'RESTRICT', orphanedRowAction: 'disable',
  })
  @JoinColumn({ name: 'team_id', foreignKeyConstraintName: 'FK_match_tracking_participants_team_id' })
  team!: Team;
}
