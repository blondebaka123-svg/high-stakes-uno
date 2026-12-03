'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { ANTE_OPTIONS, MAX_NAME_LENGTH, MIN_PLAYERS, type HouseRules } from '@hsuno/shared';
import { useRoomStore } from '@/store/roomStore';
import GameBoard from '@/components/GameBoard';

const HOUSE_RULE_LABELS: Record<keyof HouseRules, string> = {
  allInWildEnabled: 'All-In Wild cards',
  sideBetsEnabled: 'Side bets',
  stackDrawCards: 'Stack +2 / +4 draws',
  casinoCardsEnabled: 'Casino cards (Hit Me, Bribe, Insurance)',
};

export default function Room({ roomId }: { roomId: string }) {
  const router = useRouter();
  const {
    room, playerId, name, setName, error, clearError,
    joinRoom, toggleReady, updateSettings, startGame, leaveRoom,
  } = useRoomStore();
  const [copied, setCopied] = useState<'code' | 'link' | null>(null);

  // Opened via a share link (or refreshed): no live session yet, so ask for a name and join.
  if (!room || room.roomId !== roomId) {
    return (
      <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center gap-4 p-6">
        <h1 className="text-2xl font-bold">Join room <span className="font-mono">{roomId}</span></h1>
        <input
          value={name}
          maxLength={MAX_NAME_LENGTH}
          onChange={(e) => { setName(e.target.value); clearError(); }}
          placeholder="Your username"
          className="rounded-lg bg-white/10 px-3 py-2 outline-none ring-emerald-400 focus:ring-2"
        />
        <button
          onClick={() => joinRoom(roomId)}
          disabled={!name.trim()}
          className="rounded-lg bg-emerald-500 py-2.5 font-semibold text-emerald-950 hover:bg-emerald-400 disabled:opacity-40"
        >
          Join
        </button>
        {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
        <button onClick={() => router.push('/')} className="text-sm text-white/60 underline">
          Back to home
        </button>
      </main>
    );
  }

  const me = room.players.find((p) => p.id === playerId);
  const isHost = room.hostId === playerId;
  const allReady = room.players.every((p) => p.isReady);
  const canStart = isHost && allReady && room.players.length >= MIN_PLAYERS;
  const { settings, gameState } = room;
  const shareLink = typeof window !== 'undefined' ? `${window.location.origin}/room/${room.roomId}` : '';

  async function copy(text: string, kind: 'code' | 'link') {
    await navigator.clipboard.writeText(text);
    setCopied(kind);
    setTimeout(() => setCopied(null), 1500);
  }

  if (gameState.phase !== 'LOBBY') return <GameBoard />;

  return (
    <main className="mx-auto max-w-2xl space-y-6 p-6">
      {/* Code + share */}
      <section className="rounded-2xl bg-black/30 p-5 text-center">
        <p className="text-xs uppercase tracking-widest text-white/50">Room code</p>
        <p className="font-mono text-5xl font-bold tracking-[0.3em]">{room.roomId}</p>
        <div className="mt-3 flex justify-center gap-2 text-sm">
          <button onClick={() => copy(room.roomId, 'code')} className="rounded-lg bg-white/10 px-3 py-1.5 hover:bg-white/20">
            {copied === 'code' ? 'Copied!' : 'Copy code'}
          </button>
          <button onClick={() => copy(shareLink, 'link')} className="rounded-lg bg-white/10 px-3 py-1.5 hover:bg-white/20">
            {copied === 'link' ? 'Copied!' : 'Copy invite link'}
          </button>
        </div>
      </section>

      {/* Players */}
      <section className="rounded-2xl bg-black/30 p-5">
        <h2 className="mb-3 font-semibold">Players ({room.players.length}/{settings.maxPlayers})</h2>
        <ul className="divide-y divide-white/10">
          {room.players.map((p) => (
            <li key={p.id} className="flex items-center gap-3 py-2">
              <span
                title={p.isConnected === false ? 'Disconnected' : 'Connected'}
                className={`h-2.5 w-2.5 rounded-full ${p.isConnected === false ? 'bg-red-400' : 'bg-emerald-400'}`}
              />
              <span className="flex-1">
                {p.name}
                {p.isHost && <span className="ml-2 rounded bg-amber-400/20 px-1.5 text-xs text-amber-300">HOST</span>}
                {p.id === playerId && <span className="ml-2 text-xs text-white/40">(you)</span>}
              </span>
              <span className="font-mono text-sm text-amber-300">${p.chips}</span>
              <span className={`w-16 text-right text-sm ${p.isReady ? 'text-emerald-300' : 'text-white/40'}`}>
                {p.isReady ? 'Ready' : 'Not ready'}
              </span>
            </li>
          ))}
        </ul>
      </section>

      {/* Settings: host edits, everyone sees */}
      <section className="space-y-4 rounded-2xl bg-black/30 p-5">
        <div>
          <h2 className="mb-2 font-semibold">Ante</h2>
          <div className="flex gap-2">
            {ANTE_OPTIONS.map((a) => (
              <button
                key={a}
                disabled={!isHost}
                onClick={() => updateSettings({ ante: a })}
                className={`rounded-lg px-4 py-2 font-semibold transition disabled:cursor-default ${
                  settings.ante === a ? 'bg-amber-400 text-black' : 'bg-white/10 enabled:hover:bg-white/20'
                }`}
              >
                ${a}
              </button>
            ))}
          </div>
        </div>

        <div>
          <h2 className="mb-2 font-semibold">House rules</h2>
          <ul className="space-y-1.5">
            {(Object.keys(HOUSE_RULE_LABELS) as (keyof HouseRules)[]).map((key) => (
              <li key={key}>
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    disabled={!isHost}
                    checked={settings.houseRules[key]}
                    onChange={(e) => updateSettings({ houseRules: { [key]: e.target.checked } })}
                    className="h-4 w-4 accent-emerald-400"
                  />
                  {HOUSE_RULE_LABELS[key]}
                </label>
              </li>
            ))}
          </ul>
        </div>

        <div>
          <h2 className="mb-2 font-semibold">Bust rule</h2>
          <div className="flex gap-2 text-sm">
            {(['TABLE_PILE', 'HAND'] as const).map((m) => (
              <button
                key={m}
                disabled={!isHost}
                onClick={() => updateSettings({ bustMode: m })}
                className={`rounded-lg px-3 py-2 font-semibold transition disabled:cursor-default ${
                  settings.bustMode === m ? 'bg-amber-400 text-black' : 'bg-white/10 enabled:hover:bg-white/20'
                }`}
              >
                {m === 'TABLE_PILE' ? 'Table pile over 21 (7 cards)' : 'Hand over 21 (3 cards)'}
              </button>
            ))}
          </div>
        </div>
      </section>

      {error && <p role="alert" className="text-sm text-red-300">{error}</p>}

      {/* Actions */}
      <div className="flex gap-3">
        <button onClick={() => { leaveRoom(); router.push('/'); }} className="rounded-lg bg-white/10 px-4 py-2.5 hover:bg-white/20">
          Leave
        </button>
        {isHost ? (
          <button
            onClick={startGame}
            disabled={!canStart}
            className="flex-1 rounded-lg bg-emerald-500 py-2.5 font-semibold text-emerald-950 hover:bg-emerald-400 disabled:opacity-40"
          >
            {room.players.length < MIN_PLAYERS
              ? `Need ${MIN_PLAYERS}+ players`
              : allReady ? 'Start Game' : 'Waiting for players to ready up'}
          </button>
        ) : (
          <button
            onClick={toggleReady}
            className={`flex-1 rounded-lg py-2.5 font-semibold ${
              me?.isReady ? 'bg-white/10 hover:bg-white/20' : 'bg-emerald-500 text-emerald-950 hover:bg-emerald-400'
            }`}
          >
            {me?.isReady ? 'Cancel ready' : "I'm ready"}
          </button>
        )}
      </div>
    </main>
  );
}
