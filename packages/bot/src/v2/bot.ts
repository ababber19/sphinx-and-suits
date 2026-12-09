import type { PlayerView, GamePhase, Card } from "@ninety-nine/types";
import { getLegalPlays } from "@ninety-nine/game-engine";
import { buildObservation } from "../observation.js";
import type { BotObservation } from "../types.js";
import type { BotDecisionV2, BotConfigV2 } from "./types.js";
import { resolveConstants } from "./scoring/constants.js";
import { selectBidCardsV2 } from "./bid-selector.js";
import { makePremiumCallV2 } from "./premium-evaluator.js";
import { playCardV2 } from "./card-selector.js";

/** Top-level v2 bot dispatcher. Routes to the appropriate function based on game phase. */
export function chooseActionV2(view: PlayerView, config: BotConfigV2): BotDecisionV2 {
  const phase: GamePhase = view.phase;
  const sc = resolveConstants(config.scoringConstants);

  const observation: BotObservation = buildObservation(view);

  if (phase === "bidding") {
    const { bidCards, plan } = selectBidCardsV2(observation, config, sc);
    return {
      action: { type: "selectBidCards", playerId: view.playerId, cards: bidCards },
      plan,
      observation,
    };
  }

  if (phase === "premiumBidding") {
    const { call, plan } = makePremiumCallV2(observation, config, sc);
    return {
      action: { type: "makePremiumCall", playerId: view.playerId, call },
      plan,
      observation,
    };
  } else if (phase === "playing") {
    const legalMoves: Card[] = getLegalPlays(view.hand, view.currentTrick);
    const { card, plan, scoredMoves } = playCardV2(observation, config, legalMoves, sc);
    return {
      action: { type: "playCard", playerId: view.playerId, card },
      plan,
      observation,
      debug: { allScoredMoves: scoredMoves },
    };
  }

  throw new Error(`v2 bot called in unexpected phase: ${phase}`);
}
