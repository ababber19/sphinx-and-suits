import type { Card } from "./card.js";
import type { PlayerId, PlayerInfo } from "./player.js";
import type { GamePhase, GameConfig } from "./game.js";
import type { BidValue, PremiumBidCall, PremiumBidState, Trump, Trick } from "./play.js";
import type { RoundResult } from "./scoring.js";

/** One player's state within a round. Fields transition from null to populated as the round progresses (bid/bidCards after bidding, premiumCall after premium phase). */
export interface PlayerHandState {
  playerId: PlayerId;
  hand: Card[];
  bidCards: [Card, Card, Card] | null;
  bid: BidValue | null;
  premiumCall: PremiumBidCall | null;
  tricksWon: number;
}

/** Full state of a round in progress. phase is narrowed via Exclude to prevent lobby/gameOver — only active-play phases are valid. currentTrick is null between tricks. */
export interface RoundState {
  roundNumber: number;
  phase: Exclude<GamePhase, "lobby" | "gameOver">;
  dealerIndex: number;
  trump: Trump;
  players: PlayerHandState[];
  currentTrick: Trick | null;
  completedTricks: Trick[];
  premiumBid: PremiumBidState;
  turnIndex: number;
}

/** Server-authoritative top-level game state. phase and currentRound.phase must stay in sync — the engine manages both. currentRound is null in lobby and gameOver. After one tiebreaker round, if still tied, the game is a draw. */
export interface GameState {
  config: GameConfig;
  players: PlayerInfo[];
  phase: GamePhase;
  roundHistory: RoundResult[];
  cumulativeScores: Record<PlayerId, number>;
  currentRound: RoundState | null;
  winnerId: PlayerId | null;
  isTiebreaker: boolean;
  tiedPlayerIds: PlayerId[] | null;
}

/** Result of validating and applying an action to a round (card play, premium call, etc.). */
export type RoundActionResult =
  | { valid: true; round: RoundState }
  | { valid: false; reason: string };
