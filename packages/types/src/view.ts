import type { Card } from "./card.js";
import type { PlayerId } from "./player.js";
import type { GamePhase, GameConfig } from "./game.js";
import type { BidValue, PremiumBidCall, PremiumBidState, Trump, Trick } from "./play.js";
import type { DealResult } from "./scoring.js";

export interface OpponentView {
  playerId: PlayerId;
  name: string;
  isBot: boolean;
  cardCount: number;
  bidCards: [Card, Card, Card] | null;
  bid: BidValue | null;
  hand: Card[] | null;
  premiumCall: PremiumBidCall | null;
  tricksWon: number;
}

export interface PlayerView {
  playerId: PlayerId;
  hand: Card[];
  bidCards: [Card, Card, Card] | null;
  bid: BidValue | null;
  premiumCall: PremiumBidCall | null;
  opponents: OpponentView[];
  currentTrick: Trick | null;
  completedTricks: Trick[];
  trump: Trump;
  phase: GamePhase;
  dealNumber: number;
  dealerIndex: number;
  turnIndex: number;
  isMyTurn: boolean;
  legalMoves: Card[] | null;
  premiumBid: PremiumBidState;
  cumulativeScores: Record<PlayerId, number>;
  dealHistory: DealResult[];
  config: GameConfig;
  winnerId: PlayerId | null;
  isTiebreaker: boolean;
}
