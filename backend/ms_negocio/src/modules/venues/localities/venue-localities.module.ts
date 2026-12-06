import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Venue } from '../entities/venue.entity';
import { VenueLocality } from './entities/venue-locality.entity';
import { VenueLocalityMapper } from './mappers/venue-locality.mapper';
import { VenueLocalitiesRepository } from './repositories/venue-localities.repository';
import { VenueLocalitiesController } from './venue-localities.controller';
import { VenueLocalitiesService } from './venue-localities.service';

@Module({
  imports: [TypeOrmModule.forFeature([Venue, VenueLocality])],
  controllers: [VenueLocalitiesController],
  providers: [VenueLocalitiesService, VenueLocalitiesRepository, VenueLocalityMapper],
})
export class VenueLocalitiesModule {}
