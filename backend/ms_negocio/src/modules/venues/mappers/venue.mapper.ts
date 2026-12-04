import { Injectable } from '@nestjs/common';
import { CreateVenueDto } from '../dto/create-venue.dto';
import { UpdateVenueDto } from '../dto/update-venue.dto';
import { VenueResponseDto } from '../dto/venue-response.dto';
import { Venue } from '../entities/venue.entity';

@Injectable()
export class VenueMapper {
  toEntity(dto: CreateVenueDto, parentVenue: Venue | null = null): Venue {
    const venue = new Venue();
    venue.name = dto.name;
    venue.address = dto.address ?? null;
    venue.description = dto.description ?? null;
    venue.active = true;
    venue.parentVenueId = dto.parentVenueId ?? null;
    venue.parentVenue = parentVenue;
    venue.childVenues = [];
    return venue;
  }

  mergeEntity(entity: Venue, dto: UpdateVenueDto, parentVenue?: Venue | null): Venue {
    if (dto.name !== undefined) entity.name = dto.name;
    if (dto.address !== undefined) entity.address = dto.address;
    if (dto.description !== undefined) entity.description = dto.description;
    if (dto.active !== undefined) entity.active = dto.active;
    if (dto.parentVenueId !== undefined) {
      entity.parentVenueId = dto.parentVenueId ?? null;
      entity.parentVenue = parentVenue ?? null;
    }
    return entity;
  }

  toResponseDto(entity: Venue): VenueResponseDto {
    return {
      id: entity.id,
      name: entity.name,
      address: entity.address,
      description: entity.description,
      active: entity.active,
      parentVenueId: entity.parentVenueId ?? entity.parentVenue?.id ?? null,
      parentVenue: entity.parentVenue
        ? { id: entity.parentVenue.id, name: entity.parentVenue.name }
        : null,
      childVenues: (entity.childVenues ?? []).map(child => ({ id: child.id, name: child.name })),
    };
  }

  toResponseDtoList(entities: Venue[]): VenueResponseDto[] {
    return entities.map(entity => this.toResponseDto(entity));
  }
}
