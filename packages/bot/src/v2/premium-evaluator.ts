import type { PremiumBidCall } from "@ninety-nine/types";
import type { BotObservation } from "../types.js";
import type { BotConfigV2, Plan } from "./types.js";
import type { ScoringConstants } from "./scoring/types.js";
import { scoreHand } from "./move-scorer.js";

/** Decides whether to pass, declare, or reveal based on plan confidence. */
export function makePremiumCallV2(
  observation: BotObservation,
  config: BotConfigV2,
  resolvedConstants: ScoringConstants,
): { call: PremiumBidCall; plan: Plan } {
  const { score, plan } = scoreHand(observation, config, undefined, resolvedConstants);

  const call: PremiumBidCall = evaluatePremiumDecision(score, plan, observation, config);

  return { call, plan };
}

/** Assesses plan robustness and compares against thresholds. Decision logic TBD. */
function evaluatePremiumDecision(
  score: number,
  plan: Plan,
  observation: BotObservation,
  config: BotConfigV2,
): PremiumBidCall {
  // TBD: will assess plan confidence (variance, borderline card count, etc.)
  // and compare against config.declareConfidenceThreshold / config.revealConfidenceThreshold
  return "pass";
}
