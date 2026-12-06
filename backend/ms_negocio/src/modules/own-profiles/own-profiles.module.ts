import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Hincha } from '../hinchas/entities/hincha.entity';
import { PlayerMapper } from '../players/mappers/player.mapper';
import { OwnProfilesController } from './own-profiles.controller';
import { OwnProfilesService } from './own-profiles.service';

@Module({
  imports: [TypeOrmModule.forFeature([Hincha])],
  controllers: [OwnProfilesController],
  providers: [OwnProfilesService, PlayerMapper],
})
export class OwnProfilesModule {}
