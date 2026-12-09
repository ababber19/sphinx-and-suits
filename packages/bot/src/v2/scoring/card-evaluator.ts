/**
 * Per-card evaluation: pTry, pForced, and optimal winner/loser assignment.
 *
 * {@link computePTry} answers "if I try to win with this card, what's my
 * probability of success?" {@link computePForced} answers "if I try to lose,
 * what's the probability I'm forced to win anyway?"
 *
 * {@link assignWinnersLosers} then searches all 2^n subsets of the hand to
 * find the assignment (which cards to win with, which to lose) that maximizes
 * P(exactly matching the bid).
 *
 * Implements sections 1, 2, and 3 of the internals doc.
 *
 * @module
 */
import type { Card, Suit, PlayerId } from "@ninety-nine/types";
import { cardKey, rankIndex } from "@ninety-nine/game-engine";
import type { ScoringContext, Profile, Assignment, ScoringConstants } from "./types.js";
import { poissonBinomialDP, suitOut, pWin } from "./primitives.js";
import type { PWinResult } from "./primitives.js";

/**
 * Computes pTry for every card in the hand — P(card wins a trick if the
 * seat tries to win with it).
 *
 * Two-pass algorithm:
 * - Pass 1: "quick winners" at natural timing (highest in suit plays first).
 *   These establish the lead and serve as entries for other suits.
 * - Pass 2: for each card, find the best timing t over the range [a, a+b]
 *   (a = higher cards in suit, b = lower cards), charging ENTRY for each
 *   round the bot doesn't win. Adds ruff route for trump cards.
 *
 * @param hand - The cards to evaluate
 * @param ctx - The scoring context (card-location model)
 * @param profile - Adversary profile (how opponents behave toward this seat)
 * @param cache - Mutable cache for stay/voidThen
 * @param knownVoids - Known opponent voids
 * @returns Map from card key to pTry value
 */
export function computePTry(
  hand: Card[],
  ctx: ScoringContext,
  profile: Profile,
  cache: Map<string, number>,
  knownVoids: Map<PlayerId, Set<Suit>>,
  constants: ScoringConstants,
): Map<string, number> {
  const qt = buildQVec(ctx, profile, "try");
  const result = new Map<string, number>();

  // Group hand cards by suit, sorted high to low within each suit
  const bySuit = groupBySuit(hand);

  // --- Pass 1: quick winners (each card at its natural timing position) ---
  const quick = new Map<string, number>();
  for (const [, cards] of bySuit) {
    for (let a = 0; a < cards.length; a++) {
      const c = cards[a];
      quick.set(cardKey(c), pWin(ctx, c, a, qt, cache, knownVoids, constants).win);
    }
  }

  // --- Ruff chances (trump deals only) ---
  let E = 0;
  if (ctx.trump !== null) {
    for (const [suit, cards] of bySuit) {
      if (suit === ctx.trump) continue;
      const len = cards.length;
      const ruffIdx = Math.min(len, constants.ruffChances.length - 1);
      const outCount = suitOut(ctx, suit).length;
      E += constants.ruffChances[ruffIdx] * Math.min(1, outCount / constants.ruffSuitNorm);
    }
  }

  // --- Pass 2: best timing + ruff route ---
  for (const [suit, cards] of bySuit) {
    const n = cards.length;

    // Sum of quick winners in OTHER suits (used to compute ENTRY)
    let otherQuickSum = 0;
    for (const [s, cs] of bySuit) {
      if (s === suit) continue;
      for (const c of cs) otherQuickSum += quick.get(cardKey(c))!;
    }
    const entry = Math.min(constants.entryMax, constants.entryBase + constants.entryPerWinner * otherQuickSum);

    let free = 0;
    for (let idx = 0; idx < n; idx++) {
      const c = cards[idx];
      const a = idx;         // my cards above c in this suit
      const b = n - 1 - idx; // my cards below c in this suit

      // Find best timing t in [a, a+b]: maximize pWin * ENTRY^(cost)
      // where cost = max(0, t - free) (rounds I don't win cost an entry)
      let bestLed = 0;
      for (let t = a; t <= a + b; t++) {
        const w = pWin(ctx, c, t, qt, cache, knownVoids, constants).win;
        const cost = Math.max(0, t - free);
        bestLed = Math.max(bestLed, w * Math.pow(entry, cost));
      }

      // Ruff route: trump cards can also win by ruffing a side suit
      let ruff = 0;
      if (suit === ctx.trump) {
        const iLow = n - 1 - idx; // 0 for my lowest trump
        ruff = Math.max(0, Math.min(1, E - iLow)) * constants.ruffSuccess;
      }

      const pTry = Math.max(bestLed, ruff);
      result.set(cardKey(c), pTry);
      free += pTry;
    }
  }

  return result;
}

/**
 * Computes pForced for every card in the hand — P(card wins a trick although
 * the seat tries to lose it).
 *
 * Differs from pTry in three ways:
 * 1. Chooses the timing that minimizes instead of maximizes.
 * 2. The "dry" case (both opponents void) only forces a win if stuck on lead
 *    (controlled by the profile's endplay rate; always 1 for trumps).
 * 3. Can duck under a higher card if one is live.
 *
 * Always ≤ pTry (clamped).
 *
 * Implements section 2 of the internals doc.
 *
 * @param hand - The cards to evaluate
 * @param ctx - The scoring context
 * @param profile - Adversary profile
 * @param pTryMap - Previously computed pTry values (for the min clamp)
 * @param cache - Mutable cache for stay/voidThen
 * @param knownVoids - Known opponent voids
 * @returns Map from card key to pForced value
 */
export function computePForced(
  hand: Card[],
  ctx: ScoringContext,
  profile: Profile,
  pTryMap: Map<string, number>,
  cache: Map<string, number>,
  knownVoids: Map<PlayerId, Set<Suit>>,
  constants: ScoringConstants,
): Map<string, number> {
  const ql = buildQVec(ctx, profile, "lose");
  const result = new Map<string, number>();

  const bySuit = groupBySuit(hand);

  for (const [suit, cards] of bySuit) {
    const n = cards.length;

    for (let idx = 0; idx < n; idx++) {
      const c = cards[idx];
      const a = idx;
      const b = n - 1 - idx;

      // Endplay rate: 1 for trumps (can't discard a trump on another suit),
      // otherwise the profile's endplay rate
      const ep = suit === ctx.trump ? 1 : profile.endplay;

      // Find minimum forcedAt over timing range [a, a+b]
      // forcedAt(t) = (w.win - w.dry) + w.dry * ep
      //   first term: someone can follow suit, card wins as pWin says
      //   second term: both opponents void, only forced if stuck on lead
      let minBase = Infinity;
      for (let t = a; t <= a + b; t++) {
        const w: PWinResult = pWin(ctx, c, t, ql, cache, knownVoids, constants);
        const forced = (w.win - w.dry) + w.dry * ep;
        minBase = Math.min(minBase, forced);
      }

      // noDuck: chance I never get to play this card under a higher one.
      // Each higher card that is live gives me (b+1) rounds to catch it.
      const higher = suitOut(ctx, suit).filter((u) =>
        rankIndex(u.rank) < rankIndex(c.rank),
      );
      let noDuck = 1;
      for (const u of higher) {
        const pLive = sumProbAcrossOpponents(ctx, u);
        noDuck *= 1 - pLive * (1 - Math.pow(1 - profile.underplayRate, b + 1));
      }

      const pForced = Math.min(pTryMap.get(cardKey(c))!, noDuck * minBase);
      result.set(cardKey(c), pForced);
    }
  }

  return result;
}

/**
 * Finds the optimal winner/loser assignment that maximizes P(exactly `need`
 * tricks).
 *
 * When `useDualProbability` is true (default), searches all 2^n subsets of
 * the hand (n ≤ 9, so ≤ 512). For each subset W (the "winners"), substitutes
 * pTry for cards in W and pForced for the rest, runs poissonBinomialDP, and
 * keeps the assignment that maximizes P[need]. Ties broken by |W| closest
 * to need.
 *
 * When false (A/B baseline), skips the search — runs poissonBinomialDP once
 * with pTry for all cards, all designated as winners.
 *
 * Also classifies each card as guaranteed_win, guaranteed_loss, planned_win,
 * or planned_loss based on thresholds and assignment.
 *
 * Implements section 3 of the internals doc.
 *
 * @param cards - The cards in hand (as card keys)
 * @param need - Tricks still needed (bid - tricksWon)
 * @param pTry - Map from card key to pTry
 * @param pForced - Map from card key to pForced
 * @param useDualProbability - Whether to run the full subset search
 * @returns The optimal assignment with pMatch, winner set, and PMF
 */
export function assignWinnersLosers(
  cards: string[],
  need: number,
  pTry: Map<string, number>,
  pForced: Map<string, number>,
  useDualProbability: boolean,
): Assignment {
  const n = cards.length;

  // Edge case: impossible need
  if (need < 0 || need > n) {
    return { pMatch: 0, winners: new Set(), pmf: new Array(n + 1).fill(0) };
  }

  if (!useDualProbability) {
    // A/B baseline: use pTry for all cards, all are "winners"
    const probs = cards.map((k) => pTry.get(k)!);
    const pmf = poissonBinomialDP(probs);
    return { pMatch: pmf[need], winners: new Set(cards), pmf };
  }

  // Full subset search: try all 2^n assignments
  let bestPMatch = -1;
  let bestTiebreak = Infinity;
  let bestWinners = new Set<string>();
  let bestPmf: number[] = [];

  const totalSubsets = 1 << n;
  for (let mask = 0; mask < totalSubsets; mask++) {
    const probs: number[] = [];
    const winners = new Set<string>();

    for (let i = 0; i < n; i++) {
      const k = cards[i];
      if (mask & (1 << i)) {
        probs.push(pTry.get(k)!);
        winners.add(k);
      } else {
        probs.push(pForced.get(k)!);
      }
    }

    const pmf = poissonBinomialDP(probs);
    const pMatch = pmf[need];
    const tiebreak = Math.abs(winners.size - need);

    if (pMatch > bestPMatch || (pMatch === bestPMatch && tiebreak < bestTiebreak)) {
      bestPMatch = pMatch;
      bestTiebreak = tiebreak;
      bestWinners = winners;
      bestPmf = pmf;
    }
  }

  return { pMatch: bestPMatch, winners: bestWinners, pmf: bestPmf };
}

/**
 * Classifies a card based on its pTry, pForced, and whether it's a designated
 * winner.
 *
 * @param pTryVal - The card's pTry value
 * @param pForcedVal - The card's pForced value
 * @param isWinner - Whether the card is in the winner set
 */
export function classifyCard(
  pTryVal: number,
  pForcedVal: number,
  isWinner: boolean,
  constants: ScoringConstants,
): "guaranteed_win" | "planned_win" | "planned_loss" | "guaranteed_loss" {
  if (pForcedVal >= constants.guaranteedWinT) return "guaranteed_win";
  if (pTryVal <= constants.guaranteedLossT) return "guaranteed_loss";
  return isWinner ? "planned_win" : "planned_loss";
}

// --- Internal helpers ---

/**
 * Groups hand cards by suit, sorted high to low (Ace first) within each suit.
 */
function groupBySuit(hand: Card[]): Map<Suit, Card[]> {
  const map = new Map<Suit, Card[]>();
  for (const c of hand) {
    if (!map.has(c.suit)) map.set(c.suit, []);
    map.get(c.suit)!.push(c);
  }
  for (const [, cards] of map) {
    cards.sort((a, b) => rankIndex(a.rank) - rankIndex(b.rank));
  }
  return map;
}

/**
 * Builds the q vector for a given profile and kind (try or lose).
 *
 * For NEUTRAL profile (qTry/qLose are null), uses ctx.q directly.
 * For DECLARED/REVEALED, overrides all opponents to the profile's
 * qTry or qLose value.
 *
 * @param ctx - The scoring context
 * @param profile - The adversary profile
 * @param kind - "try" uses qTry, "lose" uses qLose
 */
function buildQVec(
  ctx: ScoringContext,
  profile: Profile,
  kind: "try" | "lose",
): Map<PlayerId, number> {
  const override = kind === "try" ? profile.qTry : profile.qLose;
  if (override === null) return ctx.q;
  const qv = new Map<PlayerId, number>();
  for (const X of ctx.opps) {
    qv.set(X, override);
  }
  return qv;
}

/**
 * Sums P(card is in X's hand) across all opponents.
 * Used by computePForced to determine how likely a higher card is live.
 */
function sumProbAcrossOpponents(ctx: ScoringContext, card: Card): number {
  const key = cardKey(card);
  let sum = 0;
  for (const X of ctx.opps) {
    sum += ctx.p.get(X)!.get(key) ?? 0;
  }
  return sum;
}
