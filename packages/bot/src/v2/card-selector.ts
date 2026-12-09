import type { Card, PlayerId } from "@ninety-nine/types";
import { TRICKS_PER_ROUND } from "@ninety-nine/types";
import { cardKey, rankIndex, calculateBidValue } from "@ninety-nine/game-engine";
import type { BotObservation } from "../types.js";
import type { BotConfigV2, Plan, PlanCard, ScoredMove } from "./types.js";
import type { ScoringConstants } from "./scoring/types.js";
import { scoreMove } from "./move-scorer.js";
import { buildScoringContext } from "./scoring/context.js";
import { estimateTrickOutcome } from "./scoring/trick-outcome.js";

/** Scores every legal move and picks the highest-scoring card. */
export function playCardV2(
  observation: BotObservation,
  config: BotConfigV2,
  legalMoves: Card[],
  resolvedConstants: ScoringConstants,
): { card: Card; plan: Plan; scoredMoves: ScoredMove[] } {
  const bid = observation.myBid ?? calculateBidValue(observation.myBidCards!);
  const need = bid - observation.myTricksWon;

  if (need === 0 && config.useHighestLoserPostBid) {
    return playHighestLoser(observation, bid, legalMoves, resolvedConstants);
  }

  const results: { scoredMove: ScoredMove; plan: Plan }[] = legalMoves.map((card: Card) => {
    return scoreMove(card, observation, config, resolvedConstants);
  });

  results.sort((a, b) => b.scoredMove.score - a.scoredMove.score);

  const best = results[0];
  const scoredMoves: ScoredMove[] = results.map((r) => r.scoredMove);

  return { card: best.scoredMove.card, plan: best.plan, scoredMoves };
}

function playHighestLoser(
  observation: BotObservation,
  bid: number,
  legalMoves: Card[],
  sc: ScoringConstants,
): { card: Card; plan: Plan; scoredMoves: ScoredMove[] } {
  const ctx = buildScoringContext(observation, sc);
  const cache = new Map<string, number>();
  const qv: Map<PlayerId, number> = ctx.q;

  const scored = legalMoves.map((card) => {
    const { pWin: pNow } = estimateTrickOutcome(
      card, observation.currentTrick, observation.myPlayerId,
      ctx, qv, cache, observation.knownVoids, sc,
    );
    const rankDanger = (8 - rankIndex(card.rank)) / 8;
    const score = (1 - pNow) + 0.001 * rankDanger;
    return { card, score, pNow };
  });

  scored.sort((a, b) => b.score - a.score);

  const scoredMoves: ScoredMove[] = scored.map((s) => ({
    card: s.card,
    score: s.score,
    pMatchBid: s.score,
    pDisruptPremium: null,
  }));

  const planCards: PlanCard[] = legalMoves.map((card) => {
    const s = scored.find((x) => cardKey(x.card) === cardKey(card))!;
    return {
      card,
      pTry: s.pNow,
      pForced: s.pNow,
      pWin: s.pNow,
      classification: "planned_loss" as const,
    };
  });

  const plan: Plan = {
    bid: bid as Plan["bid"],
    cards: planCards,
    expectedTricks: observation.myTricksWon,
    variance: 0,
    trickNumber: TRICKS_PER_ROUND - observation.tricksRemaining + 1,
  };

  return { card: scored[0].card, plan, scoredMoves };
}
