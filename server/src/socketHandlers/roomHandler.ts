import {
  ANTE_OPTIONS, MAX_NAME_LENGTH, MIN_PLAYERS, type HouseRules,
} from '@hsuno/shared';
import { broadcast, type GameSocket, type IO } from '../rooms/broadcast';
import {
  addPlayer, createRoom, deleteRoom, detachSocket, getRoom, getRoomForSocket,
  removePlayer, saveRoom, viewFor,
} from '../rooms/roomStore';
import { forfeitPlayer, startRound } from '../game/gameEngine';
import { afterChange, clearTurnTimer } from '../game/turnTimer';

const fail = (error: string) => ({ ok: false as const, error });

function cleanName(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const name = raw.trim().replace(/\s+/g, ' ');
  return name.length >= 1 && name.length <= MAX_NAME_LENGTH ? name : null;
}

function leave(io: IO, socket: GameSocket) {
  const room = getRoomForSocket(socket.id);
  for (const code of socket.rooms) if (code !== socket.id) socket.leave(code);
  if (!room) return;

  if (room.gameState.phase === 'LOBBY') {
    const remaining = removePlayer(socket.id);
    if (remaining) broadcast(io, remaining);
    else clearTurnTimer(room.roomId);
    return;
  }

  // Mid-game: forfeit but keep the seat so turn indices stay valid.
  detachSocket(socket.id);
  const res = forfeitPlayer(room, socket.id, Date.now());
  const updated = res.ok ? res.room : room;
  if (updated.players.every((p) => p.isConnected === false)) {
    deleteRoom(updated.roomId);
    clearTurnTimer(updated.roomId);
    return;
  }
  saveRoom(updated);
  afterChange(io, updated);
}

export function registerRoomHandlers(io: IO, socket: GameSocket) {
  socket.on('create_room', (payload, ack) => {
    const name = cleanName(payload?.name);
    if (!name) return ack(fail(`Enter a name (1-${MAX_NAME_LENGTH} characters).`));

    if (getRoomForSocket(socket.id)) leave(io, socket);
    const room = createRoom(socket.id, name);
    socket.join(room.roomId);

    ack({ ok: true, room: viewFor(room, socket.id), playerId: socket.id });
  });

  socket.on('join_room', (payload, ack) => {
    const name = cleanName(payload?.name);
    if (!name) return ack(fail(`Enter a name (1-${MAX_NAME_LENGTH} characters).`));

    const code = String(payload?.roomId ?? '').trim().toUpperCase();
    const room = getRoom(code);
    if (!room) return ack(fail('Room not found. Check the code and try again.'));
    if (room.gameState.phase !== 'LOBBY') return ack(fail('That game has already started.'));
    if (room.players.length >= room.settings.maxPlayers) return ack(fail('Room is full.'));
    if (room.players.some((p) => p.name.toLowerCase() === name.toLowerCase())) {
      return ack(fail('That name is taken in this room.'));
    }

    if (getRoomForSocket(socket.id)) leave(io, socket);
    addPlayer(room, socket.id, name);
    socket.join(room.roomId);

    ack({ ok: true, room: viewFor(room, socket.id), playerId: socket.id });
    broadcast(io, room);
  });

  socket.on('toggle_ready', (ack) => {
    const room = getRoomForSocket(socket.id);
    if (!room) return ack?.(fail('You are not in a room.'));
    if (room.gameState.phase !== 'LOBBY') return ack?.(fail('Game already started.'));

    const player = room.players.find((p) => p.id === socket.id)!;
    if (player.isHost) return ack?.(fail('The host is always ready.'));

    player.isReady = !player.isReady;
    ack?.({ ok: true });
    broadcast(io, room);
  });

  socket.on('update_settings', (payload, ack) => {
    const room = getRoomForSocket(socket.id);
    if (!room) return ack?.(fail('You are not in a room.'));
    if (room.hostId !== socket.id) return ack?.(fail('Only the host can change settings.'));
    if (room.gameState.phase !== 'LOBBY') return ack?.(fail('Game already started.'));

    let stakesChanged = false;
    if (payload?.ante !== undefined) {
      if (!(ANTE_OPTIONS as readonly number[]).includes(payload.ante)) {
        return ack?.(fail('Invalid ante amount.'));
      }
      if (payload.ante !== room.settings.ante) {
        room.settings.ante = payload.ante;
        stakesChanged = true;
      }
    }
    if (payload?.bustMode !== undefined) {
      if (payload.bustMode !== 'HAND' && payload.bustMode !== 'TABLE_PILE') {
        return ack?.(fail('Invalid bust rule.'));
      }
      if (payload.bustMode !== room.settings.bustMode) {
        room.settings.bustMode = payload.bustMode;
        stakesChanged = true;
      }
    }
    if (payload?.houseRules) {
      for (const key of Object.keys(room.settings.houseRules) as (keyof HouseRules)[]) {
        const v = payload.houseRules[key];
        if (typeof v === 'boolean') room.settings.houseRules[key] = v;
      }
    }
    // Everyone must re-confirm after the stakes or core rules change.
    if (stakesChanged) for (const p of room.players) if (!p.isHost) p.isReady = false;

    ack?.({ ok: true });
    broadcast(io, room);
  });

  socket.on('start_game', (ack) => {
    const room = getRoomForSocket(socket.id);
    if (!room) return ack?.(fail('You are not in a room.'));
    if (room.hostId !== socket.id) return ack?.(fail('Only the host can start the game.'));
    if (room.gameState.phase !== 'LOBBY') return ack?.(fail('Game already started.'));
    if (room.players.length < MIN_PLAYERS) return ack?.(fail(`Need at least ${MIN_PLAYERS} players.`));

    const unready = room.players.filter((p) => !p.isReady);
    if (unready.length) return ack?.(fail(`Waiting on: ${unready.map((p) => p.name).join(', ')}`));

    const res = startRound(room, Date.now());
    if (!res.ok) return ack?.(fail(res.error));

    saveRoom(res.room);
    ack?.({ ok: true });
    afterChange(io, res.room, 'game_started');
  });

  socket.on('leave_room', () => leave(io, socket));
  socket.on('disconnect', () => leave(io, socket));
}
