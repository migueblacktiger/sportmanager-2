import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Hincha } from '../hinchas/entities/hincha.entity';
import { Player } from '../players/entities/player.entity';
import { ChatDirectoryController } from './chat-directory.controller';
import { ChatDirectoryGuard } from './chat-directory.guard';
import { ChatDirectoryService } from './chat-directory.service';

@Module({
  imports: [TypeOrmModule.forFeature([Hincha, Player])],
  controllers: [ChatDirectoryController],
  providers: [ChatDirectoryGuard, ChatDirectoryService],
})
export class ChatDirectoryModule {}
