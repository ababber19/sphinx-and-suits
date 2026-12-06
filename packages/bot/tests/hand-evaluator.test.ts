import { describe, it, expect } from "vitest";
import type { Card } from "@ninety-nine/types";
import { estimateTricks } from "../src/hand-evaluator.js";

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

describe("estimateTricks (simplified)", () => {
  it("values high cards in non-trump suits", () => {
    const hand = [c("Ah"), c("Kh"), c("Qh"), c("Jh"), c("9h"), c("8h"), c("7h"), c("6h"), c("6d")];
    const result = estimateTricks(hand, "spades", true);
    // A=0.9, K=0.6, Q=0.3, J=0.1, rest=0 → 1.9
    expect(result).toBeCloseTo(1.9, 1);
  });

  it("values trump cards with trump values", () => {
    const hand = [c("Ah"), c("Kh"), c("Qh"), c("Jh"), c("Th"), c("9h"), c("8h"), c("7h"), c("6h")];
    const result = estimateTricks(hand, "hearts", true);
    // 0.95 + 0.80 + 0.55 + 0.35 + 0.20 + 0.15 + 0.10 + 0.05 + 0.03 = 3.18
    expect(result).toBeCloseTo(3.18, 1);
  });

  it("handles no-trump (null) with only non-trump values", () => {
    const hand = [c("As"), c("Ks"), c("Qd"), c("Jc"), c("9h"), c("8d"), c("7c"), c("6s"), c("6d")];
    const result = estimateTricks(hand, null, true);
    // A=0.9 + K=0.6 + Q=0.3 + J=0.1 = 1.9
    expect(result).toBeCloseTo(1.9, 1);
  });

  it("low cards score zero", () => {
    const hand = [c("9h"), c("8h"), c("7h"), c("6h"), c("9s"), c("8s"), c("7s"), c("6s"), c("9d")];
    const result = estimateTricks(hand, "clubs", true);
    expect(result).toBe(0);
  });
});

describe("estimateTricks (full)", () => {
  it("adds distribution bonuses for voids", () => {
    // void in diamonds, holding trumps — compare full vs simplified to see distribution bonus
    const hand = [c("Ah"), c("Kh"), c("Qh"), c("Jh"), c("As"), c("Ks"), c("Ac"), c("Kc"), c("Qc")];
    const full = estimateTricks(hand, "hearts", false);
    const simplified = estimateTricks(hand, "hearts", true);
    // Full should be higher: void diamonds (+0.5) + long trump 4 (+0.3) = +0.8
    expect(full - simplified).toBeCloseTo(0.8, 1);
  });

  it("adds bonus for singleton non-trump", () => {
    // 3 trump, 3 spades, 2 clubs, 1 diamond (singleton)
    const hand = [c("Ah"), c("Kh"), c("Qh"), c("As"), c("Ks"), c("Qs"), c("Ac"), c("Kc"), c("6d")];
    const full = estimateTricks(hand, "hearts", false);
    const simplified = estimateTricks(hand, "hearts", true);
    expect(full - simplified).toBeCloseTo(0.2, 1);
  });

  it("void gives no bonus when hand has no trumps", () => {
    // trump=diamonds, hand has 0 diamonds (no trumps) and is void in clubs
    // 5 spades, 4 hearts, 0 clubs, 0 diamonds
    const hand = [c("As"), c("Ks"), c("Qs"), c("Js"), c("Ts"), c("Ah"), c("Kh"), c("Qh"), c("Jh")];
    const full = estimateTricks(hand, "diamonds", false);
    const simplified = estimateTricks(hand, "diamonds", true);
    // spades 5 → +0.6, hearts 4 → +0.3, clubs void but trumpCount=0 → no bonus
    // If void bonus applied, delta would be 0.9 + 0.5 = 1.4
    expect(full - simplified).toBeCloseTo(0.9, 1);
  });

  it("adds bonus for long non-trump suit (4 cards)", () => {
    const hand = [c("Ah"), c("Kh"), c("As"), c("Ks"), c("Qs"), c("Js"), c("Ac"), c("Kc"), c("Qc")];
    const result = estimateTricks(hand, "hearts", false);
    const simplified = estimateTricks(hand, "hearts", true);
    expect(result).toBeGreaterThan(simplified);
  });

  it("adds larger bonus for long non-trump suit (5+ cards)", () => {
    // 5 spades, 2 hearts (trump), 2 clubs, 0 diamonds
    const hand5 = [c("As"), c("Ks"), c("Qs"), c("Js"), c("9s"), c("Ah"), c("Kh"), c("Ac"), c("Kc")];
    // 4 spades, 2 hearts (trump), 2 clubs, 1 diamond
    const hand4 = [c("As"), c("Ks"), c("Qs"), c("Js"), c("Ah"), c("Kh"), c("Ac"), c("Kc"), c("6d")];
    const result5 = estimateTricks(hand5, "hearts", false);
    const result4 = estimateTricks(hand4, "hearts", false);
    // 5-card suit gets +0.6 vs 4-card suit's +0.3, and 9s adds 0 card value,
    // but hand5 gains a diamond void (+0.5) and loses the singleton (+0.2),
    // so hand5's distribution is higher overall
    expect(result5).toBeGreaterThan(result4);
  });

  it("adds bonus for long trump (4+ trumps)", () => {
    const hand = [c("Ah"), c("Kh"), c("Qh"), c("Jh"), c("As"), c("Ks"), c("Ac"), c("Kc"), c("Ad")];
    const result = estimateTricks(hand, "hearts", false);
    // 4 trumps → +0.3 for the 4th trump
    const hand3 = [c("Ah"), c("Kh"), c("Qh"), c("9d"), c("As"), c("Ks"), c("Ac"), c("Kc"), c("Ad")];
    const result3 = estimateTricks(hand3, "hearts", false);
    expect(result).toBeGreaterThan(result3);
  });

  it("strong hand with trump A,K,Q + side aces estimates ~5 tricks", () => {
    const hand = [c("Ah"), c("Kh"), c("Qh"), c("As"), c("Ad"), c("9s"), c("8s"), c("7c"), c("6c")];
    const result = estimateTricks(hand, "hearts", false);
    // Trump: A=0.95+K=0.80+Q=0.55 = 2.30, Side: As=0.9+Ad=0.9 = 1.80
    // Distribution: void clubs with trumps = no (we have clubs), singleton? Let's count:
    // hearts: 3, spades: 3, diamonds: 1 (+0.2), clubs: 2
    // Total: ~4.3 (heuristic, it's an estimate)
    expect(result).toBeGreaterThan(3.5);
    expect(result).toBeLessThan(6.0);
  });

  it("weak hand estimates low tricks", () => {
    const hand = [c("6h"), c("7h"), c("8s"), c("6s"), c("7d"), c("6d"), c("9c"), c("8c"), c("7c")];
    const result = estimateTricks(hand, "hearts", false);
    expect(result).toBeLessThan(1.5);
  });

  it("no-trump mode skips distribution bonuses", () => {
    const hand = [c("Ah"), c("Kh"), c("Qh"), c("As"), c("Ks"), c("Ac"), c("Kc"), c("6d"), c("7d")];
    const result = estimateTricks(hand, null, false);
    // No trump bonuses, no distribution bonuses (void/singleton trumping)
    // A=0.9*3 + K=0.6*3 + Q=0.3 = 4.8
    expect(result).toBeCloseTo(4.8, 1);
  });
});
