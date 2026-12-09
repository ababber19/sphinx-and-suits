/**
 * Core scoring functions: {@link scoreHand} and {@link scoreMove}.
 *
 * scoreHand evaluates how well a 9-card hand can hit a specific bid.
 * Called 220 times during bidding (once per discard candidate) and once
 * during premium evaluation.
 *
 * scoreMove evaluates playing a specific card in the current trick.
 * Called once per legal move during the playing phase.
 *
 * @module
 */
import type { Card, PlayerId } from "@ninety-nine/types";
import { TRICKS_PER_ROUND } from "@ninety-nine/types";
import { cardKey, calculateBidValue } from "@ninety-nine/game-engine";
import type { BotObservation } from "../types.js";
import type { BotConfigV2, Plan, PlanCard, ScoredMove } from "./types.js";
import type { Profile, ScoringConstants } from "./scoring/types.js";
import { buildScoringContext } from "./scoring/context.js";
import { computePTry, computePForced, assignWinnersLosers, classifyCard } from "./scoring/card-evaluator.js";
import { estimateTrickOutcome } from "./scoring/trick-outcome.js";

/**
 * Evaluates a hand's strength relative to its bid.
 *
 * Builds the card-location model, computes pTry/pForced for every card,
 * finds the optimal winner/loser assignment, and returns P(match bid) as
 * the score alongside a Plan describing the bot's strategy.
 *
 * Used by bid-selector (per discard candidate) and premium-evaluator
 * (current hand). The optional `profile` parameter (default NEUTRAL) is
 * needed by the premium evaluator to assess hands under DECLARED/REVEALED
 * profiles.
 *
 * Implements section 5 of the internals doc.
 *
 * @param observation - The bot's current view (or hypothetical for bidding)
 * @param config - Tunable bot parameters
 * @param profile - Adversary profile (default NEUTRAL)
 * @returns Score (P(match bid), 0–1) and the bot's plan
 */
export function scoreHand(
  observation: BotObservation,
  config: BotConfigV2,
  profile: Profile | undefined,
  sc: ScoringConstants,
): { score: number; plan: Plan } {
  const { myHand, myBidCards, myBid, myTricksWon, tricksRemaining, knownVoids } = observation;
  const prof = profile ?? sc.neutral;

  const bid = myBid ?? calculateBidValue(myBidCards!);
  const need = bid - myTricksWon;

  const ctx = buildScoringContext(observation, sc);
  const cache = new Map<string, number>();

  const pTry = computePTry(myHand, ctx, prof, cache, knownVoids, sc);
  const pForced = computePForced(myHand, ctx, prof, pTry, cache, knownVoids, sc);

  const cardKeys = myHand.map(cardKey);
  const { pMatch, winners } = assignWinnersLosers(
    cardKeys, need, pTry, pForced, config.useDualProbability,
  );

  const planCards: PlanCard[] = myHand.map((card) => {
    const key = cardKey(card);
    const tryVal = pTry.get(key)!;
    const forcedVal = pForced.get(key)!;
    const isWinner = winners.has(key);
    return {
      card,
      pTry: tryVal,
      pForced: forcedVal,
      pWin: isWinner ? tryVal : forcedVal,
      classification: classifyCard(tryVal, forcedVal, isWinner, sc),
    };
  });

  const expectedTricks = myTricksWon + planCards.reduce((sum, pc) => sum + pc.pWin, 0);
  const variance = planCards.reduce((sum, pc) => sum + pc.pWin * (1 - pc.pWin), 0);
  const trickNumber = TRICKS_PER_ROUND - tricksRemaining + 1;

  const plan: Plan = {
    bid,
    cards: planCards,
    expectedTricks,
    variance,
    trickNumber,
  };

  return { score: pMatch, plan };
}

/**
 * Evaluates playing a specific card in the current trick.
 *
 * Builds two hypothetical futures — one where the bot wins this trick,
 * one where it loses — computes P(match bid) for each, and weights them
 * by P(card wins the trick). The card with the highest weighted score is
 * the best play.
 *
 * When `config.useProfileSwitch` is true and the bot holds a premium bid,
 * opponents are modeled as more aggressive (DECLARED or REVEALED profile)
 * since they know the bot's target.
 *
 * Dead-bid fallback: the caller is responsible for checking whether all
 * candidates scored below {@link DEAD_BID_THRESHOLD} and re-scoring by
 * expected trick points if so.
 *
 * Implements section 7 of the internals doc (steps 7–8 deferred: disruption
 * returns null, premium evaluator stays as stub).
 *
 * @param card - The card being evaluated
 * @param observation - The bot's current view
 * @param config - Tunable bot parameters
 * @returns ScoredMove with pMatchBid and overall score, plus the resulting plan
 */
export function scoreMove(
  card: Card,
  observation: BotObservation,
  config: BotConfigV2,
  sc: ScoringConstants,
): { scoredMove: ScoredMove; plan: Plan } {
  const { myPlayerId, myHand, myBidCards, myBid, myTricksWon,
    tricksRemaining, currentTrick, knownVoids, cardsPlayed,
    premiumBid } = observation;

  const bid = myBid ?? calculateBidValue(myBidCards!);
  const need = bid - myTricksWon;

  // Step 1: determine profile
  let profile: Profile = sc.neutral;
  if (config.useProfileSwitch && premiumBid.holder === myPlayerId) {
    profile = premiumBid.type === "declare" ? sc.declared : sc.revealed;
  }

  // Step 2: build ctxNow (card still in hand) and ctxNext (card removed)
  const ctxNow = buildScoringContext(observation, sc);
  const cacheNow = new Map<string, number>();

  const rest = myHand.filter((c) => cardKey(c) !== cardKey(card));

  const nextCardsPlayed = [...cardsPlayed, card];

  const observationNext: BotObservation = {
    ...observation,
    myHand: rest,
    cardsPlayed: nextCardsPlayed,
  };
  const ctxNext = buildScoringContext(observationNext, sc);
  const cacheNext = new Map<string, number>();

  // Step 3: pTry, pForced for remaining cards from ctxNext
  const pTry = computePTry(rest, ctxNext, profile, cacheNext, knownVoids, sc);
  const pForced = computePForced(rest, ctxNext, profile, pTry, cacheNext, knownVoids, sc);

  // Step 4: Vwin (I win this trick) and Vlose (I lose this trick)
  const restKeys = rest.map(cardKey);
  const winAssignment = assignWinnersLosers(
    restKeys, need - 1, pTry, pForced, config.useDualProbability,
  );
  const loseAssignment = assignWinnersLosers(
    restKeys, need, pTry, pForced, config.useDualProbability,
  );
  const Vwin = winAssignment.pMatch;
  const Vlose = loseAssignment.pMatch;

  // Step 5: compute qv and pNow
  let qv = ctxNow.q;
  if (profile !== sc.neutral) {
    const override = Vwin >= Vlose ? profile.qTry : profile.qLose;
    if (override !== null) {
      qv = new Map<PlayerId, number>();
      for (const X of ctxNow.opps) qv.set(X, override);
    }
  }

  const { pWin: pNow } = estimateTrickOutcome(
    card, currentTrick, myPlayerId, ctxNow, qv, cacheNow, knownVoids, sc,
  );

  // Step 6: pMatchBid
  const pMatchBid = pNow * Vwin + (1 - pNow) * Vlose;

  // Step 7: disruption (deferred — returns null, score = pMatchBid)
  const pDisruptPremium: number | null = null;
  const score = pMatchBid;

  // Step 8: build plan from the more-likely branch
  const useWinBranch = pNow >= 0.5;
  const assignment = useWinBranch ? winAssignment : loseAssignment;
  const planTricksWon = myTricksWon + (useWinBranch ? 1 : 0);

  const planCards: PlanCard[] = rest.map((c) => {
    const key = cardKey(c);
    const tryVal = pTry.get(key)!;
    const forcedVal = pForced.get(key)!;
    const isWinner = assignment.winners.has(key);
    return {
      card: c,
      pTry: tryVal,
      pForced: forcedVal,
      pWin: isWinner ? tryVal : forcedVal,
      classification: classifyCard(tryVal, forcedVal, isWinner, sc),
    };
  });

  const expectedTricks = planTricksWon + planCards.reduce((sum, pc) => sum + pc.pWin, 0);
  const variance = planCards.reduce((sum, pc) => sum + pc.pWin * (1 - pc.pWin), 0);
  const trickNumber = TRICKS_PER_ROUND - tricksRemaining + 1;

  const plan: Plan = {
    bid,
    cards: planCards,
    expectedTricks,
    variance,
    trickNumber,
  };

  const scoredMove: ScoredMove = { card, score, pMatchBid, pDisruptPremium };

  return { scoredMove, plan };
}
