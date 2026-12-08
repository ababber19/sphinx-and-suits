import type { Card } from "@ninety-nine/types";
import type { BotObservation } from "../types.js";
import type { BotConfigV2, Plan, ScoredMove } from "./types.js";
import { scoreMove } from "./move-scorer.js";

/** Scores every legal move and picks the highest-scoring card. */
export function playCardV2(
  observation: BotObservation,
  config: BotConfigV2,
  legalMoves: Card[],
): { card: Card; plan: Plan; scoredMoves: ScoredMove[] } {
  const results: { scoredMove: ScoredMove; plan: Plan }[] = legalMoves.map((card: Card) => {
    return scoreMove(card, observation, config);
  });

  results.sort((a, b) => b.scoredMove.score - a.scoredMove.score);

  const best = results[0];
  const scoredMoves: ScoredMove[] = results.map((r) => r.scoredMove);

  return { card: best.scoredMove.card, plan: best.plan, scoredMoves };
}
