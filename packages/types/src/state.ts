import type { Card } from "./card.js";
import type { PlayerId, PlayerInfo } from "./player.js";
import type { GamePhase, GameConfig } from "./game.js";
import type { BidValue, PremiumBidCall, PremiumBidState, Trump, Trick } from "./play.js";
import type { DealResult } from "./scoring.js";

export interface PlayerHandState {
  playerId: PlayerId;
  hand: Card[];
  bidCards: [Card, Card, Card] | null;
  bid: BidValue | null;
  premiumCall: PremiumBidCall | null;
  tricksWon: number;
}

export interface DealState {
  dealNumber: number;
  phase: Exclude<GamePhase, "lobby" | "gameOver">;
  dealerIndex: number;
  trump: Trump;
  players: PlayerHandState[];
  currentTrick: Trick | null;
  completedTricks: Trick[];
  premiumBid: PremiumBidState;
  turnIndex: number;
}

export interface GameState {
  config: GameConfig;
  players: PlayerInfo[];
  phase: GamePhase;
  dealHistory: DealResult[];
  cumulativeScores: Record<PlayerId, number>;
  currentDeal: DealState | null;
  winnerId: PlayerId | null;
  isTiebreaker: boolean;
  tiedPlayerIds: PlayerId[] | null;
}
