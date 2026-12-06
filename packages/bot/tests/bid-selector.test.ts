import { describe, it, expect } from "vitest";
import type { Card } from "@ninety-nine/types";
import { calculateBidValue } from "@ninety-nine/game-engine";
import { selectBidCards, _generateCandidates } from "../src/bid-selector.js";

function c(notation: string): Card {
  const suitMap: Record<string, Card["suit"]> = {
    c: "clubs", h: "hearts", s: "spades", d: "diamonds",
  };
  const rankMap: Record<string, Card["rank"]> = {
    A: "A", K: "K", Q: "Q", J: "J", T: "10", "10": "10", "9": "9", "8": "8", "7": "7", "6": "6",
  };
  const suitChar = notation[notation.length - 1];
  const rankStr = notation.slice(0, -1);
  return { suit: suitMap[suitChar], rank: rankMap[rankStr] };
}

function seededRng(seed: number): () => number {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const MEDIUM_CONFIG_PARTIAL = {
  difficulty: "medium" as const,
  discardSampleSize: 220,
  useFullEvaluator: true,
  pimcBidRefinement: false,
  pimcBidTopCandidates: 0,
  pimcBidSamplesPerCandidate: 0,
  usePimc: false,
  pimcSamples: 0,
  pimcEarlyStopThreshold: 0,
  pimcEarlyStopMinSamples: 0,
  useVoidTracking: true,
  useOpponentBidAwareness: true,
  useCardCounting: true,
  randomDowngradeRate: 0,
  premiumBidsEnabled: true,
  declareThreshold: 0.3,
  revealThreshold: Infinity,
};

const EASY_CONFIG_PARTIAL = {
  ...MEDIUM_CONFIG_PARTIAL,
  difficulty: "easy" as const,
  discardSampleSize: 50,
  useFullEvaluator: false,
};

describe("selectBidCards", () => {
  it("selects a valid bid from a 12-card hand", () => {
    const hand = [
      c("Ah"), c("Kh"), c("Qh"), c("Jh"),
      c("As"), c("Ks"), c("Qs"),
      c("Ad"), c("Kd"), c("Qd"),
      c("Ac"), c("Kc"),
    ];
    const rng = seededRng(42);
    const result = selectBidCards(hand, "hearts", MEDIUM_CONFIG_PARTIAL, rng);

    expect(result.bidCards).toHaveLength(3);
    expect(result.expectedTricks).toBeGreaterThan(0);

    // Verify bid cards are from the hand
    for (const bc of result.bidCards) {
      expect(hand.some((h) => h.suit === bc.suit && h.rank === bc.rank)).toBe(true);
    }

    // Verify no duplicates in bid cards
    const keys = result.bidCards.map((bc) => `${bc.rank}-${bc.suit}`);
    expect(new Set(keys).size).toBe(3);
  });

  it("produces a reasonable bid value for a strong trump hand", () => {
    // Strong hearts hand — should bid high and keep hearts
    const hand = [
      c("Ah"), c("Kh"), c("Qh"), c("Jh"), c("Th"),
      c("As"), c("Ks"),
      c("Ad"), c("Kd"),
      c("6c"), c("7c"), c("8c"),
    ];
    const rng = seededRng(42);
    const result = selectBidCards(hand, "hearts", MEDIUM_CONFIG_PARTIAL, rng);

    const bidValue = calculateBidValue(result.bidCards);
    // Bot picks the bid that best matches its estimated tricks — expect a reasonable mid-to-high bid
    expect(bidValue).toBeGreaterThanOrEqual(3);
    expect(bidValue).toBeLessThanOrEqual(9);
  });

  it("easy evaluates fewer discards than medium", () => {
    const hand = [
      c("Ah"), c("Kh"), c("Qh"), c("Jh"),
      c("As"), c("Ks"), c("Qs"),
      c("Ad"), c("Kd"), c("Qd"),
      c("Ac"), c("Kc"),
    ];
    const rng1 = seededRng(42);
    const easyCandidates = _generateCandidates(hand, "hearts", true, 50, rng1);

    const rng2 = seededRng(42);
    const mediumCandidates = _generateCandidates(hand, "hearts", false, 220, rng2);

    expect(easyCandidates.length).toBeLessThanOrEqual(50);
    expect(mediumCandidates.length).toBe(220);
  });

  it("generates exactly C(12,3) = 220 candidates when evaluating all", () => {
    const hand = [
      c("Ah"), c("Kh"), c("Qh"), c("Jh"),
      c("As"), c("Ks"), c("Qs"),
      c("Ad"), c("Kd"), c("Qd"),
      c("Ac"), c("Kc"),
    ];
    const rng = seededRng(42);
    const candidates = _generateCandidates(hand, "hearts", false, 220, rng);
    expect(candidates.length).toBe(220);
  });

  it("is deterministic with seeded RNG", () => {
    const hand = [
      c("Ah"), c("Kh"), c("Qh"), c("Jh"),
      c("As"), c("Ks"), c("Qs"),
      c("Ad"), c("Kd"), c("Qd"),
      c("Ac"), c("Kc"),
    ];
    const result1 = selectBidCards(hand, "hearts", MEDIUM_CONFIG_PARTIAL, seededRng(42));
    const result2 = selectBidCards(hand, "hearts", MEDIUM_CONFIG_PARTIAL, seededRng(42));

    expect(result1.bidCards).toEqual(result2.bidCards);
    expect(result1.expectedTricks).toBe(result2.expectedTricks);
  });

  it("easy is deterministic with same seed", () => {
    const hand = [
      c("Ah"), c("Kh"), c("Qh"), c("Jh"),
      c("As"), c("Ks"), c("Qs"),
      c("Ad"), c("Kd"), c("Qd"),
      c("Ac"), c("Kc"),
    ];
    // Easy is still deterministic with the same seed
    const result1 = selectBidCards(hand, "hearts", EASY_CONFIG_PARTIAL, seededRng(42));
    const result2 = selectBidCards(hand, "hearts", EASY_CONFIG_PARTIAL, seededRng(42));
    expect(result1.bidCards).toEqual(result2.bidCards);
  });

  it("breaks ties by higher estimatedTricks", () => {
    // Two discards both score 0 (perfect match) but with different estimatedTricks:
    //   Discard [Ah, Qd, 6s] → bid=3, est=3.0, score=-|3.0-3|=0
    //   Discard [Ah, Ad, Kd] → bid=2, est=2.0, score=-|2.0-2|=0
    // Tiebreak should pick est=3.0 (the stronger playing hand).
    const hand = [
      c("Ah"), c("Kh"), c("Qs"), c("Js"),
      c("Ad"), c("Kd"), c("Qd"),
      c("9c"), c("8c"), c("7c"), c("6c"), c("6s"),
    ];
    const rng = seededRng(42);
    const result = selectBidCards(hand, "hearts", MEDIUM_CONFIG_PARTIAL, rng);

    expect(result.expectedTricks).toBeCloseTo(3.0, 1);
    const bidValue = calculateBidValue(result.bidCards);
    expect(bidValue).toBe(3);
  });

  it("returns fallback when hand size is wrong", () => {
    const hand = [c("Ah"), c("Kh"), c("Qh")];
    const rng = seededRng(42);
    const result = selectBidCards(hand, "hearts", MEDIUM_CONFIG_PARTIAL, rng);
    expect(result.bidCards).toEqual([hand[0], hand[1], hand[2]]);
    expect(result.expectedTricks).toBe(0);
  });

  it("handles no-trump (null) correctly", () => {
    const hand = [
      c("Ah"), c("Kh"), c("Qh"),
      c("As"), c("Ks"), c("Qs"),
      c("Ad"), c("Kd"), c("Qd"),
      c("Ac"), c("Kc"), c("Qc"),
    ];
    const rng = seededRng(42);
    const result = selectBidCards(hand, null, MEDIUM_CONFIG_PARTIAL, rng);
    expect(result.bidCards).toHaveLength(3);
    expect(result.expectedTricks).toBeGreaterThan(0);
  });
});
