import {
  Body, Controller, Delete, Get, Param, ParseIntPipe, Patch, Post,
} from '@nestjs/common';
import { CreateVenueLocalityDto } from './dto/create-venue-locality.dto';
import { UpdateVenueLocalityDto } from './dto/update-venue-locality.dto';
import { VenueLocalityResponseDto } from './dto/venue-locality-response.dto';
import { VenueLocalitiesService } from './venue-localities.service';

@Controller('venues/:venueId/localities')
export class VenueLocalitiesController {
  constructor(private readonly service: VenueLocalitiesService) {}

  @Post()
  create(
    @Param('venueId', ParseIntPipe) venueId: number,
    @Body() dto: CreateVenueLocalityDto,
  ): Promise<VenueLocalityResponseDto> {
    return this.service.create(venueId, dto);
  }

  @Get()
  findAll(
    @Param('venueId', ParseIntPipe) venueId: number,
  ): Promise<VenueLocalityResponseDto[]> {
    return this.service.findAll(venueId);
  }

  @Get(':localityId')
  findOne(
    @Param('venueId', ParseIntPipe) venueId: number,
    @Param('localityId', ParseIntPipe) localityId: number,
  ): Promise<VenueLocalityResponseDto> {
    return this.service.findOne(venueId, localityId);
  }

  @Patch(':localityId')
  update(
    @Param('venueId', ParseIntPipe) venueId: number,
    @Param('localityId', ParseIntPipe) localityId: number,
    @Body() dto: UpdateVenueLocalityDto,
  ): Promise<VenueLocalityResponseDto> {
    return this.service.update(venueId, localityId, dto);
  }

  @Delete(':localityId')
  remove(
    @Param('venueId', ParseIntPipe) venueId: number,
    @Param('localityId', ParseIntPipe) localityId: number,
  ): Promise<{ message: string }> {
    return this.service.remove(venueId, localityId);
  }
}
