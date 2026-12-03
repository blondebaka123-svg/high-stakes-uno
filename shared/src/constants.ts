export const ANTE_OPTIONS = [10, 50, 100] as const;
export const STARTING_CHIPS = 1000;
export const CARDS_PER_HAND = 7;
export const HAND_MODE_CARDS = 3;      // 7 cards would already exceed 21 points in HAND bust mode
export const ROOM_CODE_LENGTH = 6;
export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 6;
export const MAX_NAME_LENGTH = 20;

export const TURN_TIME_MS = 20_000;
export const BRIBE_RATE = 0.1;         // share of the pot paid to play a Bribe
export const BRIBE_DRAW_COUNT = 2;
export const BLACKJACK_BONUS_RATE = 0.25; // share of the pot paid out for exactly 21 on the pile
export const MAX_LOG_ENTRIES = 20;
