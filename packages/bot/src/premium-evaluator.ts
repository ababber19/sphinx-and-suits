import type { PremiumBidCall } from "@ninety-nine/types";
import type { BotConfig, BotObservation } from "./types.js";

/** Decides whether to pass, declare, or reveal based on difficulty config and game state. */
export function makePremiumCall(
  observation: BotObservation,
  config: BotConfig,
  _rng: () => number,
  expectedTricks: number,
  pimcConfidence?: number,
): PremiumBidCall {
  if (!config.premiumBidsEnabled) return "pass";
  if (observation.myBid === null) return "pass";

  const opponentAlreadyDeclared = observation.premiumBid.holder !== null &&
    observation.premiumBid.holder !== observation.myPlayerId;

  if (config.usePimc && pimcConfidence !== undefined) {
    return decidePimcPremium(pimcConfidence, config, observation, opponentAlreadyDeclared);
  }

  return decideHeuristicPremium(observation, config, expectedTricks, opponentAlreadyDeclared);
}

/** Hard-only: decides premium call using PIMC win-rate confidence against risk-adjusted thresholds. */
function decidePimcPremium(
  confidence: number,
  config: BotConfig,
  observation: BotObservation,
  opponentAlreadyDeclared: boolean,
): PremiumBidCall {
  let declareThreshold = config.declareThreshold;
  let revealThreshold = config.revealThreshold;

  const riskAdjustment = computeRiskAdjustment(observation);
  declareThreshold -= riskAdjustment * 0.05;
  revealThreshold -= riskAdjustment * 0.05;

  if (opponentAlreadyDeclared) {
    if (confidence >= revealThreshold) return "reveal";
    return "pass";
  }

  if (confidence >= revealThreshold) return "reveal";
  if (confidence >= declareThreshold) return "declare";
  return "pass";
}

/** Medium: declares if the gap between expected tricks and bid is within a risk-adjusted threshold. */
function decideHeuristicPremium(
  observation: BotObservation,
  config: BotConfig,
  expectedTricks: number,
  opponentAlreadyDeclared: boolean,
): PremiumBidCall {
  if (opponentAlreadyDeclared) return "pass";
  if (observation.myBid === null) return "pass";

  const gap = Math.abs(expectedTricks - observation.myBid);

  let threshold = config.declareThreshold;
  const riskAdj = computeRiskAdjustment(observation);
  threshold -= riskAdj * 0.1;

  if (gap <= threshold) return "declare";
  return "pass";
}

/** Returns -1, 0, or 1 based on score deficit — behind by 30+ encourages risk, ahead discourages. */
function computeRiskAdjustment(observation: BotObservation): number {
  const myScore = observation.cumulativeScores[observation.myPlayerId] ?? 0;
  let maxOpponentScore = 0;
  for (const oppId of observation.opponentBids.keys()) {
    const oppScore = observation.cumulativeScores[oppId] ?? 0;
    if (oppScore > maxOpponentScore) maxOpponentScore = oppScore;
  }

  const deficit = maxOpponentScore - myScore;
  if (deficit >= 30) return 1;
  if (deficit <= -30) return -1;
  return 0;
}
