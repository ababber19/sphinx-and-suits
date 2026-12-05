import type { PlayerId } from "./player.js";
import type { PremiumBidState, Trump } from "./play.js";

export interface DealScoreEntry {
  playerId: PlayerId;
  tricksWon: number;
  trickPoints: number;
  contractBonus: number;
  premiumBonus: number;
  totalDealScore: number;
  succeeded: boolean;
}

export interface DealResult {
  dealNumber: number;
  scores: DealScoreEntry[];
  successCount: number;
  trump: Trump;
  premiumBid: PremiumBidState;
}

import type { SuccessCount } from "./game.js";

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
