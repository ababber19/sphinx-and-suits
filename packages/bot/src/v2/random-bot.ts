import type { PlayerView, Card, GamePhase, BidValue } from "@ninety-nine/types";
import { getLegalPlays, calculateBidValue } from "@ninety-nine/game-engine";
import { buildObservation } from "../observation.js";
import type { BotDecisionV2, Plan, PlanCard } from "./types.js";

/**
 * A purely random bot: picks 3 random bid cards, always passes premium,
 * and plays a random legal card. Used as an eval baseline.
 */
export function chooseActionRandom(view: PlayerView): BotDecisionV2 {
  const phase: GamePhase = view.phase;
  const observation = buildObservation(view);

  if (phase === "bidding") {
    const bidCards = pickRandomCards(view.hand, 3) as [Card, Card, Card];
    const bid = calculateBidValue(bidCards);
    const remaining = view.hand.filter(
      (c) => !bidCards.some((b) => b.suit === c.suit && b.rank === c.rank),
    );
    return {
      action: { type: "selectBidCards", playerId: view.playerId, cards: bidCards },
      plan: dummyPlan(bid, remaining),
      observation,
    };
  }

  if (phase === "premiumBidding") {
    return {
      action: { type: "makePremiumCall", playerId: view.playerId, call: "pass" },
      plan: dummyPlan(observation.myBid ?? (0 as BidValue), view.hand),
      observation,
    };
  }

  if (phase === "playing") {
    const legalMoves = getLegalPlays(view.hand, view.currentTrick);
    const card = legalMoves[Math.floor(Math.random() * legalMoves.length)];
    return {
      action: { type: "playCard", playerId: view.playerId, card },
      plan: dummyPlan(observation.myBid ?? (0 as BidValue), view.hand),
      observation,
    };
  }

  throw new Error(`Random bot called in unexpected phase: ${phase}`);
}

function pickRandomCards(hand: Card[], n: number): Card[] {
  const indices = Array.from({ length: hand.length }, (_, i) => i);
  for (let i = indices.length - 1; i > indices.length - 1 - n; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [indices[i], indices[j]] = [indices[j], indices[i]];
  }
  return indices.slice(indices.length - n).map((i) => hand[i]);
}

function dummyPlan(bid: BidValue, hand: Card[]): Plan {
  const cards: PlanCard[] = hand.map((card) => ({
    card,
    pTry: 0,
    pForced: 0,
    pWin: 0,
    classification: "planned_loss" as const,
  }));
  return { bid, cards, expectedTricks: 0, variance: 0, trickNumber: 0 };
}
