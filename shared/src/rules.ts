import { BLACKJACK_BONUS_RATE, BRIBE_RATE } from './constants';
import type { Card, GameState, HouseRules, RoomSettings } from './types';

// ---- Payout math (shared so the UI can show costs before you commit) ----
export const handValue = (hand: Card[]): number => hand.reduce((sum, c) => sum + c.points, 0);
export const bribeCost = (pot: number): number => Math.max(1, Math.ceil(pot * BRIBE_RATE));
export const insuranceRefund = (ante: number): number => Math.floor(ante / 2);
export const blackjackBonus = (pot: number): number => Math.floor(pot * BLACKJACK_BONUS_RATE);

export function createInitialGameState(): GameState {
  return {
    pot: 0, currentTurnIndex: 0, topCard: null, direction: 1, phase: 'LOBBY',
    tablePileTotal: 0, drawPileCount: 0, currentRaise: 0, activeColor: null, sideBets: [],
    turnDeadline: null, pending: null, allInChallenge: null, roundResult: null, log: [],
  };
}

/**
 * Does the card satisfy the matching rules? (Ignores whose turn it is, bets and chips.)
 * While an attack is pending, only answers to that attack are legal.
 */
export function isCardPlayable(
  card: Card,
  game: Pick<GameState, 'topCard' | 'activeColor' | 'pending'>,
  rules: HouseRules
): boolean {
  const pending = game.pending;
  if (pending) {
    if (pending.kind === 'HIT_ME') return card.special_effect === 'HIT_ME';
    if (card.special_effect === 'INSURANCE') return true;
    return rules.stackDrawCards &&
      (card.special_effect === 'DRAW_TWO' || card.special_effect === 'DRAW_FOUR');
  }
  if (card.color === 'WILD') return true;
  if (!game.topCard) return false;
  return card.color === game.activeColor || card.value === game.topCard.value;
}

interface PlayCtx { game: GameState; settings: RoomSettings; chips: number }

/** Cards that are legal to play right now (matching rules + can afford a Bribe). */
export function playableCards(hand: Card[], { game, settings, chips }: PlayCtx): Card[] {
  return hand.filter((c) => {
    if (!isCardPlayable(c, game, settings.houseRules)) return false;
    if (c.special_effect === 'BRIBE' && chips < bribeCost(game.pot)) return false;
    return true;
  });
}

/** Legal cards that don't push the table pile over the limit (TABLE_PILE mode). */
export function safePlayableCards(hand: Card[], ctx: PlayCtx): Card[] {
  const { game, settings } = ctx;
  return playableCards(hand, ctx).filter(
    (c) => !(settings.bustMode === 'TABLE_PILE' && game.tablePileTotal + c.points > settings.bustLimit)
  );
}
