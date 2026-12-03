import type { Ack } from '@hsuno/shared';
import type { GameSocket, IO } from '../rooms/broadcast';
import { getRoomForSocket, saveRoom, type ServerRoom } from '../rooms/roomStore';
import {
  drawCard, foldHand, placeBet, playCard, resetToLobby, type EngineResult,
} from '../game/gameEngine';
import { afterChange } from '../game/turnTimer';

const fail = (error: string) => ({ ok: false as const, error });

export function registerGameHandlers(io: IO, socket: GameSocket) {
  /** Look up the caller's room, run one pure engine action, store + broadcast the result. */
  const run = (
    ack: ((r: Ack) => void) | undefined,
    action: (room: ServerRoom, now: number) => EngineResult
  ) => {
    const room = getRoomForSocket(socket.id);
    if (!room) return ack?.(fail('You are not in a room.'));
    const res = action(room, Date.now());
    if (!res.ok) return ack?.(fail(res.error));
    saveRoom(res.room);
    afterChange(io, res.room);
    ack?.({ ok: true });
  };

  socket.on('play_card', (payload, ack) =>
    run(ack, (room, now) =>
      playCard(room, socket.id, {
        cardId: String(payload?.cardId ?? ''),
        chosenColor: payload?.chosenColor,
        targetId: payload?.targetId,
      }, now)));

  socket.on('draw_card', (ack) => run(ack, (room, now) => drawCard(room, socket.id, now)));

  socket.on('place_bet', (payload, ack) =>
    run(ack, (room, now) => placeBet(room, socket.id, Number(payload?.amount), now)));

  socket.on('fold_hand', (ack) => run(ack, (room, now) => foldHand(room, socket.id, now)));

  socket.on('return_to_lobby', (ack) => {
    const room = getRoomForSocket(socket.id);
    if (!room) return ack?.(fail('You are not in a room.'));
    const host = room.players.find((p) => p.id === room.hostId);
    const hostGone = !host || host.isConnected === false;
    if (room.hostId !== socket.id && !hostGone) return ack?.(fail('Only the host can do that.'));
    if (room.gameState.phase !== 'ROUND_END') return ack?.(fail('The round is still running.'));

    const next = resetToLobby(room);
    saveRoom(next);
    afterChange(io, next);
    ack?.({ ok: true });
  });
}
