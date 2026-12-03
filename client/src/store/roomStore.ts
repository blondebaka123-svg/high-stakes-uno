'use client';
import { create } from 'zustand';
import type { Ack, BustMode, CardColor, HouseRules, Room, RoomAck } from '@hsuno/shared';
import { getSocket } from '@/lib/socket';

interface RoomStore {
  name: string;
  room: Room | null;
  playerId: string | null;
  error: string | null;
  /** serverTime - clientTime, so the turn countdown matches the server's clock. */
  clockOffset: number;
  setName: (name: string) => void;
  clearError: () => void;
  // lobby
  createRoom: () => Promise<string | null>;
  joinRoom: (roomId: string) => Promise<boolean>;
  toggleReady: () => Promise<void>;
  updateSettings: (p: { ante?: number; bustMode?: BustMode; houseRules?: Partial<HouseRules> }) => Promise<void>;
  startGame: () => Promise<void>;
  leaveRoom: () => void;
  // game
  playCard: (cardId: string, opts?: { chosenColor?: CardColor; targetId?: string }) => Promise<void>;
  drawCard: () => Promise<void>;
  placeBet: (amount: number) => Promise<void>;
  foldHand: () => Promise<void>;
  returnToLobby: () => Promise<void>;
}

const call = <R,>(send: (cb: (r: R) => void) => void) =>
  new Promise<R>((resolve) => send(resolve));

let bound = false;

export const useRoomStore = create<RoomStore>((set, get) => {
  const applyRoom = (room: Room) =>
    set({ room, clockOffset: (room.gameState.serverNow ?? Date.now()) - Date.now() });

  // Attach server -> client listeners once.
  const bind = () => {
    if (bound) return;
    bound = true;
    const socket = getSocket();
    socket.on('room_update', applyRoom);
    socket.on('game_started', applyRoom);
    socket.on('disconnect', () => set({ error: 'Disconnected from server.' }));
  };

  const report = (res: Ack) => set({ error: res.ok ? null : res.error });

  return {
    name: '',
    room: null,
    playerId: null,
    error: null,
    clockOffset: 0,

    setName: (name) => set({ name }),
    clearError: () => set({ error: null }),

    createRoom: async () => {
      bind();
      const res = await call<RoomAck>((cb) => getSocket().emit('create_room', { name: get().name }, cb));
      if (!res.ok) { set({ error: res.error }); return null; }
      applyRoom(res.room);
      set({ playerId: res.playerId, error: null });
      return res.room.roomId;
    },

    joinRoom: async (roomId) => {
      bind();
      const res = await call<RoomAck>((cb) =>
        getSocket().emit('join_room', { name: get().name, roomId }, cb));
      if (!res.ok) { set({ error: res.error }); return false; }
      applyRoom(res.room);
      set({ playerId: res.playerId, error: null });
      return true;
    },

    toggleReady: async () => report(await call<Ack>((cb) => getSocket().emit('toggle_ready', cb))),
    updateSettings: async (p) =>
      report(await call<Ack>((cb) => getSocket().emit('update_settings', p, cb))),
    startGame: async () => report(await call<Ack>((cb) => getSocket().emit('start_game', cb))),

    playCard: async (cardId, opts = {}) =>
      report(await call<Ack>((cb) => getSocket().emit('play_card', { cardId, ...opts }, cb))),
    drawCard: async () => report(await call<Ack>((cb) => getSocket().emit('draw_card', cb))),
    placeBet: async (amount) =>
      report(await call<Ack>((cb) => getSocket().emit('place_bet', { amount }, cb))),
    foldHand: async () => report(await call<Ack>((cb) => getSocket().emit('fold_hand', cb))),
    returnToLobby: async () => report(await call<Ack>((cb) => getSocket().emit('return_to_lobby', cb))),

    leaveRoom: () => {
      getSocket().emit('leave_room');
      set({ room: null, playerId: null });
    },
  };
});
