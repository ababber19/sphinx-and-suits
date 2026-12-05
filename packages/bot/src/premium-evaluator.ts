import type { PremiumBidCall, PlayerView } from "@ninety-nine/types";
import { estimateTricks } from "./hand-evaluator.js";
import type { BotConfig, BotObservation } from "./types.js";

export function makePremiumCall(
  view: PlayerView,
  observation: BotObservation,
  config: BotConfig,
  _rng: () => number,
  pimcConfidence?: number,
): PremiumBidCall {
  if (!config.premiumBidsEnabled) return "pass";
  if (observation.myBid === null) return "pass";

  const opponentAlreadyDeclared = view.premiumBid.holder !== null &&
    view.premiumBid.holder !== view.playerId;

  if (config.usePimc && pimcConfidence !== undefined) {
    return decidePimcPremium(pimcConfidence, config, observation, view, opponentAlreadyDeclared);
  }

  return decideHeuristicPremium(view, observation, config, opponentAlreadyDeclared);
}

function decidePimcPremium(
  confidence: number,
  config: BotConfig,
  observation: BotObservation,
  view: PlayerView,
  opponentAlreadyDeclared: boolean,
): PremiumBidCall {
  let declareThreshold = config.declareThreshold;
  let revealThreshold = config.revealThreshold;

  const riskAdjustment = computeRiskAdjustment(view, observation);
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

function decideHeuristicPremium(
  view: PlayerView,
  observation: BotObservation,
  config: BotConfig,
  opponentAlreadyDeclared: boolean,
): PremiumBidCall {
  if (opponentAlreadyDeclared) return "pass";
  if (observation.myBid === null) return "pass";

  const estimated = estimateTricks(observation.myHand, observation.trump, false);
  const gap = Math.abs(estimated - observation.myBid);

  let threshold = config.declareThreshold;
  const riskAdj = computeRiskAdjustment(view, observation);
  threshold -= riskAdj * 0.1;

  if (gap <= threshold) return "declare";
  return "pass";
}

function computeRiskAdjustment(view: PlayerView, observation: BotObservation): number {
  const myScore = view.cumulativeScores[view.playerId] ?? 0;
  let maxOpponentScore = 0;
  for (const opp of view.opponents) {
    const oppScore = view.cumulativeScores[opp.playerId] ?? 0;
    if (oppScore > maxOpponentScore) maxOpponentScore = oppScore;
  }

  const deficit = maxOpponentScore - myScore;
  if (deficit >= 30) return 1;
  if (deficit <= -30) return -1;
  return 0;
}
