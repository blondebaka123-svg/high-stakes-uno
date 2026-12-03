import { describe, expect, it } from 'vitest';
import {
  createInitialGameState,
  type Card, type CardColor, type CardValue, type HouseRules, type SpecialEffect,
} from '@hsuno/shared';
import { defaultSettings, makePlayer, type ServerRoom } from '../src/rooms/roomStore';
import { createDeck } from '../src/game/deck';
import * as E from '../src/game/gameEngine';

let n = 0;
const card = (
  color: CardColor, value: CardValue, effect: SpecialEffect = 'NONE',
  points = typeof value === 'number' ? value : 10
): Card => ({ id: `t${n++}`, color, value, special_effect: effect, points });

const hitMe = (color: CardColor = 'RED') => card(color, 'HIT_ME', 'HIT_ME', 1);
const insurance = () => card('WILD', 'INSURANCE_WILD', 'INSURANCE');
const bribe = (color: CardColor = 'RED') => card(color, 'BRIBE', 'BRIBE');
const allIn = () => card('WILD', 'ALL_IN_WILD', 'ALL_IN');
const filler = () => card('BLUE', 9); // never matches a RED 5 top card

interface Opts {
  top?: Card; pile?: number; ante?: number; mode?: 'HAND' | 'TABLE_PILE';
  rules?: Partial<HouseRules>; turn?: number;
}
/** A PLAYING room with players A, B, C... holding the given hands. Chips + pot = 1000 each. */
function playing(hands: Card[][], o: Opts = {}): ServerRoom {
  const ante = o.ante ?? 10;
  const players = hands.map((hand, i) => {
    const p = makePlayer('ABCDEF'[i], `P${'ABCDEF'[i]}`, i === 0);
    p.hand = hand; p.currentBet = ante; p.chips = 1000 - ante;
    return p;
  });
  const top = o.top ?? card('RED', 5);
  const base = defaultSettings();
  return {
    roomId: 'TEST12', hostId: 'A', players,
    settings: { ...base, ante, bustMode: o.mode ?? 'TABLE_PILE', houseRules: { ...base.houseRules, ...o.rules } },
    gameState: {
      ...createInitialGameState(), phase: 'PLAYING', pot: ante * players.length, currentRaise: ante,
      topCard: top, activeColor: top.color, tablePileTotal: o.pile ?? 0,
      currentTurnIndex: o.turn ?? 0, turnDeadline: 1_000_000,
    },
    drawPile: Array.from({ length: 30 }, () => card('GREEN', 1)),
    discardPile: [top],
  };
}
const total = (r: ServerRoom) => r.players.reduce((s, p) => s + p.chips, 0) + r.gameState.pot;
const good = (res: E.EngineResult) => { if (!res.ok) throw new Error(res.error); return res.room; };
const bad = (res: E.EngineResult) => { if (res.ok) throw new Error('expected an error'); return res.error; };
const play = (r: ServerRoom, id: string, c: Card, extra: object = {}) =>
  E.playCard(r, id, { cardId: c.id, ...extra });

describe('start of round', () => {
  it('antes into the pot, deals, and keeps every chip and card accounted for', () => {
    const lobby = playing([[], [], []]);
    lobby.gameState = createInitialGameState();
    lobby.players.forEach((p) => { p.chips = 1000; p.currentBet = 0; });
    const room = good(E.startRound(lobby, 0));
    expect(room.gameState.phase).toBe('PLAYING');
    expect(room.gameState.pot).toBe(30);
    expect(room.gameState.currentRaise).toBe(10);
    expect(room.players.every((p) => p.hand.length === 7 && p.chips === 990)).toBe(true);
    expect(total(room)).toBe(3000);
    const cards = room.players.reduce((s, p) => s + p.hand.length, 0) + room.drawPile.length + room.discardPile.length;
    expect(cards).toBe(createDeck(room.settings.houseRules).length);
    expect(room.gameState.turnDeadline).toBe(20_000);
  });
  it('deals a smaller hand in HAND bust mode', () => {
    const lobby = playing([[], []], { mode: 'HAND' });
    lobby.gameState = createInitialGameState();
    lobby.players.forEach((p) => { p.chips = 1000; });
    expect(good(E.startRound(lobby)).players[0].hand).toHaveLength(3);
  });
});

describe('play validation', () => {
  it('rejects wrong turn, non-matching cards, and wilds without a color', () => {
    const wild = card('WILD', 'WILD', 'CHOOSE_COLOR');
    const r = playing([[card('BLUE', 3), wild, filler()], [card('RED', 1)], [filler()]]);
    expect(bad(play(r, 'B', r.players[1].hand[0]))).toMatch(/Not your turn/);
    expect(bad(play(r, 'A', r.players[0].hand[0]))).toMatch(/match/);
    expect(bad(play(r, 'A', wild))).toMatch(/Choose a color/);
    const after = good(play(r, 'A', wild, { chosenColor: 'BLUE' }));
    expect(after.gameState.activeColor).toBe('BLUE');
    expect(after.gameState.currentTurnIndex).toBe(1);
  });
  it('matches by number across colors', () => {
    const r = playing([[card('BLUE', 5), filler()], [filler()]]);
    expect(good(play(r, 'A', r.players[0].hand[0])).gameState.topCard?.color).toBe('BLUE');
  });
});

describe('turn rotation', () => {
  it('skip jumps a player; reverse flips direction', () => {
    const skip = card('RED', 'SKIP', 'SKIP');
    const rev = card('RED', 'REVERSE', 'REVERSE');
    const r = playing([[skip, rev, filler()], [filler()], [filler()]]);
    expect(good(play(r, 'A', skip)).gameState.currentTurnIndex).toBe(2);
    const reversed = good(play(r, 'A', rev));
    expect(reversed.gameState.direction).toBe(-1);
    expect(reversed.gameState.currentTurnIndex).toBe(2);
  });
  it('reverse acts as skip with two players', () => {
    const rev = card('RED', 'REVERSE', 'REVERSE');
    const r = playing([[rev, filler()], [filler()]]);
    expect(good(play(r, 'A', rev)).gameState.currentTurnIndex).toBe(0);
  });
  it('folded and busted players are skipped', () => {
    const skip = card('RED', 'SKIP', 'SKIP');
    const r = playing([[skip, filler()], [filler()], [filler()], [filler()]]);
    r.players[1].hasFolded = true;
    expect(good(play(r, 'A', skip)).gameState.currentTurnIndex).toBe(3);
  });
});

describe('+1 Hit Me', () => {
  it('stacks, then the victim takes the whole hit', () => {
    const a = hitMe(), b = hitMe('RED');
    const r0 = playing([[a, filler()], [b, card('RED', 5)], [filler()]]);
    const r1 = good(play(r0, 'A', a));
    expect(r1.gameState.pending).toEqual({ kind: 'HIT_ME', amount: 1 });
    expect(bad(play(r1, 'B', r1.players[1].hand[1]))).toMatch(/attack/);
    const r2 = good(play(r1, 'B', b));
    expect(r2.gameState.pending).toEqual({ kind: 'HIT_ME', amount: 2 });
    expect(r2.gameState.currentTurnIndex).toBe(2);
    const r3 = good(E.drawCard(r2, 'C'));
    expect(r3.players[2].hand).toHaveLength(3);
    expect(r3.gameState.pending).toBeNull();
    expect(r3.gameState.currentTurnIndex).toBe(0);
  });
});

describe('Insurance Wild', () => {
  it('blocks +4, refunds half the ante from the pot, and passes the turn', () => {
    const ins = insurance();
    const r = playing([[filler()], [ins, filler()], [filler()]], { turn: 1 });
    r.gameState.pending = { kind: 'DRAW_ATTACK', amount: 4 };
    const after = good(play(r, 'B', ins, { chosenColor: 'BLUE' }));
    expect(after.gameState.pending).toBeNull();
    expect(after.players[1].chips).toBe(995);
    expect(after.gameState.pot).toBe(25);
    expect(total(after)).toBe(total(r));
    expect(after.players[1].hand).toHaveLength(1);
    expect(after.gameState.currentTurnIndex).toBe(2);
  });
  it('a plain +4 cannot be stacked unless the house rule is on', () => {
    const d4 = card('WILD', 'WILD_DRAW_FOUR', 'DRAW_FOUR');
    const r = playing([[filler()], [d4, filler()], [filler()]], { turn: 1 });
    r.gameState.pending = { kind: 'DRAW_ATTACK', amount: 2 };
    expect(bad(play(r, 'B', d4, { chosenColor: 'RED' }))).toMatch(/attack/);
    r.settings.houseRules.stackDrawCards = true;
    expect(good(play(r, 'B', d4, { chosenColor: 'RED' })).gameState.pending).toEqual({ kind: 'DRAW_ATTACK', amount: 6 });
  });
});

describe('Bribe', () => {
  it('costs 10% of the pot into the pot and makes the target draw 2', () => {
    const b = bribe();
    const r = playing([[b, filler()], [filler()], [filler()]]);
    const after = good(play(r, 'A', b, { targetId: 'B' }));
    expect(after.players[0].chips).toBe(987);
    expect(after.gameState.pot).toBe(33);
    expect(after.players[1].hand).toHaveLength(3);
    expect(total(after)).toBe(total(r));
    expect(bad(play(r, 'A', b, { targetId: 'A' }))).toMatch(/opponent/);
  });
  it('is unplayable when you cannot afford it', () => {
    const b = bribe();
    const r = playing([[b, filler()], [filler()]]);
    r.players[0].chips = 1; // pot is $20, so the bribe costs $2
    expect(bad(play(r, 'A', b, { targetId: 'B' }))).toMatch(/costs/);
  });
});

describe('All-In Wild', () => {
  it('forces everyone to match or fold, and blocks play until settled', () => {
    const ai = allIn();
    const r = playing([[ai, filler()], [filler()], [filler()]]);
    const r1 = good(play(r, 'A', ai, { chosenColor: 'GREEN' }));
    expect(r1.players[0].chips).toBe(0);
    expect(r1.gameState.currentRaise).toBe(1000);
    expect(r1.gameState.allInChallenge?.awaiting).toEqual(['B', 'C']);
    expect(bad(play(r1, 'B', r1.players[1].hand[0]))).toMatch(/All-In/);
    expect(bad(E.drawCard(r1, 'B'))).toMatch(/All-In/);

    const r2 = good(E.placeBet(r1, 'B', 990));           // matches (all in)
    const r3 = good(E.foldHand(r2, 'C'));                 // folds out of turn
    expect(r3.gameState.allInChallenge).toBeNull();
    expect(r3.gameState.pot).toBe(30 + 990 + 990);
    expect(r3.gameState.phase).toBe('PLAYING');
    expect(total(r3)).toBe(total(r));
  });
  it('stragglers are folded when the clock runs out, leaving the initiator the winner', () => {
    const ai = allIn();
    const r = playing([[ai, filler()], [filler()], [filler()]]);
    const r1 = good(play(r, 'A', ai, { chosenColor: 'GREEN' }));
    const dl = r1.gameState.turnDeadline!;
    expect(bad(E.handleTimeout(r1, dl - 1))).toMatch(/Nothing/);
    const r2 = good(E.handleTimeout(r1, dl + 1));
    expect(r2.gameState.phase).toBe('ROUND_END');
    expect(r2.gameState.roundResult?.winnerId).toBe('A');
    expect(r2.players[0].chips).toBe(1000 - 1000 + 30 + 990);
  });
});

describe('pile bust and blackjack', () => {
  it('busts the player who pushes the pile over 21: bet stays in the pot, hand cleared', () => {
    const c = card('RED', 5);
    const r = playing([[c, filler()], [filler()], [filler()]], { pile: 18 });
    const after = good(play(r, 'A', c));
    expect(after.players[0].isBusted).toBe(true);
    expect(after.players[0].hand).toEqual([]);
    expect(after.gameState.pot).toBe(30);
    expect(after.gameState.tablePileTotal).toBe(0);
    expect(after.gameState.currentTurnIndex).toBe(1);
    expect(total(after)).toBe(total(r));
    // discards conserved
    expect(after.discardPile.length + after.drawPile.length + after.players.reduce((s, p) => s + p.hand.length, 0))
      .toBe(r.discardPile.length + r.drawPile.length + r.players.reduce((s, p) => s + p.hand.length, 0));
  });
  it('exactly 21 pays the Blackjack bonus (25% of pot) and resets the pile', () => {
    const c = card('RED', 5);
    const r = playing([[c, filler()], [filler()], [filler()]], { pile: 16 });
    const after = good(play(r, 'A', c));
    expect(after.players[0].isBusted).toBeFalsy();
    expect(after.players[0].chips).toBe(990 + 7);
    expect(after.gameState.pot).toBe(23);
    expect(after.gameState.tablePileTotal).toBe(0);
    expect(total(after)).toBe(total(r));
  });
  it('a bust beats clearing your hand', () => {
    const c = card('RED', 'DRAW_TWO', 'DRAW_TWO');
    const r = playing([[c], [filler()], [filler()]], { pile: 15 });
    const after = good(play(r, 'A', c));
    expect(after.players[0].isBusted).toBe(true);
    expect(after.gameState.phase).toBe('PLAYING');
  });
  it('over 21 only resets the pile in HAND mode', () => {
    const c = card('RED', 5);
    const r = playing([[c, filler()], [filler()]], { pile: 20, mode: 'HAND' });
    const after = good(play(r, 'A', c));
    expect(after.players[0].isBusted).toBeFalsy();
    expect(after.gameState.tablePileTotal).toBe(0);
  });
});

describe('winning', () => {
  it('clearing your hand takes the full pot', () => {
    const c = card('RED', 4);
    const r = playing([[c], [filler()], [filler()]]);
    const after = good(play(r, 'A', c));
    expect(after.gameState.phase).toBe('ROUND_END');
    expect(after.gameState.roundResult).toEqual({ winnerId: 'A', reason: 'HAND_CLEARED', payout: 30 });
    expect(after.players[0].chips).toBe(1020);
    expect(after.gameState.pot).toBe(0);
    expect(total(after)).toBe(3000);
    expect(after.gameState.turnDeadline).toBeNull();
  });
  it('last player standing wins when others fold', () => {
    const r = playing([[filler()], [filler()]]);
    const after = good(E.foldHand(r, 'A'));
    expect(after.gameState.roundResult).toMatchObject({ winnerId: 'B', reason: 'LAST_STANDING', payout: 20 });
    expect(total(after)).toBe(2000);
  });
  it('rejects actions once the round is over', () => {
    const r = playing([[filler()], [filler()]]);
    const over = good(E.foldHand(r, 'A'));
    expect(bad(E.drawCard(over, 'B'))).toMatch(/No round/);
  });
});

describe('betting', () => {
  it('raise enforces the minimum, and owing a call blocks play until you call or fold', () => {
    const r = playing([[card('RED', 1), filler()], [card('RED', 2), filler()], [filler()]]);
    expect(bad(E.placeBet(r, 'A', 5))).toMatch(/Minimum raise/);
    const raised = good(E.placeBet(r, 'A', 20));
    expect(raised.gameState.currentRaise).toBe(30);
    expect(raised.gameState.pot).toBe(50);
    const afterPlay = good(play(raised, 'A', raised.players[0].hand[0]));
    expect(bad(play(afterPlay, 'B', afterPlay.players[1].hand[0]))).toMatch(/Match the \$20/);
    expect(bad(E.drawCard(afterPlay, 'B'))).toMatch(/Match the \$20/);
    expect(bad(E.placeBet(afterPlay, 'B', 5))).toMatch(/need \$20/);
    const called = good(E.placeBet(afterPlay, 'B', 20));
    expect(good(play(called, 'B', called.players[1].hand[0])).gameState.topCard?.value).toBe(2);
    expect(total(called)).toBe(total(r));
  });
  it('only the player on turn may bet or fold', () => {
    const r = playing([[filler()], [filler()], [filler()]]);
    expect(bad(E.placeBet(r, 'B', 20))).toMatch(/Not your turn/);
    expect(bad(E.foldHand(r, 'B'))).toMatch(/Not your turn/);
  });
});

describe('drawing', () => {
  it('is refused while you have a safe play, allowed when every play would bust', () => {
    const r = playing([[card('RED', 3), filler()], [filler()]]);
    expect(bad(E.drawCard(r, 'A'))).toMatch(/playable/);
    const risky = playing([[card('RED', 5), filler()], [filler()]], { pile: 20 });
    expect(good(E.drawCard(risky, 'A')).players[0].hand).toHaveLength(3);
  });
  it('reshuffles the discards when the draw pile is empty', () => {
    const r = playing([[filler()], [filler()]]);
    r.drawPile = [];
    r.discardPile = [card('GREEN', 1), card('GREEN', 2), r.gameState.topCard!];
    const after = good(E.drawCard(r, 'A'));
    expect(after.players[0].hand).toHaveLength(2);
    expect(after.discardPile).toHaveLength(1);
    expect(after.discardPile[0].id).toBe(r.gameState.topCard!.id);
  });
  it('busts on a draw in HAND mode', () => {
    const r = playing([[card('BLUE', 9), card('YELLOW', 9), card('BLUE', 3)], [filler()], [filler()]], { mode: 'HAND' });
    const after = good(E.drawCard(r, 'A')); // 21 + 1 = 22
    expect(after.players[0].isBusted).toBe(true);
    expect(after.players[0].hand).toEqual([]);
  });
});

describe('timer and disconnects', () => {
  it('timeout forces a draw, or folds if a call is owed', () => {
    const r = playing([[card('RED', 1)], [filler()], [filler()]]);
    const drawn = good(E.handleTimeout(r, 1_000_001));
    expect(drawn.players[0].hand).toHaveLength(2);
    expect(drawn.gameState.currentTurnIndex).toBe(1);
    expect(drawn.gameState.turnDeadline).toBe(1_000_001 + 20_000);

    const owing = good(E.placeBet(r, 'A', 20));
    owing.gameState.currentTurnIndex = 1;
    const folded = good(E.handleTimeout(owing, 1_000_001));
    expect(folded.players[1].hasFolded).toBe(true);
  });
  it('a disconnect mid-game forfeits and passes the turn', () => {
    const r = playing([[filler()], [filler()], [filler()]]);
    const after = good(E.forfeitPlayer(r, 'A'));
    expect(after.players[0]).toMatchObject({ isConnected: false, hasFolded: true });
    expect(after.gameState.currentTurnIndex).toBe(1);
  });
  it('resetToLobby drops disconnected players and clears the table', () => {
    const r = playing([[filler()], [filler()], [filler()]]);
    const over = good(E.forfeitPlayer(good(E.foldHand(r, 'A')), 'C')); // C forfeits, B wins
    expect(over.gameState.phase).toBe('ROUND_END');
    const lobby = E.resetToLobby(over);
    expect(lobby.players.map((p) => p.id)).toEqual(['A', 'B']);
    expect(lobby.gameState.phase).toBe('LOBBY');
    expect(lobby.players.every((p) => p.hand.length === 0 && p.currentBet === 0)).toBe(true);
  });
});
