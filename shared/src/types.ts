// ---------- Cards ----------
export type CardColor = 'RED' | 'YELLOW' | 'GREEN' | 'BLUE' | 'WILD';

export type CardValue =
  | 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9
  | 'SKIP' | 'REVERSE' | 'DRAW_TWO'
  | 'WILD' | 'WILD_DRAW_FOUR'
  | 'HIT_ME' | 'BRIBE' | 'INSURANCE_WILD' | 'ALL_IN_WILD';

export type SpecialEffect =
  | 'NONE'
  | 'SKIP'
  | 'REVERSE'
  | 'DRAW_TWO'
  | 'CHOOSE_COLOR'
  | 'DRAW_FOUR'
  | 'HIT_ME'     // "+1 Hit Me": stackable forced draw
  | 'BRIBE'      // pay 10% of pot, target draws 2
  | 'INSURANCE'  // blocks +2/+4, refunds half the ante
  | 'ALL_IN';    // everyone matches the high bet or folds

export interface Card {
  id: string;                    // unique per physical card in the deck
  color: CardColor;
  value: CardValue;
  special_effect: SpecialEffect;
  points: number;                // blackjack-style value counted toward the 21 limit
}

// ---------- Players ----------
export interface Player {
  id: string;                    // socket/session id
  name: string;
  chips: number;
  hand: Card[];
  isHost: boolean;
  isReady: boolean;              // host is always ready
  currentBet: number;
  handCount?: number;            // visible to opponents (their `hand` is hidden)
  isBusted?: boolean;
  hasFolded?: boolean;
  isConnected?: boolean;
  isAllIn?: boolean;
}

// ---------- Betting ----------
export interface SideBet {
  id: string;
  playerId: string;
  amount: number;
  type: 'NEXT_COLOR' | 'EXACT_TOTAL' | 'BUST_CALL'; // placeholder, adjust as design evolves
  target?: string | number;
}

// ---------- Game State ----------
export type GamePhase = 'LOBBY' | 'BETTING' | 'PLAYING' | 'ROUND_END';

/** An attack waiting on the player whose turn it currently is. */
export type PendingEffect =
  | { kind: 'HIT_ME'; amount: number }        // draw `amount`, or stack another +1
  | { kind: 'DRAW_ATTACK'; amount: number };  // +2 / +4 (stacks only with the house rule)

/** Raised by an All-In Wild: everyone in `awaiting` must match `highBet` or fold. */
export interface AllInChallenge {
  highBet: number;
  initiatorId: string;
  awaiting: string[];
}

export type RoundEndReason = 'HAND_CLEARED' | 'LAST_STANDING';

export interface RoundResult {
  winnerId: string;
  reason: RoundEndReason;
  payout: number;
}

export interface GameState {
  pot: number;
  currentTurnIndex: number;
  topCard: Card | null;
  direction: 1 | -1;             // 1 = clockwise, -1 = counter-clockwise
  phase: GamePhase;
  tablePileTotal: number;        // running sum of the table pile
  drawPileCount: number;
  currentRaise: number;          // highest bet on the table
  activeColor: CardColor | null; // chosen color after a wild
  sideBets: SideBet[];
  turnDeadline: number | null;   // epoch ms; turn (or All-In challenge) expires here
  pending: PendingEffect | null;
  allInChallenge: AllInChallenge | null;
  roundResult: RoundResult | null;
  log: string[];
  serverNow?: number;            // stamped on every broadcast so clients can sync their clock
}

// ---------- Rooms ----------
export type BustMode = 'HAND' | 'TABLE_PILE';

export interface HouseRules {
  allInWildEnabled: boolean;     // adds ALL_IN_WILD cards to the deck
  sideBetsEnabled: boolean;
  stackDrawCards: boolean;       // +2 / +4 may be stacked onto a pending attack
  casinoCardsEnabled: boolean;   // Hit Me, Bribe and Insurance Wild cards
}

export interface RoomSettings {
  ante: number;
  maxPlayers: number;            // 2-6
  isPrivate: boolean;
  privateCode?: string;
  startingChips: number;
  bustLimit: number;             // default 21
  bustMode: BustMode;
  houseRules: HouseRules;
}

export interface Room {
  roomId: string;
  hostId: string;
  players: Player[];
  settings: RoomSettings;
  gameState: GameState;
}
