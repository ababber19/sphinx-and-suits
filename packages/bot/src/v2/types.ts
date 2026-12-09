import type { Card, BidValue, PlayerAction } from "@ninety-nine/types";
import type { BotObservation } from "../types.js";
import type { ScoringConstants } from "./scoring/types.js";

/** Win-probability label for a card in the bot's hand. */
// NOTE: I don't think cardClassification will be needed, and should be removed. 
// We will see this once implementation is complete.
export type CardClassification =
  | "guaranteed_win"
  | "planned_win"
  | "planned_loss"
  | "guaranteed_loss";

/** A card annotated with its win probability and classification. pWin is P(this card wins a trick), 0–1. */
export interface PlanCard {
  card: Card;
  pTry: number;
  pForced: number;
  pWin: number;          // pTry if winner, pForced if loser
  classification: CardClassification;
}

/** The bot's strategy for the current deal — which cards to win with and which to lose. */
export interface Plan {
  /** The bid value (0–9). */
  bid: BidValue;
  /** Each remaining card in hand with its pWin and classification. */
  cards: PlanCard[];
  /** Sum of all cards' pWin values — projected trick count from remaining cards. */
  expectedTricks: number;
  /** Sum of pWin × (1 - pWin) for all cards — measures plan uncertainty. */
  variance: number;
  /** Current trick number (1-based) when this plan was built. */
  // NOTE: This will likely not be needed either.
  trickNumber: number;
}

/** Per-trick evaluation of one legal move. Computed fresh each trick by the scoring function. */
export interface ScoredMove {
  card: Card;
  /** Combined score: pMatchBid + W2 × pDisruptPremium. */
  score: number;
  /** P(I exactly match my bid | I play this card). */
  pMatchBid: number;
  /** P(premium bidder misses their bid | I play this card), or null if no premium bid active. */
  pDisruptPremium: number | null;
}

/** What the v2 bot returns — chosen action, the plan, and optional debug data. */
export interface BotDecisionV2 {
  action: PlayerAction;
  plan: Plan;
  observation: BotObservation;
  debug?: {
    allScoredMoves?: ScoredMove[];
    candidatesEvaluated?: number;
    pWinBreakdown?: Record<string, number>;
  };
}

/** Tunable parameters that control v2 bot decisions. */
export interface BotConfigV2 {
  /** Blocking weight when an opponent has declared (default 0.5). */
  declareW2: number;
  /** Blocking weight when an opponent has revealed (default 1.0). */
  revealW2: number;
  /** Number of 3-card discard combinations to evaluate (default 220 = all C(12,3)). */
  discardSampleSize: number;
  /** Minimum confidence_exposed to declare (default 0.75). */
  declareConfidenceThreshold: number;
  /** Minimum confidence_exposed to reveal (default 0.90). */
  revealConfidenceThreshold: number;
  /** true = pTry/pForced assignment search; false = pTry-only baseline. */
  useDualProbability: boolean;
  /** true = switch to DECLARED/REVEALED profile when bot holds premium; false = always NEUTRAL. */
  useProfileSwitch: boolean;
  /** true = when bid is exactly met, bypass Vlose and pick the highest-ranked likely loser. */
  useHighestLoserPostBid: boolean;
  /** Override scoring constants. Partial — unset fields use defaults. */
  scoringConstants?: Partial<ScoringConstants>;
}

/** Starting config values — tuned experimentally from here. */
export const DEFAULT_V2_CONFIG: BotConfigV2 = {
  declareW2: 0.5,
  revealW2: 1.0,
  discardSampleSize: 220,
  declareConfidenceThreshold: 0.75,
  revealConfidenceThreshold: 0.90,
  useDualProbability: true,
  useProfileSwitch: true,
  useHighestLoserPostBid: false,
};
