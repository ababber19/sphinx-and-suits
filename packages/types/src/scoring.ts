import type { PlayerId } from "./player.js";
import type { Card } from "./card.js";
import type { SuccessCount } from "./game.js";
import type { BidValue, PremiumBidState, Trick, Trump } from "./play.js";

/** One player's full score breakdown for a single round. bid/bidCards are null for failed players who keep their bids hidden. */
export interface RoundScoreEntry {
  playerId: PlayerId;
  tricksWon: number;
  contractBonus: number;
  premiumBonus: number;
  totalRoundScore: number;
  succeeded: boolean;
  bid: BidValue | null;
  bidCards: [Card, Card, Card] | null;
}

/** All three players' scores for one round, plus metadata. successCount feeds into TRUMP_BY_SUCCESS_COUNT for the next round. */
export interface RoundResult {
  roundNumber: number;
  scores: RoundScoreEntry[];
  successCount: number;
  trump: Trump;
  premiumBid: PremiumBidState;
  tricks: Trick[];
}

export const CONTRACT_BONUSES: Readonly<Record<SuccessCount, number>> = {
  0: 0,
  1: 30,
  2: 20,
  3: 10,
};

export const PREMIUM_BONUSES: Readonly<Record<"declare" | "reveal", number>> = {
  declare: 30,
  reveal: 60,
};
