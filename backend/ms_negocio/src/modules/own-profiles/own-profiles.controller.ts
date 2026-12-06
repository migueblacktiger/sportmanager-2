import { Body, Controller, Get, Put, Req, UnauthorizedException } from '@nestjs/common';
import type { Request } from 'express';
import { CompleteOwnProfilesDto } from './complete-own-profiles.dto';
import { OwnProfilesService, type OwnProfiles } from './own-profiles.service';

type AuthenticatedRequest = Request & { authenticatedUserId?: string };

@Controller('me/profiles')
export class OwnProfilesController {
  constructor(private readonly profiles: OwnProfilesService) {}

  @Get()
  get(@Req() request: AuthenticatedRequest): Promise<OwnProfiles> {
    return this.profiles.get(this.requireUserId(request));
  }

  @Put()
  complete(@Req() request: AuthenticatedRequest, @Body() input: CompleteOwnProfilesDto): Promise<OwnProfiles> {
    return this.profiles.complete(this.requireUserId(request), input);
  }

  private requireUserId(request: AuthenticatedRequest): string {
    if (!request.authenticatedUserId) throw new UnauthorizedException('Identidad autenticada requerida');
    return request.authenticatedUserId;
  }
}
