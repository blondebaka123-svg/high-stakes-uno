import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { io as connect, type Socket } from 'socket.io-client';
import type { AddressInfo } from 'net';
import type { Room, RoomAck } from '@hsuno/shared';
import { createServer } from '../src/server';

const { httpServer, io } = createServer('*');
let url = '';
const clients: Socket[] = [];

const client = () => {
  const s = connect(url, { transports: ['websocket'], forceNew: true });
  clients.push(s);
  return new Promise<Socket>((res) => s.on('connect', () => res(s)));
};
const call = <R>(s: Socket, ev: string, ...args: unknown[]) =>
  new Promise<R>((res) => s.emit(ev, ...args, res));

beforeAll(async () => {
  await new Promise<void>((r) => httpServer.listen(0, r));
  url = `http://localhost:${(httpServer.address() as AddressInfo).port}`;
});
afterAll(() => { clients.forEach((c) => c.close()); io.close(); httpServer.close(); });

describe('lobby flow', () => {
  it('creates, joins, readies and starts a game', async () => {
    const host = await client();
    const guest = await client();

    const created = await call<RoomAck>(host, 'create_room', { name: 'Host' });
    if (!created.ok) throw new Error(created.error);
    const code = created.room.roomId;
    expect(code).toMatch(/^[A-HJ-NP-Z2-9]{6}$/);

    const joined = await call<RoomAck>(guest, 'join_room', { name: 'Guest', roomId: code.toLowerCase() });
    expect(joined.ok).toBe(true);

    // Not ready yet -> start refused
    expect((await call<{ ok: boolean }>(host, 'start_game')).ok).toBe(false);

    // Guest can't change settings
    expect((await call<{ ok: boolean }>(guest, 'update_settings', { ante: 100 })).ok).toBe(false);
    expect((await call<{ ok: boolean }>(host, 'update_settings', { ante: 50 })).ok).toBe(true);

    await call(guest, 'toggle_ready');
    const started = new Promise<Room>((res) => guest.on('game_started', res));
    expect((await call<{ ok: boolean }>(host, 'start_game')).ok).toBe(true);

    const room = await started;
    expect(room.gameState.phase).toBe('PLAYING');
    expect(room.gameState.pot).toBe(100);
    expect(room.players.every((p) => p.chips === 950 && p.handCount === 7)).toBe(true);
    const me = room.players.find((p) => p.name === 'Guest')!;
    const them = room.players.find((p) => p.name === 'Host')!;
    expect(me.hand).toHaveLength(7);
    expect(them.hand).toHaveLength(0); // opponent's hand is hidden

    // The player on turn folds over the socket -> the other player wins the pot.
    const current = room.players[room.gameState.currentTurnIndex].id;
    const folder = current === host.id ? host : guest;
    const watcher = folder === host ? guest : host;
    const ended = new Promise<Room>((res) =>
      watcher.on('room_update', (r: Room) => r.gameState.phase === 'ROUND_END' && res(r)));
    expect((await call<{ ok: boolean }>(folder, 'draw_card')).ok).toBeDefined();
    expect((await call<{ ok: boolean }>(folder, 'fold_hand')).ok).toBe(true);
    const final = await ended;
    expect(final.gameState.roundResult).toMatchObject({ reason: 'LAST_STANDING', payout: 100 });
    expect(final.players.find((p) => p.id !== folder.id)!.chips).toBe(1050);
  });
});
