import type { IO } from '../rooms/broadcast';
import { broadcast } from '../rooms/broadcast';
import { getRoom, saveRoom, type ServerRoom } from '../rooms/roomStore';
import { handleTimeout } from './gameEngine';

const timers = new Map<string, NodeJS.Timeout>();

export function clearTurnTimer(roomId: string) {
  const t = timers.get(roomId);
  if (t) clearTimeout(t);
  timers.delete(roomId);
}

/** One server-side timer per room, always aimed at the current `turnDeadline`. */
function scheduleTurnTimer(io: IO, room: ServerRoom) {
  clearTurnTimer(room.roomId);
  const { phase, turnDeadline } = room.gameState;
  if (phase !== 'PLAYING' || turnDeadline === null) return;

  const delay = Math.max(0, turnDeadline - Date.now()) + 50;
  const t = setTimeout(() => {
    timers.delete(room.roomId);
    const current = getRoom(room.roomId);
    if (!current) return;
    const res = handleTimeout(current, Date.now());
    if (res.ok) {
      saveRoom(res.room);
      afterChange(io, res.room);
    }
  }, delay);
  t.unref?.();
  timers.set(room.roomId, t);
}

/** Call after every state change: tell everyone, and re-arm the turn timer. */
export function afterChange(io: IO, room: ServerRoom, event: 'room_update' | 'game_started' = 'room_update') {
  broadcast(io, room, event);
  scheduleTurnTimer(io, room);
}
