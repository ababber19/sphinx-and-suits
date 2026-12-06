import type { Card, BidValue, Trump } from "@ninety-nine/types";
import { CARDS_PER_HAND, BID_CARD_COUNT } from "@ninety-nine/types";
import { calculateBidValue } from "@ninety-nine/game-engine";
import { estimateTricks } from "./hand-evaluator.js";
import type { BotConfig } from "./types.js";

/** One evaluated discard option: the 3 bid cards, resulting bid, remaining playing hand, and how well the hand strength matches the bid. */
export interface BidCandidate {
  bidCards: [Card, Card, Card];
  bidValue: BidValue;
  playingHand: Card[];
  estimatedTricks: number;
  score: number;
}

/** Evaluates discard options and returns the one whose bid value best matches the playing hand's estimated trick count. Easy samples ~50 discards; Medium/Hard evaluate all 220. */
export function selectBidCards(
  hand: Card[],
  trump: Trump,
  config: BotConfig,
  rng: () => number,
): { bidCards: [Card, Card, Card]; expectedTricks: number } {
  const simplified = !config.useFullEvaluator;
  const candidates = generateCandidates(hand, trump, simplified, config.discardSampleSize, rng);

  if (candidates.length === 0) {
    return { bidCards: [hand[0], hand[1], hand[2]] as [Card, Card, Card], expectedTricks: 0 };
  }

  candidates.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return b.estimatedTricks - a.estimatedTricks;
  });

  const best = candidates[0];
  return { bidCards: best.bidCards, expectedTricks: best.estimatedTricks };
}

/** Generates discard combinations (all or sampled), evaluates each by computing bid value and hand strength, and scores by gap. */
function generateCandidates(
  hand: Card[],
  trump: Trump,
  simplified: boolean,
  sampleSize: number,
  rng: () => number,
): BidCandidate[] {
  const n = hand.length;
  if (n !== CARDS_PER_HAND) return [];

  const allCombos = enumerateCombinations(n, BID_CARD_COUNT);
  let combos: number[][];

  if (sampleSize >= allCombos.length) {
    combos = allCombos;
  } else {
    combos = sampleCombinations(allCombos, sampleSize, rng);
  }

  const candidates: BidCandidate[] = [];
  for (const indices of combos) {
    const bidCards = indices.map((i) => hand[i]) as [Card, Card, Card];
    const bidValue = calculateBidValue(bidCards);
    const playingHand = hand.filter((_, i) => !indices.includes(i));
    const estimatedTricks = estimateTricks(playingHand, trump, simplified);
    const score = -Math.abs(estimatedTricks - bidValue);
    candidates.push({ bidCards, bidValue, playingHand, estimatedTricks, score });
  }

  return candidates;
}

/** Generates all C(n, k) index combinations via recursive enumeration. */
function enumerateCombinations(n: number, k: number): number[][] {
  const result: number[][] = [];
  const combo: number[] = [];

  function recurse(start: number): void {
    if (combo.length === k) {
      result.push([...combo]);
      return;
    }
    for (let i = start; i < n; i++) {
      combo.push(i);
      recurse(i + 1);
      combo.pop();
    }
  }

  recurse(0);
  return result;
}

/** Randomly samples `count` combinations from the full set via Fisher-Yates shuffle. */
function sampleCombinations(
  all: number[][],
  count: number,
  rng: () => number,
): number[][] {
  const shuffled = [...all];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  return shuffled.slice(0, count);
}

export { generateCandidates as _generateCandidates };
