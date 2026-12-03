import cors from 'cors';
import express from 'express';
import { createServer as createHttpServer } from 'http';
import { Server } from 'socket.io';
import type { ClientToServerEvents, ServerToClientEvents } from '@hsuno/shared';
import { registerGameHandlers } from './socketHandlers/gameHandler';
import { registerRoomHandlers } from './socketHandlers/roomHandler';

export function createServer(clientOrigin: string | string[] = 'http://localhost:3000') {
  const app = express();
  app.use(cors({ origin: clientOrigin }));
  app.get('/health', (_req, res) => res.json({ ok: true }));

  const httpServer = createHttpServer(app);
  const io = new Server<ClientToServerEvents, ServerToClientEvents>(httpServer, {
    cors: { origin: clientOrigin },
  });
  io.on('connection', (socket) => {
    registerRoomHandlers(io, socket);
    registerGameHandlers(io, socket);
  });

  return { httpServer, io };
}
