import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Raw, Repository } from 'typeorm';
import { Hincha } from '../hinchas/entities/hincha.entity';
import { Player } from '../players/entities/player.entity';

export interface ChatProfileEligibility { userId: string; hincha: boolean; jugador: boolean }

@Injectable()
export class ChatDirectoryService {
  constructor(
    @InjectRepository(Hincha) private readonly hinchas: Repository<Hincha>,
    @InjectRepository(Player) private readonly players: Repository<Player>,
  ) {}

  async eligibility(userIds: string[]): Promise<ChatProfileEligibility[]> {
    if (userIds.some(id => !/^[1-9][0-9]{0,18}$/.test(id) || BigInt(id) > 9223372036854775807n)) {
      throw new BadRequestException('Identificador de usuario inválido');
    }
    return Promise.all(userIds.map(async userId => {
      const owner = { userId: Raw(column => `${column} = CAST(:userId AS SIGNED)`, { userId }) };
      const [hincha, jugador] = await Promise.all([this.hinchas.existsBy(owner), this.players.existsBy(owner)]);
      return { userId, hincha, jugador };
    }));
  }
}
