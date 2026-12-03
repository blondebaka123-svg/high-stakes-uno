'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  bribeCost, handValue, playableCards, safePlayableCards,
  type Card, type CardColor,
} from '@hsuno/shared';
import { useRoomStore } from '@/store/roomStore';

const COLORS: Exclude<CardColor, 'WILD'>[] = ['RED', 'YELLOW', 'GREEN', 'BLUE'];

const COLOR_STYLES: Record<CardColor, string> = {
  RED: 'bg-red-600 text-white',
  YELLOW: 'bg-yellow-400 text-black',
  GREEN: 'bg-green-600 text-white',
  BLUE: 'bg-blue-600 text-white',
  WILD: 'bg-gradient-to-br from-red-500 via-yellow-400 to-blue-500 text-black',
};

const SYMBOLS: Record<string, string> = {
  SKIP: '⊘', REVERSE: '⇄', DRAW_TWO: '+2', WILD: '★', WILD_DRAW_FOUR: '+4',
  HIT_ME: '+1 HIT', BRIBE: 'BRIBE', INSURANCE_WILD: 'INSURE', ALL_IN_WILD: 'ALL IN',
};
const symbol = (c: Card) => SYMBOLS[String(c.value)] ?? String(c.value);

function CardFace({
  card, onClick, disabled, dim,
}: { card: Card; onClick?: () => void; disabled?: boolean; dim?: boolean }) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      title={`${card.color} ${card.value} (${card.points} pts)`}
      className={`relative flex h-24 w-16 shrink-0 flex-col items-center justify-center rounded-xl border-2 border-white/80 text-center text-sm font-extrabold shadow-lg transition ${COLOR_STYLES[card.color]} ${
        dim ? 'opacity-35' : 'hover:-translate-y-2'
      } disabled:cursor-default`}
    >
      <span className="leading-tight">{symbol(card)}</span>
      <span className="absolute bottom-1 right-1.5 text-[10px] font-semibold opacity-80">{card.points}</span>
    </button>
  );
}

export default function GameBoard() {
  const router = useRouter();
  const {
    room, playerId, error, clockOffset,
    playCard, drawCard, placeBet, foldHand, returnToLobby, leaveRoom,
  } = useRoomStore();
  const [picking, setPicking] = useState<Card | null>(null);
  const [raiseBy, setRaiseBy] = useState<number>(room?.settings.ante ?? 10);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, []);

  if (!room || !playerId) return null;

  const g = room.gameState;
  const me = room.players.find((p) => p.id === playerId);
  if (!me) return null;
  const current = room.players[g.currentTurnIndex];
  const others = room.players.filter((p) => p.id !== playerId);
  const playing = g.phase === 'PLAYING';

  const alive = !me.hasFolded && !me.isBusted;
  const inChallenge = !!g.allInChallenge?.awaiting.includes(playerId);
  const myTurn = playing && alive && !g.allInChallenge && current?.id === playerId;
  const toCall = me.isAllIn ? 0 : Math.max(0, g.currentRaise - me.currentBet);
  const callAmount = Math.min(toCall, me.chips);

  const ctx = { game: g, settings: room.settings, chips: me.chips };
  const playable = new Set(playableCards(me.hand, ctx).map((c) => c.id));
  const safeCount = safePlayableCards(me.hand, ctx).length;
  const canAct = myTurn && toCall === 0;
  const canDraw = canAct && (!!g.pending || safeCount === 0);

  const secondsLeft =
    g.turnDeadline !== null ? Math.max(0, Math.ceil((g.turnDeadline - (now + clockOffset)) / 1000)) : null;

  const limit = room.settings.bustLimit;
  const pilePct = Math.min(100, (g.tablePileTotal / limit) * 100);
  const handMode = room.settings.bustMode === 'HAND';

  function onCardClick(card: Card) {
    if (!canAct || !playable.has(card.id)) return;
    if (card.color === 'WILD' || card.special_effect === 'BRIBE') setPicking(card);
    else void playCard(card.id);
  }

  const status = (p: (typeof room.players)[number]) =>
    p.isBusted ? 'BUST' : p.hasFolded ? 'FOLDED' : p.isAllIn ? 'ALL IN' : p.isConnected === false ? 'LEFT' : '';

  const winner = g.roundResult && room.players.find((p) => p.id === g.roundResult!.winnerId);
  const hostGone = room.players.find((p) => p.id === room.hostId)?.isConnected === false;

  return (
    <main className="mx-auto flex max-w-4xl flex-col gap-4 p-4">
      {/* Top bar */}
      <header className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-black/30 px-5 py-3">
        <div>
          <p className="text-xs uppercase tracking-widest text-white/50">Pot</p>
          <p className="font-mono text-3xl font-bold text-amber-300">${g.pot}</p>
        </div>
        <div className="text-center text-sm">
          <p className="text-white/60">High bet <span className="font-mono text-white">${g.currentRaise}</span></p>
          <p className="text-white/60">{g.direction === 1 ? '↻ clockwise' : '↺ counter-clockwise'}</p>
        </div>
        <div className="text-right">
          {playing && (
            <>
              <p className="text-xs uppercase tracking-widest text-white/50">
                {g.allInChallenge ? 'All-In: respond' : myTurn ? 'Your turn' : `${current?.name}'s turn`}
              </p>
              <p className={`font-mono text-3xl font-bold ${secondsLeft !== null && secondsLeft <= 5 ? 'text-red-400' : ''}`}>
                {secondsLeft ?? '-'}s
              </p>
            </>
          )}
        </div>
      </header>

      {/* Opponents */}
      <section className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {others.map((p) => {
          const out = p.isBusted || p.hasFolded;
          const isCurrent = playing && !g.allInChallenge && current?.id === p.id;
          return (
            <div
              key={p.id}
              className={`rounded-xl p-3 text-sm ${isCurrent ? 'bg-amber-400/20 ring-2 ring-amber-300' : 'bg-black/30'} ${out ? 'opacity-50' : ''}`}
            >
              <p className="truncate font-semibold">{p.name}</p>
              <p className="font-mono text-amber-300">${p.chips}</p>
              <p className="text-white/60">bet ${p.currentBet} · {p.handCount ?? 0} cards</p>
              {status(p) && <p className="mt-1 text-xs font-bold text-red-300">{status(p)}</p>}
              {g.allInChallenge?.awaiting.includes(p.id) && <p className="text-xs text-amber-300">deciding…</p>}
            </div>
          );
        })}
      </section>

      {/* Table */}
      <section className="flex flex-col items-center gap-4 rounded-2xl bg-emerald-900/60 p-5">
        <div className="flex items-center gap-8">
          <div className="text-center text-xs text-white/60">
            <div className="flex h-24 w-16 items-center justify-center rounded-xl border-2 border-white/30 bg-emerald-950 text-lg font-bold text-white/70">
              {g.drawPileCount}
            </div>
            draw pile
          </div>
          <div className="text-center text-xs text-white/60">
            {g.topCard && <CardFace card={g.topCard} disabled />}
            <p className="mt-1">
              top card{g.activeColor && g.topCard?.color === 'WILD' ? ` · ${g.activeColor}` : ''}
            </p>
          </div>
          {g.activeColor && g.activeColor !== 'WILD' && (
            <div className={`h-10 w-10 rounded-full border-2 border-white ${COLOR_STYLES[g.activeColor]}`} title="Active color" />
          )}
        </div>

        <div className="w-full max-w-sm">
          <div className="mb-1 flex justify-between text-xs text-white/70">
            <span>{handMode ? `Pile (exactly ${limit} = Blackjack bonus)` : `Table pile (over ${limit} busts)`}</span>
            <span className="font-mono">{g.tablePileTotal}/{limit}</span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-black/40">
            <div
              className={`h-full transition-all ${pilePct >= 85 ? 'bg-red-400' : 'bg-emerald-400'}`}
              style={{ width: `${pilePct}%` }}
            />
          </div>
          {handMode && alive && (
            <p className="mt-1 text-right text-xs text-white/70">
              Your hand: <span className="font-mono">{handValue(me.hand)}/{limit}</span>
            </p>
          )}
        </div>

        {g.pending && playing && (
          <p className="rounded-lg bg-red-500/30 px-4 py-2 text-center text-sm font-semibold">
            {g.pending.kind === 'HIT_ME'
              ? `Hit Me! ${current?.name} must draw ${g.pending.amount} or stack another +1.`
              : `+${g.pending.amount} incoming for ${current?.name}. An Insurance Wild blocks it.`}
          </p>
        )}
        {g.allInChallenge && (
          <p className="rounded-lg bg-amber-500/30 px-4 py-2 text-center text-sm font-semibold">
            ALL IN! Match ${g.allInChallenge.highBet} or fold. Waiting on{' '}
            {g.allInChallenge.awaiting.map((id) => room.players.find((p) => p.id === id)?.name).join(', ')}.
          </p>
        )}
      </section>

      {/* Round over */}
      {g.phase === 'ROUND_END' && g.roundResult && (
        <section className="space-y-3 rounded-2xl bg-amber-400/20 p-5 text-center">
          <h2 className="text-2xl font-bold">
            {winner?.id === playerId ? 'You win' : `${winner?.name} wins`} ${g.roundResult.payout}!
          </h2>
          <p className="text-sm text-white/70">
            {g.roundResult.reason === 'HAND_CLEARED' ? 'Cleared their hand.' : 'Last player standing.'}
          </p>
          {(room.hostId === playerId || hostGone) ? (
            <button onClick={returnToLobby} className="rounded-lg bg-emerald-500 px-5 py-2.5 font-semibold text-emerald-950 hover:bg-emerald-400">
              Back to lobby
            </button>
          ) : (
            <p className="text-sm text-white/60">Waiting for the host…</p>
          )}
        </section>
      )}

      {/* Action controls */}
      {playing && alive && (myTurn || inChallenge) && (
        <section className="flex flex-wrap items-center gap-2 rounded-2xl bg-black/30 p-4">
          {toCall > 0 && (
            <button onClick={() => placeBet(callAmount)} className="rounded-lg bg-amber-400 px-4 py-2 font-semibold text-black hover:bg-amber-300">
              Call ${callAmount}{callAmount < toCall ? ' (all in)' : ''}
            </button>
          )}
          {!inChallenge && me.chips > toCall && (
            <div className="flex items-center gap-1">
              <input
                type="number"
                min={room.settings.ante}
                step={room.settings.ante}
                value={raiseBy}
                onChange={(e) => setRaiseBy(Number(e.target.value))}
                className="w-20 rounded-lg bg-white/10 px-2 py-2 font-mono outline-none ring-emerald-400 focus:ring-2"
                aria-label="Raise by"
              />
              <button
                onClick={() => placeBet(toCall + raiseBy)}
                disabled={raiseBy < 1 || toCall + raiseBy > me.chips}
                className="rounded-lg bg-white/10 px-4 py-2 font-semibold hover:bg-white/20 disabled:opacity-40"
              >
                Raise to ${me.currentBet + toCall + raiseBy}
              </button>
            </div>
          )}
          {!inChallenge && (
            <button
              onClick={drawCard}
              disabled={!canDraw}
              className="rounded-lg bg-blue-500 px-4 py-2 font-semibold hover:bg-blue-400 disabled:opacity-40"
            >
              {g.pending ? `Take ${g.pending.amount}` : 'Draw'}
            </button>
          )}
          <button onClick={foldHand} className="ml-auto rounded-lg bg-red-600 px-4 py-2 font-semibold hover:bg-red-500">
            Fold
          </button>
          {myTurn && toCall > 0 && <p className="w-full text-sm text-amber-200">Match ${toCall} or fold before you can play.</p>}
          {canAct && !g.pending && safeCount === 0 && (
            <p className="w-full text-sm text-white/60">No safe play, so you can draw.</p>
          )}
        </section>
      )}

      {/* Wild color / bribe target picker */}
      {picking && (
        <section className="space-y-2 rounded-2xl bg-black/50 p-4">
          {picking.special_effect === 'BRIBE' ? (
            <>
              <p className="text-sm font-semibold">Bribe whom? Costs ${bribeCost(g.pot)}.</p>
              <div className="flex flex-wrap gap-2">
                {others.filter((p) => !p.isBusted && !p.hasFolded).map((p) => (
                  <button
                    key={p.id}
                    onClick={() => { void playCard(picking.id, { targetId: p.id }); setPicking(null); }}
                    className="rounded-lg bg-white/10 px-4 py-2 hover:bg-white/20"
                  >
                    {p.name}
                  </button>
                ))}
              </div>
            </>
          ) : (
            <>
              <p className="text-sm font-semibold">Choose a color</p>
              <div className="flex gap-2">
                {COLORS.map((c) => (
                  <button
                    key={c}
                    onClick={() => { void playCard(picking.id, { chosenColor: c }); setPicking(null); }}
                    className={`h-12 w-12 rounded-full border-2 border-white ${COLOR_STYLES[c]}`}
                    aria-label={c}
                  />
                ))}
              </div>
            </>
          )}
          <button onClick={() => setPicking(null)} className="text-sm text-white/60 underline">Cancel</button>
        </section>
      )}

      {error && <p role="alert" className="text-sm text-red-300">{error}</p>}

      {/* My hand */}
      <section className="rounded-2xl bg-black/30 p-4">
        <div className="mb-2 flex items-center justify-between text-sm">
          <span className="font-semibold">
            {me.name} · <span className="font-mono text-amber-300">${me.chips}</span> · bet ${me.currentBet}
          </span>
          {status(me) && <span className="font-bold text-red-300">{status(me)}</span>}
        </div>
        <div className="flex gap-2 overflow-x-auto pb-2 pt-2">
          {me.hand.length === 0 && <p className="text-sm text-white/50">No cards.</p>}
          {me.hand.map((c) => (
            <CardFace
              key={c.id}
              card={c}
              onClick={() => onCardClick(c)}
              disabled={!canAct || !playable.has(c.id)}
              dim={!playable.has(c.id) || !canAct}
            />
          ))}
        </div>
      </section>

      {/* Log */}
      <section className="rounded-2xl bg-black/20 p-3 text-xs text-white/70">
        {g.log.slice(-6).map((line, i) => <p key={`${i}-${line}`}>{line}</p>)}
      </section>

      <button
        onClick={() => { leaveRoom(); router.push('/'); }}
        className="self-start text-xs text-white/50 underline"
      >
        Leave game (forfeits your bet)
      </button>
    </main>
  );
}
