import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Hincha } from '../hinchas/entities/hincha.entity';
import { TeamsModule } from '../teams/teams.module';
import { HinchaTeamFollow } from './entities/hincha-team-follow.entity';
import { HinchaTeamFollowsController } from './hincha-team-follows.controller';
import { HinchaTeamFollowsService } from './hincha-team-follows.service';

@Module({
  imports: [TeamsModule, TypeOrmModule.forFeature([Hincha, HinchaTeamFollow])],
  controllers: [HinchaTeamFollowsController],
  providers: [HinchaTeamFollowsService],
})
export class HinchaTeamFollowsModule {}
