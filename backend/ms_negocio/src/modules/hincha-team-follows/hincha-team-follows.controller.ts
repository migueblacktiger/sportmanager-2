import {
  BadRequestException, Controller, Delete, Get, HttpCode, HttpStatus, Param,
  ParseIntPipe, Put, Req, UnauthorizedException,
} from '@nestjs/common';
import type { Request } from 'express';
import { TeamResponseDto } from '../teams/dto/team-response.dto';
import { HinchaTeamFollowsService } from './hincha-team-follows.service';

type AuthenticatedRequest = Request & { authenticatedUserId?: string };

@Controller()
export class HinchaTeamFollowsController {
  constructor(private readonly follows: HinchaTeamFollowsService) {}

  @Get('me/team-follows/available-teams')
  availableTeams(@Req() request: AuthenticatedRequest): Promise<TeamResponseDto[]> {
    return this.follows.availableTeams(this.requireUserId(request));
  }

  @Get('me/team-follows')
  myTeams(@Req() request: AuthenticatedRequest): Promise<TeamResponseDto[]> {
    return this.follows.myTeams(this.requireUserId(request));
  }

  @Put('me/team-follows/:teamId')
  @HttpCode(HttpStatus.NO_CONTENT)
  follow(@Req() request: AuthenticatedRequest, @Param('teamId', ParseIntPipe) teamId: number): Promise<void> {
    return this.follows.follow(this.requireUserId(request), this.validateTeamId(teamId));
  }

  @Delete('me/team-follows/:teamId')
  @HttpCode(HttpStatus.NO_CONTENT)
  unfollow(@Req() request: AuthenticatedRequest, @Param('teamId', ParseIntPipe) teamId: number): Promise<void> {
    return this.follows.unfollow(this.requireUserId(request), this.validateTeamId(teamId));
  }

  // SecurityGuard delegates authorization of this exact method and path to ms_security.
  @Get('teams/:teamId/followers')
  followers(@Req() request: AuthenticatedRequest, @Param('teamId', ParseIntPipe) teamId: number): Promise<{ hinchaUserId: string }[]> {
    this.requireUserId(request);
    return this.follows.followers(this.validateTeamId(teamId));
  }

  private requireUserId(request: AuthenticatedRequest): string {
    if (!request.authenticatedUserId) throw new UnauthorizedException('Identidad autenticada requerida');
    return request.authenticatedUserId;
  }

  private validateTeamId(teamId: number): number {
    if (!Number.isInteger(teamId) || teamId <= 0 || teamId > 2147483647) {
      throw new BadRequestException('El identificador del equipo debe ser un entero positivo de hasta 2147483647');
    }
    return teamId;
  }
}
