import { randomInt, randomUUID } from 'crypto';
import type { Card, CardColor, CardValue, HouseRules, SpecialEffect } from '@hsuno/shared';

const COLORS: Exclude<CardColor, 'WILD'>[] = ['RED', 'YELLOW', 'GREEN', 'BLUE'];

// Blackjack-style point values (tunable placeholders).
const ACTION_POINTS = 10;
const WILD_POINTS = 10;
const HIT_ME_POINTS = 1;

const card = (
  color: CardColor,
  value: CardValue,
  special_effect: SpecialEffect,
  points: number
): Card => ({ id: randomUUID(), color, value, special_effect, points });

export function createDeck(rules: Pick<HouseRules, 'allInWildEnabled' | 'casinoCardsEnabled'>): Card[] {
  const deck: Card[] = [];

  for (const color of COLORS) {
    deck.push(card(color, 0, 'NONE', 0));
    for (let n = 1; n <= 9; n++) {
      deck.push(card(color, n as CardValue, 'NONE', n), card(color, n as CardValue, 'NONE', n));
    }
    for (let i = 0; i < 2; i++) {
      deck.push(card(color, 'SKIP', 'SKIP', ACTION_POINTS));
      deck.push(card(color, 'REVERSE', 'REVERSE', ACTION_POINTS));
      deck.push(card(color, 'DRAW_TWO', 'DRAW_TWO', ACTION_POINTS));
    }
    if (rules.casinoCardsEnabled) {
      deck.push(card(color, 'HIT_ME', 'HIT_ME', HIT_ME_POINTS), card(color, 'HIT_ME', 'HIT_ME', HIT_ME_POINTS));
      deck.push(card(color, 'BRIBE', 'BRIBE', ACTION_POINTS));
    }
  }
  for (let i = 0; i < 4; i++) {
    deck.push(card('WILD', 'WILD', 'CHOOSE_COLOR', WILD_POINTS));
    deck.push(card('WILD', 'WILD_DRAW_FOUR', 'DRAW_FOUR', WILD_POINTS));
  }
  if (rules.casinoCardsEnabled) {
    for (let i = 0; i < 3; i++) deck.push(card('WILD', 'INSURANCE_WILD', 'INSURANCE', WILD_POINTS));
  }
  if (rules.allInWildEnabled) {
    for (let i = 0; i < 2; i++) deck.push(card('WILD', 'ALL_IN_WILD', 'ALL_IN', WILD_POINTS));
  }
  return shuffle(deck);
}

/** Fisher–Yates with a CSPRNG: chips are on the line, so avoid Math.random. */
export function shuffle<T>(items: T[]): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function deal(deck: Card[], count: number): Card[] {
  return deck.splice(0, count);
}

/** Pull the first plain number card out of the deck to start the discard pile. */
export function drawStarterCard(deck: Card[]): Card {
  const i = deck.findIndex((c) => typeof c.value === 'number');
  return deck.splice(i, 1)[0];
}
