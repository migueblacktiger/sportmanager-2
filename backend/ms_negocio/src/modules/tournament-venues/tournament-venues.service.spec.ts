import { ConflictException, NotFoundException } from '@nestjs/common';
import { QueryFailedError } from 'typeorm';
import { CreateTournamentVenueDto } from './dto/create-tournament-venue.dto';
import { TournamentVenue } from './entities/tournament-venue.entity';
import { TournamentVenueMapper } from './mappers/tournament-venue.mapper';
import { TournamentVenuesRepository } from './repositories/tournament-venues.repository';
import { TournamentVenuesService } from './tournament-venues.service';

describe('TournamentVenuesService', () => {
  let repository: {
    findTournament: jest.Mock;
    findVenue: jest.Mock;
    findAssociation: jest.Mock;
    findByTournament: jest.Mock;
    findByVenue: jest.Mock;
    createAssociation: jest.Mock;
    hasScheduledMatches: jest.Mock;
    removeAssociation: jest.Mock;
  };
  let service: TournamentVenuesService;

  const tournament = { id: 8, name: 'Copa de prueba' };
  const venue = { id: 3, name: 'Coliseo central', active: true };
  const association = (): TournamentVenue => Object.assign(new TournamentVenue(), {
    tournamentId: tournament.id,
    venueId: venue.id,
    tournament,
    venue,
  });

  beforeEach(() => {
    repository = {
      findTournament: jest.fn().mockResolvedValue(tournament),
      findVenue: jest.fn().mockResolvedValue(venue),
      findAssociation: jest.fn().mockResolvedValue(null),
      findByTournament: jest.fn().mockResolvedValue([]),
      findByVenue: jest.fn().mockResolvedValue([]),
      createAssociation: jest.fn().mockResolvedValue(undefined),
      hasScheduledMatches: jest.fn().mockResolvedValue(false),
      removeAssociation: jest.fn().mockResolvedValue(true),
    };
    service = new TournamentVenuesService(
      repository as unknown as TournamentVenuesRepository,
      new TournamentVenueMapper(),
    );
  });

  it('assigns an active venue to an existing tournament', async () => {
    await expect(service.assign(8, { venueId: 3 } as CreateTournamentVenueDto))
      .resolves.toEqual({
        tournamentId: 8,
        venueId: 3,
        tournament: { id: 8, name: 'Copa de prueba' },
        venue: { id: 3, name: 'Coliseo central', active: true },
      });
    expect(repository.createAssociation).toHaveBeenCalledWith(8, 3);
  });

  it('rejects an unknown tournament', async () => {
    repository.findTournament.mockResolvedValue(null);

    await expect(service.assign(99, { venueId: 3 } as CreateTournamentVenueDto))
      .rejects.toBeInstanceOf(NotFoundException);
    expect(repository.findVenue).not.toHaveBeenCalled();
    expect(repository.createAssociation).not.toHaveBeenCalled();
  });

  it('rejects an unknown venue', async () => {
    repository.findVenue.mockResolvedValue(null);

    await expect(service.assign(8, { venueId: 99 } as CreateTournamentVenueDto))
      .rejects.toBeInstanceOf(NotFoundException);
    expect(repository.createAssociation).not.toHaveBeenCalled();
  });

  it('rejects an inactive venue', async () => {
    repository.findVenue.mockResolvedValue({ ...venue, active: false });

    await expect(service.assign(8, { venueId: 3 } as CreateTournamentVenueDto))
      .rejects.toThrow('escenario inactivo');
    expect(repository.createAssociation).not.toHaveBeenCalled();
  });

  it('rejects a duplicate association before inserting', async () => {
    repository.findAssociation.mockResolvedValue(association());

    await expect(service.assign(8, { venueId: 3 } as CreateTournamentVenueDto))
      .rejects.toBeInstanceOf(ConflictException);
    expect(repository.createAssociation).not.toHaveBeenCalled();
  });

  it('maps a concurrent duplicate insert to conflict', async () => {
    repository.createAssociation.mockRejectedValue(new QueryFailedError('INSERT', [], {
      code: 'ER_DUP_ENTRY',
    }));

    await expect(service.assign(8, { venueId: 3 } as CreateTournamentVenueDto))
      .rejects.toBeInstanceOf(ConflictException);
  });

  it('lists associations by tournament', async () => {
    repository.findByTournament.mockResolvedValue([association()]);

    await expect(service.findByTournament(8)).resolves.toMatchObject([
      { tournamentId: 8, venueId: 3, venue: { name: 'Coliseo central' } },
    ]);
  });

  it('lists associations by venue', async () => {
    repository.findByVenue.mockResolvedValue([association()]);

    await expect(service.findByVenue(3)).resolves.toMatchObject([
      { tournamentId: 8, venueId: 3, tournament: { name: 'Copa de prueba' } },
    ]);
  });

  it('removes an association without deleting either related record', async () => {
    repository.findAssociation.mockResolvedValue(association());

    await expect(service.remove(8, 3)).resolves.toEqual({
      message: 'Escenario #3 retirado del torneo #8',
    });
    expect(repository.removeAssociation).toHaveBeenCalledWith(8, 3);
    expect(repository.hasScheduledMatches).toHaveBeenCalledWith(8, 3);
  });

  it('rejects removing an association used by a scheduled match', async () => {
    repository.findAssociation.mockResolvedValue(association());
    repository.hasScheduledMatches.mockResolvedValue(true);

    const error = await service.remove(8, 3).catch(reason => reason);

    expect(error).toBeInstanceOf(ConflictException);
    if (!(error instanceof ConflictException)) {
      throw new Error('Expected a ConflictException when a scheduled match uses the venue');
    }
    expect(error.getStatus()).toBe(409);
    expect(repository.removeAssociation).not.toHaveBeenCalled();
  });
});
