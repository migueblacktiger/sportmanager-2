import {
  Check, Column, CreateDateColumn, Entity, Index, JoinColumn, OneToOne, PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { Match } from '../../matches/entities/match.entity';

@Entity('match_ticket_sales')
@Index('UQ_match_ticket_sales_match_id', ['matchId'], { unique: true })
@Check('CHK_match_ticket_sales_enabled_boolean', '`enabled` IN (0, 1)')
export class MatchTicketSale {
  @PrimaryGeneratedColumn()
  id!: number;

  @Column({ name: 'match_id', type: 'int' })
  matchId!: number;

  @OneToOne(() => Match, {
    nullable: false,
    cascade: false,
    onDelete: 'CASCADE',
    onUpdate: 'RESTRICT',
  })
  @JoinColumn({
    name: 'match_id',
    foreignKeyConstraintName: 'FK_match_ticket_sales_match_id',
  })
  match!: Match;

  @Column({ type: 'boolean', default: false })
  enabled!: boolean;

  @CreateDateColumn({ name: 'created_at', type: 'datetime', precision: 3 })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'datetime', precision: 3 })
  updatedAt!: Date;
}
