import { ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { COMMUNICATION_HTTP_METHODS } from './config/environment';
import { AppModule } from './app.module';
import { ChatSocketIoAdapter } from './modules/direct-chat/chat-socket-io.adapter';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule);
  const config = app.get(ConfigService);
  const origins = config.getOrThrow<string[]>('CORS_ORIGINS');
  app.setGlobalPrefix('comunicacion');
  app.enableCors({ origin: origins, methods: COMMUNICATION_HTTP_METHODS, allowedHeaders: ['Content-Type', 'Authorization'] });
  app.useWebSocketAdapter(new ChatSocketIoAdapter(app, origins));
  app.useGlobalPipes(new ValidationPipe({ transform: true, whitelist: true, forbidNonWhitelisted: true }));
  app.enableShutdownHooks();
  await app.listen(config.getOrThrow<number>('PORT'));
}

void bootstrap();
