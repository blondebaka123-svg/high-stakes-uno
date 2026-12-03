import { randomInt } from 'crypto';
import {
  ROOM_CODE_LENGTH, MAX_PLAYERS, STARTING_CHIPS, createInitialGameState,
  type Card, type Player, type Room, type RoomSettings,
} from '@hsuno/shared';

/** Server-only room: includes piles that must never reach clients. */
export interface ServerRoom extends Room {
  drawPile: Card[];
  discardPile: Card[];
}

// No 0/O/1/I so codes are easy to read out loud.
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

const rooms = new Map<string, ServerRoom>();
const socketToRoom = new Map<string, string>();

export const defaultSettings = (): RoomSettings => ({
  ante: 10,
  maxPlayers: MAX_PLAYERS,
  isPrivate: true,
  startingChips: STARTING_CHIPS,
  bustLimit: 21,
  bustMode: 'TABLE_PILE',
  houseRules: {
    allInWildEnabled: false,
    sideBetsEnabled: false,
    stackDrawCards: false,
    casinoCardsEnabled: true,
  },
});

function generateRoomCode(): string {
  for (;;) {
    let code = '';
    for (let i = 0; i < ROOM_CODE_LENGTH; i++) code += ALPHABET[randomInt(ALPHABET.length)];
    if (!rooms.has(code)) return code;
  }
}

export function makePlayer(id: string, name: string, isHost: boolean): Player {
  return {
    id, name, isHost,
    chips: STARTING_CHIPS,
    hand: [],
    currentBet: 0,
    isReady: isHost, // host is implicitly ready
    isConnected: true,
  };
}

export function createRoom(hostId: string, hostName: string): ServerRoom {
  const roomId = generateRoomCode();
  const room: ServerRoom = {
    roomId,
    hostId,
    players: [makePlayer(hostId, hostName, true)],
    settings: defaultSettings(),
    gameState: createInitialGameState(),
    drawPile: [],
    discardPile: [],
  };
  rooms.set(roomId, room);
  socketToRoom.set(hostId, roomId);
  return room;
}

export const getRoom = (roomId: string) => rooms.get(roomId);
export const getRoomForSocket = (socketId: string) => {
  const id = socketToRoom.get(socketId);
  return id ? rooms.get(id) : undefined;
};

/** The engine is pure and returns new room objects; this swaps the stored one. */
export const saveRoom = (room: ServerRoom) => { rooms.set(room.roomId, room); };
export const deleteRoom = (roomId: string) => { rooms.delete(roomId); };
export const detachSocket = (socketId: string) => { socketToRoom.delete(socketId); };

export function addPlayer(room: ServerRoom, id: string, name: string) {
  room.players.push(makePlayer(id, name, false));
  socketToRoom.set(id, room.roomId);
}

/** Lobby-only removal; deletes empty rooms and hands host to the next player. */
export function removePlayer(socketId: string): ServerRoom | undefined {
  const room = getRoomForSocket(socketId);
  socketToRoom.delete(socketId);
  if (!room) return undefined;

  room.players = room.players.filter((p) => p.id !== socketId);
  if (room.players.length === 0) {
    rooms.delete(room.roomId);
    return undefined;
  }
  if (room.hostId === socketId) {
    const next = room.players[0];
    room.hostId = next.id;
    next.isHost = true;
    next.isReady = true;
  }
  return room;
}

/** What a specific player is allowed to see: own hand only, no piles. */
export function viewFor(room: ServerRoom, viewerId: string): Room {
  const { drawPile: _d, discardPile: _x, ...pub } = room;
  return {
    ...pub,
    gameState: { ...pub.gameState, serverNow: Date.now() },
    players: pub.players.map((p) => ({
      ...p,
      handCount: p.hand.length,
      hand: p.id === viewerId ? p.hand : [],
    })),
  };
}
