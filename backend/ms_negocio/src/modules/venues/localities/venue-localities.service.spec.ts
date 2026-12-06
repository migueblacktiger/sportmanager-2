import { ConflictException, NotFoundException } from '@nestjs/common';
import { validate } from 'class-validator';
import { QueryFailedError } from 'typeorm';
import { Venue } from '../entities/venue.entity';
import { CreateVenueLocalityDto } from './dto/create-venue-locality.dto';
import { UpdateVenueLocalityDto } from './dto/update-venue-locality.dto';
import { VenueLocality } from './entities/venue-locality.entity';
import { VenueLocalityMapper } from './mappers/venue-locality.mapper';
import {
  VenueLocalitiesRepository, VenueLocalityCapacityConflictError,
} from './repositories/venue-localities.repository';
import { VenueLocalitiesService } from './venue-localities.service';

describe('VenueLocalitiesService', () => {
  let repository: {
    findVenue: jest.Mock;
    findAll: jest.Mock;
    findById: jest.Mock;
    hasName: jest.Mock;
    save: jest.Mock;
    saveWithCapacityGuard: jest.Mock;
    remove: jest.Mock;
  };
  let service: VenueLocalitiesService;

  const venue = (id: number): Venue => Object.assign(new Venue(), { id });
  const locality = (id: number, venueId: number, overrides: Partial<VenueLocality> = {}) =>
    Object.assign(new VenueLocality(), {
      id,
      venueId,
      name: 'Norte',
      normalizedName: 'norte',
      description: null,
      active: true,
      capacity: null,
    }, overrides);

  beforeEach(() => {
    repository = {
      findVenue: jest.fn().mockResolvedValue(venue(1)),
      findAll: jest.fn(),
      findById: jest.fn(),
      hasName: jest.fn().mockResolvedValue(false),
      save: jest.fn(),
      saveWithCapacityGuard: jest.fn(),
      remove: jest.fn(),
    };
    service = new VenueLocalitiesService(
      repository as unknown as VenueLocalitiesRepository,
      new VenueLocalityMapper(),
    );
    repository.save.mockImplementation(async (value: VenueLocality) => {
      if (!value.id) value.id = 1;
      return value;
    });
    repository.saveWithCapacityGuard.mockImplementation(async (value: VenueLocality) => value);
  });

  it('creates a locality and trims/collapses whitespace for its name and uniqueness key', async () => {
    await expect(service.create(1, {
      name: '  Norte \t  VIP  ',
      description: 'Gradería norte',
    })).resolves.toEqual({
      id: 1,
      venueId: 1,
      name: 'Norte VIP',
      description: 'Gradería norte',
      active: true,
      capacity: null,
    });
    expect(repository.hasName).toHaveBeenCalledWith(1, 'norte vip', undefined);
    expect(repository.save).toHaveBeenCalledWith(expect.objectContaining({
      venueId: 1,
      normalizedName: 'norte vip',
    }));
  });

  it('creates a locality with a capacity', async () => {
    await expect(service.create(1, {
      name: 'Sur',
      capacity: 2500,
    })).resolves.toMatchObject({
      name: 'Sur',
      capacity: 2500,
    });
    expect(repository.save).toHaveBeenCalledWith(expect.objectContaining({
      capacity: 2500,
    }));
  });

  it('rejects creation when the venue does not exist', async () => {
    repository.findVenue.mockResolvedValue(null);

    await expect(service.create(99, { name: 'Sur' }))
      .rejects.toBeInstanceOf(NotFoundException);
    expect(repository.save).not.toHaveBeenCalled();
  });

  it('rejects a duplicate name within the same venue', async () => {
    repository.hasName.mockResolvedValue(true);

    await expect(service.create(1, { name: '  norte  ' }))
      .rejects.toBeInstanceOf(ConflictException);
    expect(repository.save).not.toHaveBeenCalled();
  });

  it('allows the same locality name for different venues', async () => {
    repository.findVenue.mockImplementation(async (id: number) => venue(id));

    await service.create(1, { name: 'VIP' });
    await service.create(2, { name: 'vip' });

    expect(repository.hasName).toHaveBeenNthCalledWith(1, 1, 'vip', undefined);
    expect(repository.hasName).toHaveBeenNthCalledWith(2, 2, 'vip', undefined);
    expect(repository.save).toHaveBeenCalledTimes(2);
  });

  it('lists and reads localities scoped to the requested venue', async () => {
    repository.findAll.mockResolvedValue([locality(3, 1)]);
    repository.findById.mockResolvedValue(locality(3, 1));

    await expect(service.findAll(1)).resolves.toMatchObject([
      { id: 3, venueId: 1, name: 'Norte' },
    ]);
    await expect(service.findOne(1, 3)).resolves.toMatchObject({
      id: 3,
      venueId: 1,
      name: 'Norte',
    });
    expect(repository.findById).toHaveBeenCalledWith(1, 3);
  });

  it('rejects reading a locality that does not exist under the venue', async () => {
    repository.findById.mockResolvedValue(null);

    await expect(service.findOne(1, 404)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('updates locality fields and allows keeping its current name', async () => {
    repository.findById.mockResolvedValue(locality(3, 1));

    await expect(service.update(1, 3, {
      name: '  Norte ',
      active: false,
    })).resolves.toMatchObject({
      id: 3,
      venueId: 1,
      name: 'Norte',
      active: false,
    });
    expect(repository.hasName).toHaveBeenCalledWith(1, 'norte', 3);
  });

  it('updates locality capacity', async () => {
    repository.findById.mockResolvedValue(locality(3, 1));

    await expect(service.update(1, 3, { capacity: 1800 })).resolves.toMatchObject({
      id: 3,
      capacity: 1800,
    });
    expect(repository.saveWithCapacityGuard).toHaveBeenCalledWith(expect.objectContaining({
      capacity: 1800,
    }));
  });

  it('rejects reducing physical capacity below configured or committed inventory', async () => {
    repository.findById.mockResolvedValue(locality(3, 1, { capacity: 200 }));
    repository.saveWithCapacityGuard.mockRejectedValue(new VenueLocalityCapacityConflictError());

    await expect(service.update(1, 3, { capacity: 100 }))
      .rejects.toBeInstanceOf(ConflictException);
    expect(repository.save).not.toHaveBeenCalled();
  });

  it('updates status without losing the persisted normalized name', async () => {
    repository.findById.mockResolvedValue(locality(3, 1));

    await expect(service.update(1, 3, { active: false })).resolves.toMatchObject({
      id: 3,
      name: 'Norte',
      active: false,
    });
    expect(repository.hasName).toHaveBeenCalledWith(1, 'norte', 3);
    expect(repository.save).toHaveBeenCalledWith(expect.objectContaining({
      normalizedName: 'norte',
    }));
  });

  it('rejects a duplicate name when updating a locality', async () => {
    repository.findById.mockResolvedValue(locality(3, 1));
    repository.hasName.mockResolvedValue(true);

    await expect(service.update(1, 3, { name: 'Sur' }))
      .rejects.toBeInstanceOf(ConflictException);
    expect(repository.save).not.toHaveBeenCalled();
  });

  it('deletes an unreferenced locality without deleting its venue', async () => {
    repository.findById.mockResolvedValue(locality(3, 1));
    repository.remove.mockResolvedValue(true);

    await expect(service.remove(1, 3)).resolves.toEqual({
      message: 'Localidad #3 eliminada correctamente',
    });
    expect(repository.remove).toHaveBeenCalledWith(1, 3);
  });

  it('rejects deleting a locality referenced by dependent records', async () => {
    repository.findById.mockResolvedValue(locality(3, 1));
    repository.remove.mockRejectedValue(new QueryFailedError('DELETE', [], {
      code: 'ER_ROW_IS_REFERENCED_2',
    }));

    await expect(service.remove(1, 3))
      .rejects.toThrow('tiene registros asociados');
  });

  it('validates required names and optional active status', async () => {
    const invalidName = Object.assign(new CreateVenueLocalityDto(), { name: ' \t ' });
    const invalidActive = Object.assign(new UpdateVenueLocalityDto(), { active: 'false' });

    await expect(validate(invalidName)).resolves.not.toHaveLength(0);
    await expect(validate(invalidActive)).resolves.not.toHaveLength(0);
  });

  it.each([
    ['zero', 0],
    ['negative', -1],
    ['decimal', 1.5],
    ['above the MySQL unsigned int range', 4_294_967_296],
  ])('rejects a %s capacity', async (_label, capacity) => {
    const createDto = Object.assign(new CreateVenueLocalityDto(), {
      name: 'Norte',
      capacity,
    });
    const updateDto = Object.assign(new UpdateVenueLocalityDto(), { capacity });

    await expect(validate(createDto)).resolves.not.toHaveLength(0);
    await expect(validate(updateDto)).resolves.not.toHaveLength(0);
  });

  it('allows the maximum MySQL unsigned int capacity and an unset capacity', async () => {
    const maximum = Object.assign(new CreateVenueLocalityDto(), {
      name: 'Norte',
      capacity: 4_294_967_295,
    });
    const unset = Object.assign(new CreateVenueLocalityDto(), { name: 'Sur' });

    await expect(validate(maximum)).resolves.toHaveLength(0);
    await expect(validate(unset)).resolves.toHaveLength(0);
  });
});
