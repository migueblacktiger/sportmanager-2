import { Injectable } from '@nestjs/common';
import { CreateVenueLocalityDto } from '../dto/create-venue-locality.dto';
import { UpdateVenueLocalityDto } from '../dto/update-venue-locality.dto';
import { VenueLocalityResponseDto } from '../dto/venue-locality-response.dto';
import { VenueLocality } from '../entities/venue-locality.entity';

@Injectable()
export class VenueLocalityMapper {
  toEntity(venueId: number, dto: CreateVenueLocalityDto): VenueLocality {
    const locality = new VenueLocality();
    locality.venueId = venueId;
    locality.name = this.normalizeName(dto.name);
    locality.normalizedName = this.normalizedName(locality.name);
    locality.description = dto.description ?? null;
    locality.active = dto.active ?? true;
    locality.capacity = dto.capacity ?? null;
    return locality;
  }

  mergeEntity(locality: VenueLocality, dto: UpdateVenueLocalityDto): VenueLocality {
    if (dto.name !== undefined) {
      locality.name = this.normalizeName(dto.name);
      locality.normalizedName = this.normalizedName(locality.name);
    }
    if (dto.description !== undefined) locality.description = dto.description;
    if (dto.active !== undefined) locality.active = dto.active;
    if (dto.capacity !== undefined) locality.capacity = dto.capacity;
    return locality;
  }

  toResponseDto(locality: VenueLocality): VenueLocalityResponseDto {
    return {
      id: locality.id,
      venueId: locality.venueId,
      name: locality.name,
      description: locality.description,
      active: locality.active,
      capacity: locality.capacity ?? null,
    };
  }

  toResponseDtoList(localities: VenueLocality[]): VenueLocalityResponseDto[] {
    return localities.map(locality => this.toResponseDto(locality));
  }

  private normalizeName(name: string): string {
    return name.trim().replace(/\s+/gu, ' ');
  }

  private normalizedName(name: string): string {
    return name.toLowerCase();
  }
}
