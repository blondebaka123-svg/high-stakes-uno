import type { Server, Socket } from 'socket.io';
import type { ClientToServerEvents, ServerToClientEvents } from '@hsuno/shared';
import { viewFor, type ServerRoom } from './roomStore';

export type IO = Server<ClientToServerEvents, ServerToClientEvents>;
export type GameSocket = Socket<ClientToServerEvents, ServerToClientEvents>;

/** Send each player their own personalised view of the room. */
export function broadcast(io: IO, room: ServerRoom, event: 'room_update' | 'game_started' = 'room_update') {
  for (const p of room.players) io.to(p.id).emit(event, viewFor(room, p.id));
}
