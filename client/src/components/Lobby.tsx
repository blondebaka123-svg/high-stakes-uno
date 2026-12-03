'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { MAX_NAME_LENGTH, ROOM_CODE_LENGTH } from '@hsuno/shared';
import { useRoomStore } from '@/store/roomStore';

export default function Lobby() {
  const router = useRouter();
  const { name, setName, createRoom, joinRoom, error, clearError } = useRoomStore();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);

  const nameOk = name.trim().length > 0;

  async function handleCreate() {
    setBusy(true);
    const roomId = await createRoom();
    setBusy(false);
    if (roomId) router.push(`/room/${roomId}`);
  }

  async function handleJoin() {
    setBusy(true);
    const roomId = code.trim().toUpperCase();
    const ok = await joinRoom(roomId);
    setBusy(false);
    if (ok) router.push(`/room/${roomId}`);
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center gap-6 p-6">
      <header className="text-center">
        <h1 className="text-4xl font-extrabold tracking-tight">High Stakes UNO</h1>
        <p className="mt-1 text-emerald-200/80">UNO meets Blackjack. Don&apos;t bust.</p>
      </header>

      <section className="space-y-4 rounded-2xl bg-black/30 p-5">
        <label className="block text-sm font-medium">
          Username
          <input
            value={name}
            maxLength={MAX_NAME_LENGTH}
            onChange={(e) => { setName(e.target.value); clearError(); }}
            placeholder="CardShark"
            className="mt-1 w-full rounded-lg bg-white/10 px-3 py-2 outline-none ring-emerald-400 focus:ring-2"
          />
        </label>

        <button
          onClick={handleCreate}
          disabled={!nameOk || busy}
          className="w-full rounded-lg bg-emerald-500 py-2.5 font-semibold text-emerald-950 transition hover:bg-emerald-400 disabled:opacity-40"
        >
          Create Room
        </button>

        <div className="flex items-center gap-3 text-xs uppercase text-white/40">
          <span className="h-px flex-1 bg-white/10" /> or <span className="h-px flex-1 bg-white/10" />
        </div>

        <div className="flex gap-2">
          <input
            value={code}
            maxLength={ROOM_CODE_LENGTH}
            onChange={(e) => { setCode(e.target.value.toUpperCase()); clearError(); }}
            placeholder="ROOM CODE"
            className="w-full rounded-lg bg-white/10 px-3 py-2 font-mono tracking-widest outline-none ring-emerald-400 focus:ring-2"
          />
          <button
            onClick={handleJoin}
            disabled={!nameOk || code.trim().length !== ROOM_CODE_LENGTH || busy}
            className="rounded-lg bg-white/90 px-4 font-semibold text-emerald-950 transition hover:bg-white disabled:opacity-40"
          >
            Join
          </button>
        </div>

        {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
      </section>
    </main>
  );
}
