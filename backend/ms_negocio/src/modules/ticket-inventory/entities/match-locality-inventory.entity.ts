import {
  Check, Column, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn,
} from 'typeorm';
import { Match } from '../../matches/entities/match.entity';
import { VenueLocality } from '../../venues/localities/entities/venue-locality.entity';

@Entity('match_locality_inventories')
@Index(
  'UQ_match_locality_inventories_match_locality',
  ['matchId', 'localityId'],
  { unique: true },
)
@Index('IDX_match_locality_inventories_locality_id', ['localityId'])
@Check('CHK_match_locality_inventories_capacity_positive', '`capacity_limit` > 0')
@Check(
  'CHK_match_locality_inventories_counts_within_capacity',
  '`reserved_count` + `sold_count` <= `capacity_limit`',
)
@Check('CHK_match_locality_inventories_price_nonnegative', '`price_cop` >= 0')
export class MatchLocalityInventory {
  @PrimaryGeneratedColumn()
  id!: number;

  @Column({ name: 'match_id', type: 'int' })
  matchId!: number;

  @ManyToOne(() => Match, {
    nullable: false,
    cascade: false,
    onDelete: 'CASCADE',
    onUpdate: 'RESTRICT',
  })
  @JoinColumn({
    name: 'match_id',
    foreignKeyConstraintName: 'FK_match_locality_inventories_match_id',
  })
  match!: Match;

  @Column({ name: 'locality_id', type: 'int' })
  localityId!: number;

  @ManyToOne(() => VenueLocality, {
    nullable: false,
    cascade: false,
    onDelete: 'RESTRICT',
    onUpdate: 'RESTRICT',
  })
  @JoinColumn({
    name: 'locality_id',
    foreignKeyConstraintName: 'FK_match_locality_inventories_locality_id',
  })
  locality!: VenueLocality;

  @Column({ name: 'capacity_limit', type: 'int', unsigned: true })
  capacityLimit!: number;

  @Column({ name: 'reserved_count', type: 'int', unsigned: true, default: 0 })
  reservedCount!: number;

  @Column({ name: 'sold_count', type: 'int', unsigned: true, default: 0 })
  soldCount!: number;

  @Column({ name: 'price_cop', type: 'decimal', precision: 15, scale: 0, unsigned: true })
  priceCop!: string;
}
