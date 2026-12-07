import { ConflictException, NotFoundException } from '@nestjs/common';
import { validate } from 'class-validator';
import { QueryFailedError } from 'typeorm';
import { CreateVenueDto } from './dto/create-venue.dto';
import { UpdateVenueDto } from './dto/update-venue.dto';
import { Venue } from './entities/venue.entity';
import { VenueMapper } from './mappers/venue.mapper';
import { VenuesRepository } from './repositories/venues.repository';
import { VenuesService } from './venues.service';

describe('VenuesService', () => {
  let repository: {
    findAll: jest.Mock;
    findById: jest.Mock;
    findParentVenueId: jest.Mock;
    hasChildVenues: jest.Mock;
    save: jest.Mock;
    remove: jest.Mock;
  };
  let service: VenuesService;

  const venue = (id: number, overrides: Partial<Venue> = {}): Venue =>
    Object.assign(new Venue(), {
      id,
      name: `Escenario ${id}`,
      address: null,
      description: null,
      active: true,
      parentVenueId: null,
      parentVenue: null,
      childVenues: [],
    }, overrides);

  beforeEach(() => {
    repository = {
      findAll: jest.fn(),
      findById: jest.fn(),
      findParentVenueId: jest.fn(),
      hasChildVenues: jest.fn(),
      save: jest.fn(),
      remove: jest.fn(),
    };
    service = new VenuesService(
      repository as unknown as VenuesRepository,
      new VenueMapper(),
    );
    repository.save.mockImplementation(async (value: Venue) => {
      if (!value.id) value.id = 1;
      return value;
    });
  });

  it('creates an independent venue and preserves the existing CRUD response fields', async () => {
    await expect(service.create({
      name: 'Coliseo central',
      address: 'Calle 1',
      description: 'Escenario principal',
    })).resolves.toEqual({
      id: 1,
      name: 'Coliseo central',
      address: 'Calle 1',
      description: 'Escenario principal',
      active: true,
      parentVenueId: null,
      parentVenue: null,
      childVenues: [],
    });
    expect(repository.save).toHaveBeenCalledTimes(1);
    expect(repository.findById).not.toHaveBeenCalled();
  });

  it('creates a venue with an existing parent', async () => {
    const parent = venue(10, { name: 'Coliseo múltiple' });
    repository.findById.mockResolvedValue(parent);
    repository.findParentVenueId.mockResolvedValue(null);

    await expect(service.create({ name: 'Cancha de tenis', parentVenueId: 10 }))
      .resolves.toMatchObject({
        name: 'Cancha de tenis',
        parentVenueId: 10,
        parentVenue: { id: 10, name: 'Coliseo múltiple' },
      });
    expect(repository.findParentVenueId).toHaveBeenCalledWith(10);
  });

  it('returns the parent and immediate subvenues when reading a venue', async () => {
    repository.findById.mockResolvedValue(venue(10, {
      parentVenueId: 2,
      parentVenue: venue(2, { name: 'Complejo deportivo' }),
      childVenues: [venue(11, { name: 'Cancha de baloncesto', parentVenueId: 10 })],
    }));

    await expect(service.findOne(10)).resolves.toMatchObject({
      id: 10,
      parentVenueId: 2,
      parentVenue: { id: 2, name: 'Complejo deportivo' },
      childVenues: [{ id: 11, name: 'Cancha de baloncesto' }],
    });
  });

  it('updates venue data and can detach it from its parent', async () => {
    repository.findById.mockResolvedValue(venue(4, {
      name: 'Cancha antigua',
      parentVenueId: 2,
      parentVenue: venue(2),
    }));

    await expect(service.update(4, {
      name: 'Cancha renovada',
      parentVenueId: null,
    })).resolves.toMatchObject({
      id: 4,
      name: 'Cancha renovada',
      parentVenueId: null,
      parentVenue: null,
    });
    expect(repository.save).toHaveBeenCalledTimes(1);
  });

  it('rejects a parent that does not exist', async () => {
    repository.findById.mockResolvedValue(null);

    await expect(service.create({ name: 'Cancha', parentVenueId: 99 }))
      .rejects.toBeInstanceOf(NotFoundException);
    expect(repository.save).not.toHaveBeenCalled();
  });

  it('rejects self-parenting and a parent that is already a descendant', async () => {
    repository.findById.mockResolvedValue(venue(4));

    await expect(service.update(4, { parentVenueId: 4 }))
      .rejects.toBeInstanceOf(ConflictException);
    expect(repository.save).not.toHaveBeenCalled();

    repository.findById.mockImplementation(async (id: number) => (
      id === 4 ? venue(4) : venue(5, { parentVenueId: 4 })
    ));
    repository.findParentVenueId.mockResolvedValue(4);
    await expect(service.update(4, { parentVenueId: 5 }))
      .rejects.toBeInstanceOf(ConflictException);
    expect(repository.save).not.toHaveBeenCalled();
  });

  it('rejects deleting a venue that has subvenues', async () => {
    repository.findById.mockResolvedValue(venue(4));
    repository.hasChildVenues.mockResolvedValue(true);

    await expect(service.remove(4)).rejects.toThrow('tiene subescenarios asociados');
    expect(repository.remove).not.toHaveBeenCalled();
  });

  it('rejects deleting a venue referenced by a match', async () => {
    repository.findById.mockResolvedValue(venue(4));
    repository.hasChildVenues.mockResolvedValue(false);
    repository.remove.mockRejectedValue(new QueryFailedError('DELETE', [], {
      code: 'ER_ROW_IS_REFERENCED_2',
    }));

    await expect(service.remove(4)).rejects.toThrow('tiene partidos asociados');
  });

  it('lists venues, returns not found for a missing ID, and removes an unreferenced venue', async () => {
    repository.findAll.mockResolvedValue([venue(1)]);
    repository.findById.mockResolvedValueOnce(null).mockResolvedValueOnce(venue(1));
    repository.hasChildVenues.mockResolvedValue(false);
    repository.remove.mockResolvedValue(true);

    await expect(service.findAll()).resolves.toHaveLength(1);
    await expect(service.findOne(99)).rejects.toBeInstanceOf(NotFoundException);
    await expect(service.remove(1)).resolves.toEqual({
      message: 'Escenario #1 eliminado correctamente',
    });
  });

  it('validates parentVenueId as an optional positive integer', async () => {
    const valid = Object.assign(new CreateVenueDto(), { name: 'Cancha', parentVenueId: 2 });
    const invalid = Object.assign(new UpdateVenueDto(), { parentVenueId: 1.5 });

    await expect(validate(valid)).resolves.toHaveLength(0);
    await expect(validate(invalid)).resolves.not.toHaveLength(0);
  });
});
