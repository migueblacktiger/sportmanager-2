import {
  ConflictException, Injectable, NotFoundException,
} from '@nestjs/common';
import { QueryFailedError } from 'typeorm';
import { CreateVenueLocalityDto } from './dto/create-venue-locality.dto';
import { UpdateVenueLocalityDto } from './dto/update-venue-locality.dto';
import { VenueLocalityResponseDto } from './dto/venue-locality-response.dto';
import { VenueLocality } from './entities/venue-locality.entity';
import { VenueLocalityMapper } from './mappers/venue-locality.mapper';
import {
  VenueLocalitiesRepository, VenueLocalityCapacityConflictError, VenueLocalityNotFoundError,
} from './repositories/venue-localities.repository';

const DUPLICATE_CODES = ['ER_DUP_ENTRY'];
const REFERENCE_CODES = ['ER_ROW_IS_REFERENCED_2', 'ER_ROW_IS_REFERENCED'];
const MISSING_REFERENCE_CODES = ['ER_NO_REFERENCED_ROW_2', 'ER_NO_REFERENCED_ROW'];

@Injectable()
export class VenueLocalitiesService {
  constructor(
    private readonly repository: VenueLocalitiesRepository,
    private readonly mapper: VenueLocalityMapper,
  ) {}

  async create(
    venueId: number,
    dto: CreateVenueLocalityDto,
  ): Promise<VenueLocalityResponseDto> {
    await this.findVenue(venueId);
    const locality = this.mapper.toEntity(venueId, dto);
    await this.assertNameAvailable(venueId, locality.normalizedName);
    return this.mapper.toResponseDto(await this.save(locality));
  }

  async findAll(venueId: number): Promise<VenueLocalityResponseDto[]> {
    await this.findVenue(venueId);
    return this.mapper.toResponseDtoList(await this.repository.findAll(venueId));
  }

  async findOne(venueId: number, id: number): Promise<VenueLocalityResponseDto> {
    await this.findVenue(venueId);
    const locality = await this.repository.findById(venueId, id);
    if (!locality) throw new NotFoundException(`Localidad con id ${id} no encontrada`);
    return this.mapper.toResponseDto(locality);
  }

  async update(
    venueId: number,
    id: number,
    dto: UpdateVenueLocalityDto,
  ): Promise<VenueLocalityResponseDto> {
    await this.findVenue(venueId);
    const locality = await this.repository.findById(venueId, id);
    if (!locality) throw new NotFoundException(`Localidad con id ${id} no encontrada`);

    this.mapper.mergeEntity(locality, dto);
    await this.assertNameAvailable(venueId, locality.normalizedName, id);
    const saved = dto.capacity !== undefined
      ? await this.saveWithCapacityGuard(locality)
      : await this.save(locality);
    return this.mapper.toResponseDto(saved);
  }

  async remove(venueId: number, id: number): Promise<{ message: string }> {
    await this.findVenue(venueId);
    const locality = await this.repository.findById(venueId, id);
    if (!locality) throw new NotFoundException(`Localidad con id ${id} no encontrada`);
    try {
      if (!await this.repository.remove(venueId, id)) {
        throw new NotFoundException(`Localidad con id ${id} no encontrada`);
      }
    } catch (error: unknown) {
      if (this.hasCode(error, REFERENCE_CODES)) {
        throw new ConflictException(
          'No se puede eliminar la localidad porque tiene registros asociados',
        );
      }
      throw error;
    }
    return { message: `Localidad #${id} eliminada correctamente` };
  }

  private async findVenue(id: number): Promise<void> {
    if (!await this.repository.findVenue(id)) {
      throw new NotFoundException(`Escenario con id ${id} no encontrado`);
    }
  }

  private async assertNameAvailable(
    venueId: number,
    normalizedName: string,
    excludedId?: number,
  ): Promise<void> {
    if (await this.repository.hasName(venueId, normalizedName, excludedId)) {
      throw new ConflictException(
        'Ya existe una localidad con ese nombre en este escenario',
      );
    }
  }

  private async save(locality: VenueLocality): Promise<VenueLocality> {
    try {
      return await this.repository.save(locality);
    } catch (error: unknown) {
      this.throwForSaveError(error);
    }
  }

  private async saveWithCapacityGuard(locality: VenueLocality): Promise<VenueLocality> {
    try {
      return await this.repository.saveWithCapacityGuard(locality);
    } catch (error: unknown) {
      if (error instanceof VenueLocalityCapacityConflictError) {
        throw new ConflictException(error.message);
      }
      if (error instanceof VenueLocalityNotFoundError) {
        throw new NotFoundException(`Localidad con id ${locality.id} no encontrada`);
      }
      this.throwForSaveError(error);
    }
  }

  private throwForSaveError(error: unknown): never {
    if (this.hasCode(error, DUPLICATE_CODES)) {
      throw new ConflictException(
        'Ya existe una localidad con ese nombre en este escenario',
      );
    }
    if (this.hasCode(error, MISSING_REFERENCE_CODES)) {
      throw new NotFoundException('El escenario seleccionado ya no existe');
    }
    throw error;
  }

  private hasCode(error: unknown, codes: string[]): boolean {
    if (!(error instanceof QueryFailedError)) return false;
    const driverError: unknown = error.driverError;
    return typeof driverError === 'object' && driverError !== null
      && 'code' in driverError && typeof driverError.code === 'string'
      && codes.includes(driverError.code);
  }
}
