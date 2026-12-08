import type { INestApplication } from '@nestjs/common';
import { IoAdapter } from '@nestjs/platform-socket.io';
import type { Server, ServerOptions } from 'socket.io';

export class ChatSocketIoAdapter extends IoAdapter {
  constructor(app: INestApplication, private readonly origins: readonly string[]) { super(app); }

  override createIOServer(port: number | undefined, options?: Partial<ServerOptions>): Server {
    const serverOptions: Partial<ServerOptions> = {
      ...options,
      path: '/comunicacion/socket.io',
      transports: ['websocket'],
      allowUpgrades: false,
      serveClient: false,
      maxHttpBufferSize: 32_768,
      allowRequest: (request, decide) => {
        const origin = request.headers.origin;
        decide(null, typeof origin === 'string' && this.origins.includes(origin));
      },
    };
    // Nest types the adapter argument as required options. Socket.IO fills in defaults.
    return super.createIOServer(port, serverOptions as ServerOptions);
  }
}
