import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { CommunicationSecurityGuard } from './common/guards/communication-security.guard';
import { DatabaseModule } from './config/database.module';
import { validateChatIntegrationEnvironment, validateEnvironment } from './config/environment';
import { DirectChatModule } from './modules/direct-chat/direct-chat.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, validate: env => validateChatIntegrationEnvironment(validateEnvironment(env)) }),
    DatabaseModule, DirectChatModule,
  ],
  providers: [{ provide: APP_GUARD, useClass: CommunicationSecurityGuard }],
})
export class AppModule {}
