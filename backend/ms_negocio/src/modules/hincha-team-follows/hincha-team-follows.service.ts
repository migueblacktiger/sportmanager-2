import { ConflictException, ForbiddenException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { QueryFailedError, Raw, Repository } from 'typeorm';
import { Hincha } from '../hinchas/entities/hincha.entity';
import { TeamResponseDto } from '../teams/dto/team-response.dto';
import { TeamsService } from '../teams/teams.service';
import { HinchaTeamFollow } from './entities/hincha-team-follow.entity';

function exactUserId(userId: string) {
  // Compare BIGINT values in MySQL without converting the ID to a JavaScript number.
  return Raw(column => `${column} = CAST(:userId AS SIGNED)`, { userId });
}

@Injectable()
export class HinchaTeamFollowsService {
  constructor(
    private readonly teams: TeamsService,
    @InjectRepository(Hincha) private readonly hinchas: Repository<Hincha>,
    @InjectRepository(HinchaTeamFollow) private readonly follows: Repository<HinchaTeamFollow>,
  ) {}

  async availableTeams(userId: string): Promise<TeamResponseDto[]> {
    await this.requireHincha(userId);
    return this.teams.findAll();
  }

  async myTeams(userId: string): Promise<TeamResponseDto[]> {
    await this.requireHincha(userId);
    const follows = await this.follows.find({
      where: { hinchaUserId: exactUserId(userId) },
      relations: { team: true },
      select: { hinchaUserId: true, teamId: true, team: { id: true, name: true, description: true, active: true } },
      order: { team: { name: 'ASC', id: 'ASC' } },
    });
    return follows.map(({ team }) => team);
  }

  async follow(userId: string, teamId: number): Promise<void> {
    await this.requireHincha(userId);
    await this.teams.findOne(teamId);
    try {
      await this.follows.insert({ hinchaUserId: userId, teamId });
    } catch (error: unknown) {
      if (!(error instanceof QueryFailedError)) throw error;
      const code = error.driverError?.code;
      // The composite primary key is the only unique constraint on this table.
      if (code === 'ER_DUP_ENTRY') return;
      if (code !== 'ER_NO_REFERENCED_ROW_2' && code !== 'ER_NO_REFERENCED_ROW') throw error;
      // A referenced row may disappear between validation and insertion.
      await this.requireHincha(userId);
      await this.teams.findOne(teamId);
      throw new ConflictException('No se pudo guardar el seguimiento. Vuelve a intentarlo.');
    }
  }

  async unfollow(userId: string, teamId: number): Promise<void> {
    await this.requireHincha(userId);
    await this.follows.delete({ hinchaUserId: exactUserId(userId), teamId });
  }

  async followers(teamId: number): Promise<{ hinchaUserId: string }[]> {
    await this.teams.findOne(teamId);
    const follows = await this.follows.find({
      where: { teamId },
      select: { hinchaUserId: true },
      order: { hinchaUserId: 'ASC' },
    });
    return follows.map(({ hinchaUserId }) => ({ hinchaUserId }));
  }

  private async requireHincha(userId: string): Promise<void> {
    if (!await this.hinchas.existsBy({ userId: exactUserId(userId) })) {
      throw new ForbiddenException('Completa tu perfil de Hincha para gestionar equipos seguidos');
    }
  }
}
