import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, QueryFailedError, Raw } from 'typeorm';
import { Hincha } from '../hinchas/entities/hincha.entity';
import { PlayerResponseDto } from '../players/dto/player-response.dto';
import { Player } from '../players/entities/player.entity';
import { PlayerMapper } from '../players/mappers/player.mapper';
import { CompleteOwnProfilesDto } from './complete-own-profiles.dto';

export interface OwnProfiles {
  hincha: boolean;
  jugador: PlayerResponseDto | null;
}

function ownedBy(userId: string) {
  // Compare BIGINT to BIGINT in MySQL while preserving the decimal string in JavaScript.
  return { userId: Raw(column => `${column} = CAST(:userId AS SIGNED)`, { userId }) };
}

@Injectable()
export class OwnProfilesService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly playerMapper: PlayerMapper,
  ) {}

  get(userId: string): Promise<OwnProfiles> {
    const owner = ownedBy(userId);
    return this.dataSource.transaction('REPEATABLE READ', async manager => {
      const hincha = await manager.existsBy(Hincha, owner);
      const player = await manager.findOneBy(Player, owner);
      return { hincha, jugador: player ? this.playerMapper.toResponseDto(player) : null };
    });
  }

  async complete(userId: string, input: CompleteOwnProfilesDto): Promise<OwnProfiles> {
    if (!input.hincha && !input.jugador) {
      throw new BadRequestException('Selecciona al menos un perfil');
    }

    const owner = ownedBy(userId);
    for (let attempt = 0; ; attempt++) {
      try {
        return await this.dataSource.transaction('READ COMMITTED', async manager => {
          let hincha = await manager.existsBy(Hincha, owner);
          if (input.hincha && !hincha) {
            await manager.insert(Hincha, { userId });
            hincha = true;
          }

          let player = await manager.findOneBy(Player, owner);
          if (input.jugador && !player) {
            const newPlayer = this.playerMapper.toEntity(input.jugador);
            newPlayer.userId = userId;
            await manager.insert(Player, newPlayer);
            player = await manager.findOneByOrFail(Player, owner);
          }
          return { hincha, jugador: player ? this.playerMapper.toResponseDto(player) : null };
        });
      } catch (error: unknown) {
        if (!(error instanceof QueryFailedError)) throw error;
        const code = error.driverError?.code;
        // Releer tras el rollback permite devolver el perfil creado por una solicitud concurrente.
        if (attempt === 0 && (code === 'ER_DUP_ENTRY' || code === 'ER_LOCK_DEADLOCK')) continue;
        if (code === 'ER_DUP_ENTRY') throw new ConflictException('Ya existe un jugador con esa identificacion');
        throw error;
      }
    }
  }
}
