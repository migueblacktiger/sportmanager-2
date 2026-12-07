import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { Venue } from '../../entities/venue.entity';
import { VenueLocality } from '../entities/venue-locality.entity';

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

  async remove(venueId: number, id: number): Promise<boolean> {
    const result = await this.dataSource.getRepository(VenueLocality).delete({ venueId, id });
    return (result.affected ?? 0) > 0;
  }
}
