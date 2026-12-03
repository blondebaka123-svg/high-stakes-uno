import type { BustMode, CardColor, HouseRules, Room } from './types';

export type Ack<T = object> = ({ ok: true } & T) | { ok: false; error: string };
export type RoomAck = Ack<{ room: Room; playerId: string }>;

export interface ClientToServerEvents {
  // lobby
  create_room: (p: { name: string }, ack: (r: RoomAck) => void) => void;
  join_room: (p: { name: string; roomId: string }, ack: (r: RoomAck) => void) => void;
  toggle_ready: (ack?: (r: Ack) => void) => void;
  update_settings: (
    p: { ante?: number; bustMode?: BustMode; houseRules?: Partial<HouseRules> },
    ack?: (r: Ack) => void
  ) => void;
  start_game: (ack?: (r: Ack) => void) => void;
  leave_room: () => void;
  // game
  play_card: (
    p: { cardId: string; chosenColor?: CardColor; targetId?: string },
    ack?: (r: Ack) => void
  ) => void;
  draw_card: (ack?: (r: Ack) => void) => void;
  place_bet: (p: { amount: number }, ack?: (r: Ack) => void) => void; // call or raise
  fold_hand: (ack?: (r: Ack) => void) => void;
  return_to_lobby: (ack?: (r: Ack) => void) => void;
}

export interface ServerToClientEvents {
  room_update: (room: Room) => void;
  game_started: (room: Room) => void;
}
