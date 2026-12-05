import type { Card } from "./card.js";
import type { PlayerId } from "./player.js";
import type { GamePhase, GameConfig } from "./game.js";
import type { BidValue, PremiumBidCall, PremiumBidState, Trump, Trick } from "./play.js";
import type { RoundResult } from "./scoring.js";

/** What a player can see about one opponent. bidCards/bid are null until Declared, Revealed, or round ends with success. hand is only non-null if the opponent Revealed. */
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

/** Hidden-info-removed projection of GameState for one player. The engine's toPlayerView() produces this — the client and bot never see full GameState. legalMoves is pre-computed so the client doesn't need engine logic. */
export interface PlayerView {
  playerId: PlayerId;
  name: string;
  hand: Card[];
  bidCards: [Card, Card, Card] | null;
  bid: BidValue | null;
  premiumCall: PremiumBidCall | null;
  opponents: OpponentView[];
  currentTrick: Trick | null;
  completedTricks: Trick[];
  trump: Trump;
  phase: GamePhase;
  roundNumber: number;
  dealerIndex: number;
  turnIndex: number;
  isMyTurn: boolean;
  legalMoves: Card[] | null;
  validPremiumCalls: PremiumBidCall[] | null;
  premiumBid: PremiumBidState;
  cumulativeScores: Record<PlayerId, number>;
  roundHistory: RoundResult[];
  config: GameConfig;
  winnerId: PlayerId | null;
  isTiebreaker: boolean;
}
