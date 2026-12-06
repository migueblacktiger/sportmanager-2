import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { MatchDetail } from '../../match-management/entities/match-detail.entity';
import { MatchStatus } from '../../match-management/dto/match-status';
import { Tournament } from '../../tournaments/entities/tournament.entity';
import { Venue } from '../../venues/entities/venue.entity';
import { TournamentVenue } from '../entities/tournament-venue.entity';

const ASSOCIATION_RELATIONS = { tournament: true, venue: true } as const;

@Injectable()
export class TournamentVenuesRepository {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  findTournament(id: number): Promise<Tournament | null> {
    return this.dataSource.getRepository(Tournament).findOneBy({ id });
  }

  findVenue(id: number): Promise<Venue | null> {
    return this.dataSource.getRepository(Venue).findOneBy({ id });
  }

  findAssociation(tournamentId: number, venueId: number): Promise<TournamentVenue | null> {
    return this.dataSource.getRepository(TournamentVenue).findOne({
      where: { tournamentId, venueId },
      relations: ASSOCIATION_RELATIONS,
    });
  }

  findByTournament(tournamentId: number): Promise<TournamentVenue[]> {
    return this.dataSource.getRepository(TournamentVenue).find({
      where: { tournamentId },
      relations: ASSOCIATION_RELATIONS,
      order: { venueId: 'ASC' },
    });
  }

  findByVenue(venueId: number): Promise<TournamentVenue[]> {
    return this.dataSource.getRepository(TournamentVenue).find({
      where: { venueId },
      relations: ASSOCIATION_RELATIONS,
      order: { tournamentId: 'ASC' },
    });
  }

  async createAssociation(tournamentId: number, venueId: number): Promise<void> {
    await this.dataSource.getRepository(TournamentVenue).insert({ tournamentId, venueId });
  }

  async hasScheduledMatches(tournamentId: number, venueId: number): Promise<boolean> {
    const count = await this.dataSource.getRepository(MatchDetail)
      .createQueryBuilder('detail')
      .innerJoin('detail.match', 'match')
      .innerJoin('match.phase', 'phase')
      .where('phase.tournamentId = :tournamentId', { tournamentId })
      .andWhere('detail.venueId = :venueId', { venueId })
      .andWhere('detail.status = :status', { status: MatchStatus.Scheduled })
      .getCount();
    return count > 0;
  }

  async removeAssociation(tournamentId: number, venueId: number): Promise<boolean> {
    const result = await this.dataSource.getRepository(TournamentVenue)
      .delete({ tournamentId, venueId });
    return (result.affected ?? 0) > 0;
  }
}
