import {
  Check, Column, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn,
} from 'typeorm';
import { Venue } from '../../entities/venue.entity';

@Entity('venue_localities')
@Index('UQ_venue_localities_venue_normalized_name', ['venueId', 'normalizedName'], {
  unique: true,
})
@Check(
  'CHK_venue_localities_name_not_blank',
  "CHAR_LENGTH(TRIM(REPLACE(REPLACE(REPLACE(`name`, CHAR(9), ''), CHAR(10), ''), CHAR(13), ''))) > 0",
)
@Check('CHK_venue_localities_active_boolean', '`active` IN (0, 1)')
@Check(
  'CHK_venue_localities_capacity_positive',
  '`capacity` IS NULL OR `capacity` > 0',
)
export class VenueLocality {
  @PrimaryGeneratedColumn()
  id!: number;

  @Column({ name: 'venue_id', type: 'int' })
  venueId!: number;

  @ManyToOne(() => Venue, {
    nullable: false,
    cascade: false,
    onDelete: 'RESTRICT',
    onUpdate: 'RESTRICT',
  })
  @JoinColumn({
    name: 'venue_id',
    foreignKeyConstraintName: 'FK_venue_localities_venue_id',
  })
  venue!: Venue;

  @Column({ type: 'varchar', length: 180, charset: 'utf8mb4', collation: 'utf8mb4_bin' })
  name!: string;

  @Column({
    name: 'normalized_name',
    type: 'varchar',
    length: 180,
    charset: 'utf8mb4',
    collation: 'utf8mb4_bin',
  })
  normalizedName!: string;

  @Column({ type: 'text', nullable: true })
  description!: string | null;

  @Column({ type: 'int', unsigned: true, nullable: true })
  capacity!: number | null;

  @Column({ type: 'boolean', default: true })
  active!: boolean;
}
