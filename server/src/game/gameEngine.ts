/**
 * High Stakes UNO rules engine.
 *
 * Every exported action is PURE: it validates against the room it is given, deep-clones it,
 * applies the change to the clone and returns it (or an error). Nothing here touches sockets,
 * timers or the clock: callers pass `now`.
 */
import { randomInt } from 'crypto';
import {
  BRIBE_DRAW_COUNT, CARDS_PER_HAND, HAND_MODE_CARDS, MAX_LOG_ENTRIES, TURN_TIME_MS,
  blackjackBonus, bribeCost, createInitialGameState, handValue, insuranceRefund,
  isCardPlayable, safePlayableCards,
  type Card, type CardColor, type Player,
} from '@hsuno/shared';
import type { ServerRoom } from '../rooms/roomStore';
import { createDeck, deal, drawStarterCard, shuffle } from './deck';

export { blackjackBonus, bribeCost, insuranceRefund } from '@hsuno/shared';

export type EngineResult = { ok: true; room: ServerRoom } | { ok: false; error: string };
const fail = (error: string): EngineResult => ({ ok: false, error });
const ok = (room: ServerRoom): EngineResult => ({ ok: true, room });

const COLORS: CardColor[] = ['RED', 'YELLOW', 'GREEN', 'BLUE'];
const money = (n: number) => `$${n}`;

// ---------------------------------------------------------------- helpers
const isActive = (p: Player) => !p.hasFolded && !p.isBusted;
const activePlayers = (room: ServerRoom) => room.players.filter(isActive);
const currentPlayer = (room: ServerRoom) => room.players[room.gameState.currentTurnIndex];

/** Chips this player still has to put in to match the high bet (0 if all-in). */
export const toCall = (room: ServerRoom, p: Player) =>
  p.isAllIn ? 0 : Math.max(0, room.gameState.currentRaise - p.currentBet);

function log(room: ServerRoom, msg: string) {
  const l = room.gameState.log;
  l.push(msg);
  if (l.length > MAX_LOG_ENTRIES) l.splice(0, l.length - MAX_LOG_ENTRIES);
}

const describe = (c: Card) => (c.color === 'WILD' ? String(c.value) : `${c.color} ${c.value}`).replace(/_/g, ' ');

function settleAllIn(p: Player) {
  if (p.chips === 0) p.isAllIn = true;
}

function nextActiveIndex(room: ServerRoom, from: number, steps: number): number {
  const n = room.players.length;
  const dir = room.gameState.direction;
  let idx = from;
  for (let s = 0; s < steps; s++) {
    for (let i = 0; i < n; i++) {
      idx = (idx + dir + n) % n;
      if (isActive(room.players[idx])) break;
    }
  }
  return idx;
}

function advanceTurn(room: ServerRoom, steps: number, now: number) {
  const g = room.gameState;
  g.currentTurnIndex = nextActiveIndex(room, g.currentTurnIndex, steps);
  g.turnDeadline = now + TURN_TIME_MS;
}

/** Draw from the pile, reshuffling the discards (minus the top card) if it runs dry. */
function drawCards(room: ServerRoom, player: Player, n: number): number {
  let drawn = 0;
  while (drawn < n) {
    if (room.drawPile.length === 0) {
      if (room.discardPile.length <= 1) break;
      const top = room.discardPile.pop()!;
      room.drawPile = shuffle(room.discardPile);
      room.discardPile = [top];
    }
    player.hand.push(room.drawPile.shift()!);
    drawn++;
  }
  room.gameState.drawPileCount = room.drawPile.length;
  return drawn;
}

/** Take a player out of the round; their bet stays in the pot, their cards go to the discards. */
function eliminate(room: ServerRoom, p: Player, kind: 'bust' | 'fold') {
  room.discardPile.unshift(...p.hand); // unshift: the top card must stay last
  p.hand = [];
  if (kind === 'bust') p.isBusted = true;
  else p.hasFolded = true;
}

function endRound(room: ServerRoom, winnerId: string, reason: 'HAND_CLEARED' | 'LAST_STANDING') {
  const g = room.gameState;
  const winner = room.players.find((p) => p.id === winnerId)!;
  const payout = g.pot;
  winner.chips += payout;
  g.pot = 0;
  g.phase = 'ROUND_END';
  g.pending = null;
  g.allInChallenge = null;
  g.turnDeadline = null;
  g.roundResult = { winnerId, reason, payout };
  log(room, `${winner.name} wins the pot: ${money(payout)}!`);
}

/** If only one player is left standing they take the pot. Returns true when the round is over. */
function checkLastStanding(room: ServerRoom): boolean {
  if (room.gameState.phase === 'PLAYING') {
    const alive = activePlayers(room);
    if (alive.length === 1) endRound(room, alive[0].id, 'LAST_STANDING');
  }
  return room.gameState.phase === 'ROUND_END';
}

function clearChallenge(room: ServerRoom, now: number) {
  room.gameState.allInChallenge = null;
  room.gameState.turnDeadline = now + TURN_TIME_MS;
  log(room, 'The All-In is settled. Play continues.');
}

function bustIfHandOver(room: ServerRoom, p: Player) {
  if (room.settings.bustMode === 'HAND' && isActive(p) && handValue(p.hand) > room.settings.bustLimit) {
    log(room, `${p.name}'s hand went over ${room.settings.bustLimit}. Bust!`);
    eliminate(room, p, 'bust');
  }
}

/** Exactly 21 on the pile pays a bonus; over 21 busts the player (TABLE_PILE) or just resets (HAND). */
function resolvePile(room: ServerRoom, player: Player) {
  const g = room.gameState;
  const limit = room.settings.bustLimit;
  if (g.tablePileTotal === limit) {
    const bonus = Math.min(blackjackBonus(g.pot), g.pot);
    g.pot -= bonus;
    player.chips += bonus;
    g.tablePileTotal = 0;
    log(room, `BLACKJACK! ${player.name} hit ${limit} on the pile for a ${money(bonus)} bonus.`);
  } else if (g.tablePileTotal > limit) {
    g.tablePileTotal = 0;
    if (room.settings.bustMode === 'TABLE_PILE') {
      log(room, `${player.name} pushed the pile over ${limit} and busts!`);
      eliminate(room, player, 'bust');
    } else {
      log(room, `The pile went over ${limit} and reset.`);
    }
  }
}

function startAllIn(room: ServerRoom, initiator: Player) {
  const g = room.gameState;
  const push = initiator.chips;
  if (push > 0) {
    initiator.chips = 0;
    initiator.currentBet += push;
    g.pot += push;
    initiator.isAllIn = true;
  }
  g.currentRaise = Math.max(g.currentRaise, initiator.currentBet);
  const awaiting = activePlayers(room)
    .filter((p) => p.id !== initiator.id && !p.isAllIn && p.currentBet < g.currentRaise)
    .map((p) => p.id);
  log(room, `${initiator.name} goes ALL IN (${money(initiator.currentBet)})!`);
  if (awaiting.length > 0) {
    g.allInChallenge = { highBet: g.currentRaise, initiatorId: initiator.id, awaiting };
    log(room, `Match ${money(g.currentRaise)} or fold.`);
  }
}

function doFold(room: ServerRoom, player: Player, now: number) {
  const g = room.gameState;
  const wasCurrent = currentPlayer(room).id === player.id;
  log(room, `${player.name} folds and forfeits ${money(player.currentBet)}.`);
  eliminate(room, player, 'fold');
  if (wasCurrent) g.pending = null;
  if (g.allInChallenge) {
    g.allInChallenge.awaiting = g.allInChallenge.awaiting.filter((id) => id !== player.id);
    if (g.allInChallenge.awaiting.length === 0) clearChallenge(room, now);
  }
  if (checkLastStanding(room)) return;
  if (wasCurrent) advanceTurn(room, 1, now);
}

function doDraw(room: ServerRoom, player: Player, now: number) {
  const g = room.gameState;
  const n = g.pending ? g.pending.amount : 1;
  const got = drawCards(room, player, n);
  log(room, g.pending
    ? `${player.name} takes the ${g.pending.kind === 'HIT_ME' ? 'hit' : 'attack'} and draws ${got}.`
    : `${player.name} draws a card.`);
  g.pending = null;
  bustIfHandOver(room, player);
  if (checkLastStanding(room)) return;
  advanceTurn(room, 1, now);
}

// ---------------------------------------------------------------- start / reset
export function startRound(room: ServerRoom, now = Date.now()): EngineResult {
  if (room.gameState.phase !== 'LOBBY') return fail('Game already started.');
  const { ante, bustMode, houseRules } = room.settings;
  const broke = room.players.filter((p) => p.chips < ante);
  if (broke.length) {
    return fail(`${broke.map((p) => p.name).join(', ')} can't cover the ${money(ante)} ante.`);
  }

  const next = structuredClone(room);
  const deck = createDeck(houseRules);
  const handSize = bustMode === 'HAND' ? HAND_MODE_CARDS : CARDS_PER_HAND;

  let pot = 0;
  for (const p of next.players) {
    p.chips -= ante;
    p.currentBet = ante;
    pot += ante;
    p.hand = deal(deck, handSize);
    p.hasFolded = false;
    p.isBusted = false;
    p.isAllIn = p.chips === 0;
  }
  const starter = drawStarterCard(deck);
  next.drawPile = deck;
  next.discardPile = [starter];
  next.gameState = {
    ...createInitialGameState(),
    phase: 'PLAYING',
    pot,
    topCard: starter,
    activeColor: starter.color,
    tablePileTotal: starter.points,
    drawPileCount: deck.length,
    currentRaise: ante,
    currentTurnIndex: randomInt(next.players.length),
    turnDeadline: now + TURN_TIME_MS,
  };
  log(next, `Round starts. Ante ${money(ante)}, pot ${money(pot)}.`);
  return ok(next);
}

/** After ROUND_END: drop disconnected players, clear hands and bets, back to the lobby. */
export function resetToLobby(room: ServerRoom): ServerRoom {
  const next = structuredClone(room);
  next.players = next.players.filter((p) => p.isConnected !== false);
  if (next.players.length > 0 && !next.players.some((p) => p.id === next.hostId)) {
    next.hostId = next.players[0].id;
    next.players[0].isHost = true;
  }
  for (const p of next.players) {
    p.hand = [];
    p.currentBet = 0;
    p.isReady = p.isHost;
    p.hasFolded = false;
    p.isBusted = false;
    p.isAllIn = false;
  }
  next.drawPile = [];
  next.discardPile = [];
  next.gameState = createInitialGameState();
  return next;
}

// ---------------------------------------------------------------- turn actions
function turnGuard(room: ServerRoom, playerId: string): { error: string } | { player: Player } {
  const g = room.gameState;
  if (g.phase !== 'PLAYING') return { error: 'No round in progress.' };
  const player = room.players.find((p) => p.id === playerId);
  if (!player || !isActive(player)) return { error: 'You are not in this round.' };
  if (g.allInChallenge) return { error: 'Resolve the All-In first: match the high bet or fold.' };
  if (currentPlayer(room).id !== playerId) return { error: 'Not your turn.' };
  return { player };
}

export interface PlayPayload { cardId: string; chosenColor?: CardColor; targetId?: string }

export function playCard(room: ServerRoom, playerId: string, payload: PlayPayload, now = Date.now()): EngineResult {
  const guard = turnGuard(room, playerId);
  if ('error' in guard) return fail(guard.error);
  const { player } = guard;
  const g = room.gameState;

  const owed = toCall(room, player);
  if (owed > 0) return fail(`Match the ${money(owed)} bet or fold first.`);

  const card = player.hand.find((c) => c.id === payload.cardId);
  if (!card) return fail('That card is not in your hand.');
  if (!isCardPlayable(card, g, room.settings.houseRules)) {
    return fail(g.pending ? 'Answer the attack, stack it, or draw.' : "That card doesn't match the top card.");
  }
  if (card.color === 'WILD' && !(payload.chosenColor && COLORS.includes(payload.chosenColor))) {
    return fail('Choose a color for the wild.');
  }
  let cost = 0;
  if (card.special_effect === 'BRIBE') {
    const target = room.players.find((p) => p.id === payload.targetId);
    if (!target || target.id === playerId || !isActive(target)) return fail('Pick an opponent still in the round.');
    cost = bribeCost(g.pot);
    if (player.chips < cost) return fail(`A bribe costs ${money(cost)}.`);
  }

  // ---- apply on a clone
  const next = structuredClone(room);
  const ng = next.gameState;
  const me = next.players.find((p) => p.id === playerId)!;
  me.hand = me.hand.filter((c) => c.id !== card.id);
  next.discardPile.push(card);
  ng.topCard = card;
  ng.activeColor = card.color === 'WILD' ? payload.chosenColor! : card.color;
  ng.tablePileTotal += card.points;
  log(next, `${me.name} plays ${describe(card)}${card.color === 'WILD' ? ` (${payload.chosenColor})` : ''}.`);

  let extraSteps = 0;
  switch (card.special_effect) {
    case 'SKIP':
      extraSteps = 1;
      break;
    case 'REVERSE':
      ng.direction = ng.direction === 1 ? -1 : 1;
      if (activePlayers(next).length === 2) extraSteps = 1; // with two players Reverse acts as Skip
      break;
    case 'DRAW_TWO':
    case 'DRAW_FOUR': {
      const add = card.special_effect === 'DRAW_TWO' ? 2 : 4;
      ng.pending = { kind: 'DRAW_ATTACK', amount: (ng.pending?.kind === 'DRAW_ATTACK' ? ng.pending.amount : 0) + add };
      break;
    }
    case 'HIT_ME':
      ng.pending = { kind: 'HIT_ME', amount: (ng.pending?.kind === 'HIT_ME' ? ng.pending.amount : 0) + 1 };
      break;
    case 'INSURANCE':
      if (ng.pending?.kind === 'DRAW_ATTACK') {
        const refund = Math.min(insuranceRefund(next.settings.ante), ng.pot);
        ng.pot -= refund;
        me.chips += refund;
        log(next, `${me.name} blocks the +${ng.pending.amount} with Insurance and gets ${money(refund)} back.`);
        ng.pending = null;
      }
      break;
    case 'BRIBE': {
      const target = next.players.find((p) => p.id === payload.targetId)!;
      me.chips -= cost;
      ng.pot += cost;
      settleAllIn(me);
      drawCards(next, target, BRIBE_DRAW_COUNT);
      log(next, `${me.name} pays ${money(cost)} to bribe ${target.name} into drawing ${BRIBE_DRAW_COUNT}.`);
      bustIfHandOver(next, target);
      break;
    }
    case 'ALL_IN':
      startAllIn(next, me);
      break;
    default:
      break;
  }

  // ---- pile bonus / bust, then win checks. A bust beats clearing your hand.
  resolvePile(next, me);
  if (checkLastStanding(next)) return ok(next);
  if (isActive(me) && me.hand.length === 0) {
    endRound(next, me.id, 'HAND_CLEARED');
    return ok(next);
  }
  advanceTurn(next, 1 + extraSteps, now);
  return ok(next);
}

export function drawCard(room: ServerRoom, playerId: string, now = Date.now()): EngineResult {
  const guard = turnGuard(room, playerId);
  if ('error' in guard) return fail(guard.error);
  const { player } = guard;
  const g = room.gameState;

  const owed = toCall(room, player);
  if (owed > 0) return fail(`Match the ${money(owed)} bet or fold first.`);
  if (!g.pending && safePlayableCards(player.hand, { game: g, settings: room.settings, chips: player.chips }).length > 0) {
    return fail('You have a playable card. Play it.');
  }

  const next = structuredClone(room);
  doDraw(next, next.players.find((p) => p.id === playerId)!, now);
  return ok(next);
}

/** Call or raise. `amount` is chips added to your bet. Allowed on your turn or during an All-In. */
export function placeBet(room: ServerRoom, playerId: string, amount: number, now = Date.now()): EngineResult {
  const g = room.gameState;
  if (g.phase !== 'PLAYING') return fail('No round in progress.');
  const player = room.players.find((p) => p.id === playerId);
  if (!player || !isActive(player)) return fail('You are not in this round.');

  const challenge = g.allInChallenge;
  if (challenge) {
    if (!challenge.awaiting.includes(playerId)) return fail('Waiting for the All-In to resolve.');
  } else if (currentPlayer(room).id !== playerId) {
    return fail('Not your turn.');
  }

  if (!Number.isInteger(amount) || amount < 1) return fail('Enter a valid amount.');
  if (amount > player.chips) return fail('Not enough chips.');

  const newBet = player.currentBet + amount;
  const allIn = amount === player.chips;
  const high = g.currentRaise;
  if (newBet < high && !allIn) return fail(`You need ${money(high - player.currentBet)} to call.`);
  if (newBet > high) {
    if (challenge) return fail('Just match the high bet or fold.');
    if (!allIn && newBet - high < room.settings.ante) return fail(`Minimum raise is ${money(room.settings.ante)}.`);
  }

  const next = structuredClone(room);
  const ng = next.gameState;
  const me = next.players.find((p) => p.id === playerId)!;
  me.chips -= amount;
  me.currentBet = newBet;
  ng.pot += amount;
  settleAllIn(me);
  if (newBet > high) {
    ng.currentRaise = newBet;
    log(next, `${me.name} raises to ${money(newBet)}${me.isAllIn ? ' (all in)' : ''}.`);
  } else {
    log(next, `${me.name} calls ${money(amount)}${me.isAllIn && newBet < high ? ' (all in, short)' : ''}.`);
  }
  if (ng.allInChallenge) {
    ng.allInChallenge.awaiting = ng.allInChallenge.awaiting.filter((id) => id !== playerId);
    if (ng.allInChallenge.awaiting.length === 0) clearChallenge(next, now);
  }
  return ok(next);
}

export function foldHand(room: ServerRoom, playerId: string, now = Date.now()): EngineResult {
  const g = room.gameState;
  if (g.phase !== 'PLAYING') return fail('No round in progress.');
  const player = room.players.find((p) => p.id === playerId);
  if (!player || !isActive(player)) return fail('You are not in this round.');
  if (g.allInChallenge) {
    if (!g.allInChallenge.awaiting.includes(playerId)) return fail('Waiting for the All-In to resolve.');
  } else if (currentPlayer(room).id !== playerId) {
    return fail('Not your turn.');
  }
  const next = structuredClone(room);
  doFold(next, next.players.find((p) => p.id === playerId)!, now);
  return ok(next);
}

// ---------------------------------------------------------------- timers & disconnects
/** Call when `turnDeadline` passes. Owing a call -> fold. Otherwise a forced draw. All-In: stragglers fold. */
export function handleTimeout(room: ServerRoom, now = Date.now()): EngineResult {
  const g = room.gameState;
  if (g.phase !== 'PLAYING' || g.turnDeadline === null || now < g.turnDeadline) {
    return fail('Nothing to time out.');
  }
  const next = structuredClone(room);
  const ng = next.gameState;

  if (ng.allInChallenge) {
    for (const id of [...ng.allInChallenge.awaiting]) {
      if (ng.phase !== 'PLAYING') break;
      const p = next.players.find((x) => x.id === id);
      if (p && isActive(p)) doFold(next, p, now);
    }
    return ok(next);
  }

  const p = currentPlayer(next);
  log(next, `${p.name} ran out of time.`);
  if (toCall(next, p) > 0) doFold(next, p, now);
  else doDraw(next, p, now); // forced draw, even if a play was available
  return ok(next);
}

/** A player left mid-game: they forfeit but keep their seat so turn indices stay valid. */
export function forfeitPlayer(room: ServerRoom, playerId: string, now = Date.now()): EngineResult {
  const next = structuredClone(room);
  const p = next.players.find((x) => x.id === playerId);
  if (!p) return fail('Player not found.');
  p.isConnected = false;
  if (next.gameState.phase === 'PLAYING' && isActive(p)) doFold(next, p, now);
  return ok(next);
}
