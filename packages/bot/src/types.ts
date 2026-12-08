import type {
  Card,
  Suit,
  PlayerId,
  BidValue,
  Trump,
  TrickCard,
  PremiumBidState,
  PlayerAction,
  BotDifficulty,
} from "@ninety-nine/types";

/**
 * Configuration that controls bot behavior across all three difficulty levels.
 * One engine, three configs — difficulty is data-driven, not separate codebases.
 */
export interface BotConfig {
  difficulty: BotDifficulty;

  // Bidding
  discardSampleSize: number;
  useFullEvaluator: boolean;
  pimcBidRefinement: boolean;
  pimcBidTopCandidates: number;
  pimcBidSamplesPerCandidate: number;

  // Card play
  usePimc: boolean;
  pimcSamples: number;
  pimcEarlyStopThreshold: number;
  pimcEarlyStopMinSamples: number;
  useVoidTracking: boolean;
  useOpponentBidAwareness: boolean;
  useCardCounting: boolean;
  randomDowngradeRate: number;

  // Premium bids
  premiumBidsEnabled: boolean;
  declareThreshold: number;
  revealThreshold: number;
}

export const EASY_CONFIG: BotConfig = {
  difficulty: "easy",
  discardSampleSize: 50,
  useFullEvaluator: false,
  pimcBidRefinement: false,
  pimcBidTopCandidates: 0,
  pimcBidSamplesPerCandidate: 0,
  usePimc: false,
  pimcSamples: 0,
  pimcEarlyStopThreshold: 0,
  pimcEarlyStopMinSamples: 0,
  useVoidTracking: false,
  useOpponentBidAwareness: false,
  useCardCounting: false,
  randomDowngradeRate: 0.15,
  premiumBidsEnabled: false,
  declareThreshold: Infinity,
  revealThreshold: Infinity,
};

export const MEDIUM_CONFIG: BotConfig = {
  difficulty: "medium",
  discardSampleSize: 220,
  useFullEvaluator: true,
  pimcBidRefinement: false,
  pimcBidTopCandidates: 0,
  pimcBidSamplesPerCandidate: 0,
  usePimc: false,
  pimcSamples: 0,
  pimcEarlyStopThreshold: 0,
  pimcEarlyStopMinSamples: 0,
  useVoidTracking: true,
  useOpponentBidAwareness: true,
  useCardCounting: true,
  randomDowngradeRate: 0.0,
  premiumBidsEnabled: true,
  declareThreshold: 0.3,
  revealThreshold: Infinity,
};

export const HARD_CONFIG: BotConfig = {
  difficulty: "hard",
  discardSampleSize: 220,
  useFullEvaluator: true,
  pimcBidRefinement: true,
  pimcBidTopCandidates: 20,
  pimcBidSamplesPerCandidate: 50,
  usePimc: true,
  pimcSamples: 150,
  pimcEarlyStopThreshold: 0.80,
  pimcEarlyStopMinSamples: 50,
  useVoidTracking: true,
  useOpponentBidAwareness: true,
  useCardCounting: true,
  randomDowngradeRate: 0.0,
  premiumBidsEnabled: true,
  declareThreshold: 0.75,
  revealThreshold: 0.90,
};

export const BOT_CONFIGS: Record<BotDifficulty, BotConfig> = {
  easy: EASY_CONFIG,
  medium: MEDIUM_CONFIG,
  hard: HARD_CONFIG,
};

/**
 * Snapshot of everything the bot can observe at a decision point.
 * Derived fresh from PlayerView each time — no accumulated state.
 */
export interface BotObservation {
  myPlayerId: PlayerId;
  myHand: Card[];
  trump: Trump;
  myBid: BidValue | null;
  myTricksWon: number;
  tricksRemaining: number;

  knownVoids: Map<PlayerId, Set<Suit>>;
  cardsPlayed: Card[];
  cardsRemaining: Map<PlayerId, number>;
  highCardsOut: Map<Suit, Card[]>;

  opponentBids: Map<PlayerId, { bid: BidValue; tricksWon: number } | null>;
  opponentRevealedHands: Map<PlayerId, Card[] | null>;

  premiumBid: PremiumBidState;
  cumulativeScores: Record<PlayerId, number>;

  myBidCards: Card[] | null;
  currentTrick: TrickCard[];
  tricksWonBy: Map<PlayerId, number>;
  opponentBidCards: Map<PlayerId, Card[] | null>;
}

/** The bot's chosen action plus optional debug metadata for tuning/logging. */
export interface BotDecision {
  action: PlayerAction;
  debug?: {
    expectedTricks?: number;
    pimcScores?: Map<string, number>;
    candidatesEvaluated?: number;
  };
}
