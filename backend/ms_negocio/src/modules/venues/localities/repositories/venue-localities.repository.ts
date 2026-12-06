import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { Venue } from '../../entities/venue.entity';
import { MatchLocalityInventory } from '../../../ticket-inventory/entities/match-locality-inventory.entity';
import { VenueLocality } from '../entities/venue-locality.entity';

export class VenueLocalityCapacityConflictError extends Error {
  constructor() {
    super('La capacidad no puede ser menor que cupos configurados, reservados o vendidos');
    this.name = VenueLocalityCapacityConflictError.name;
  }
}

export class VenueLocalityNotFoundError extends Error {
  constructor() {
    super('La localidad ya no existe');
    this.name = VenueLocalityNotFoundError.name;
  }
}

@Injectable()
export class VenueLocalitiesRepository {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  findVenue(id: number): Promise<Venue | null> {
    return this.dataSource.getRepository(Venue).findOneBy({ id });
  }

  findAll(venueId: number): Promise<VenueLocality[]> {
    return this.dataSource.getRepository(VenueLocality).find({
      where: { venueId },
      order: { name: 'ASC', id: 'ASC' },
    });
  }

  findById(venueId: number, id: number): Promise<VenueLocality | null> {
    return this.dataSource.getRepository(VenueLocality).findOneBy({ venueId, id });
  }

  async hasName(
    venueId: number,
    normalizedName: string,
    excludedId?: number,
  ): Promise<boolean> {
    const query = this.dataSource.getRepository(VenueLocality)
      .createQueryBuilder('locality')
      .where('locality.venueId = :venueId', { venueId })
      .andWhere('locality.normalizedName = :normalizedName', { normalizedName });
    if (excludedId !== undefined) {
      query.andWhere('locality.id != :excludedId', { excludedId });
    }
    return (await query.getOne()) !== null;
  }

  save(locality: VenueLocality): Promise<VenueLocality> {
    return this.dataSource.getRepository(VenueLocality).save(locality);
  }

  saveWithCapacityGuard(locality: VenueLocality): Promise<VenueLocality> {
    return this.dataSource.transaction(async manager => {
      const localities = manager.getRepository(VenueLocality);
      const lockedLocality = await localities.findOne({
        where: { id: locality.id, venueId: locality.venueId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!lockedLocality) throw new VenueLocalityNotFoundError();

      const inventoryQuery = manager.getRepository(MatchLocalityInventory)
        .createQueryBuilder('inventory')
        .where('inventory.localityId = :localityId', { localityId: locality.id });
      if (locality.capacity === null) {
        inventoryQuery.andWhere(
          '(inventory.capacityLimit > 0 OR inventory.reservedCount + inventory.soldCount > 0)',
        );
      } else {
        inventoryQuery.andWhere(
          '(inventory.capacityLimit > :capacity OR inventory.reservedCount + inventory.soldCount > :capacity)',
          { capacity: locality.capacity },
        );
      }
      if (await inventoryQuery.getCount() > 0) {
        throw new VenueLocalityCapacityConflictError();
      }

      lockedLocality.name = locality.name;
      lockedLocality.normalizedName = locality.normalizedName;
      lockedLocality.description = locality.description;
      lockedLocality.active = locality.active;
      lockedLocality.capacity = locality.capacity;
      return localities.save(lockedLocality);
    });
  }

  async remove(venueId: number, id: number): Promise<boolean> {
    const result = await this.dataSource.getRepository(VenueLocality).delete({ venueId, id });
    return (result.affected ?? 0) > 0;
  }
}
