import type { Card, BidValue } from "@ninety-nine/types";
import { calculateBidValue } from "@ninety-nine/game-engine";
import type { BotObservation } from "../types.js";
import type { BotConfigV2, Plan } from "./types.js";
import type { ScoringConstants } from "./scoring/types.js";
import { scoreHand } from "./move-scorer.js";

/** Evaluates all C(12,3) = 220 possible 3-card discards and picks the one with the highest score. */
export function selectBidCardsV2(
  observation: BotObservation,
  config: BotConfigV2,
  resolvedConstants: ScoringConstants,
): { bidCards: [Card, Card, Card]; plan: Plan } {
  const hand: Card[] = observation.myHand;
  let bestScore: number = -Infinity;
  let bestBidCards: [Card, Card, Card] | null = null;
  let bestPlan: Plan | null = null;

  for (const [discards, remaining] of generateDiscards(hand)) {
    const bidValue: BidValue = calculateBidValue(discards);
    const hypothetical: BotObservation = { ...observation, myHand: remaining, myBid: bidValue, myBidCards: discards };
    const { score, plan } = scoreHand(hypothetical, config, undefined, resolvedConstants);

    if (score > bestScore) {
      bestScore = score;
      bestBidCards = discards;
      bestPlan = plan;
    }
  }

  return { bidCards: bestBidCards!, plan: bestPlan! };
}

/** Generates all C(12,3) ways to pick 3 cards from a 12-card hand. Yields [discards, remaining]. */
function* generateDiscards(
  hand: Card[],
): Generator<[[Card, Card, Card], Card[]]> {
  for (let i = 0; i < hand.length - 2; i++) {
    for (let j = i + 1; j < hand.length - 1; j++) {
      for (let k = j + 1; k < hand.length; k++) {
        const discards: [Card, Card, Card] = [hand[i], hand[j], hand[k]];
        const remaining: Card[] = hand.filter((_, idx) => idx !== i && idx !== j && idx !== k);
        yield [discards, remaining];
      }
    }
  }
}
