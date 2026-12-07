import { Entity, Index, JoinColumn, ManyToOne, PrimaryColumn } from 'typeorm';
import { Tournament } from '../../tournaments/entities/tournament.entity';
import { Venue } from '../../venues/entities/venue.entity';

@Entity('tournament_venues')
@Index('IDX_tournament_venues_venue_id', ['venueId'])
export class TournamentVenue {
  @PrimaryColumn({ name: 'tournament_id', type: 'int' })
  tournamentId!: number;

  @PrimaryColumn({ name: 'venue_id', type: 'int' })
  venueId!: number;

  @ManyToOne(() => Tournament, {
    nullable: false,
    cascade: false,
    onDelete: 'RESTRICT',
    onUpdate: 'RESTRICT',
  })
  @JoinColumn({ name: 'tournament_id', foreignKeyConstraintName: 'FK_tournament_venues_tournament_id' })
  tournament!: Tournament;

  @ManyToOne(() => Venue, {
    nullable: false,
    cascade: false,
    onDelete: 'RESTRICT',
    onUpdate: 'RESTRICT',
  })
  @JoinColumn({ name: 'venue_id', foreignKeyConstraintName: 'FK_tournament_venues_venue_id' })
  venue!: Venue;
}
