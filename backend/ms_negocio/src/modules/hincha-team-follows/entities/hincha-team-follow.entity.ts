import { Entity, Index, JoinColumn, ManyToOne, PrimaryColumn } from 'typeorm';
import { Hincha } from '../../hinchas/entities/hincha.entity';
import { Team } from '../../teams/entities/team.entity';

@Entity('hincha_team_follows')
@Index('IDX_hincha_team_follows_team_hincha', ['teamId', 'hinchaUserId'])
export class HinchaTeamFollow {
  @PrimaryColumn({ name: 'hincha_user_id', type: 'bigint' })
  hinchaUserId!: string;

  @PrimaryColumn({ name: 'team_id', type: 'int' })
  teamId!: number;

  @ManyToOne(() => Hincha, { nullable: false, onDelete: 'RESTRICT', onUpdate: 'RESTRICT' })
  @JoinColumn({
    name: 'hincha_user_id',
    referencedColumnName: 'userId',
    foreignKeyConstraintName: 'FK_hincha_team_follows_hincha',
  })
  hincha!: Hincha;

  @ManyToOne(() => Team, { nullable: false, onDelete: 'RESTRICT', onUpdate: 'RESTRICT' })
  @JoinColumn({ name: 'team_id', foreignKeyConstraintName: 'FK_hincha_team_follows_team' })
  team!: Team;
}
