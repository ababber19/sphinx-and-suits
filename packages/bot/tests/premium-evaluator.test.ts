import { describe, it, expect } from "vitest";
import type { Card, Suit } from "@ninety-nine/types";
import { makePremiumCall } from "../src/premium-evaluator.js";
import type { BotObservation } from "../src/types.js";
import { EASY_CONFIG, MEDIUM_CONFIG, HARD_CONFIG } from "../src/types.js";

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

function createTestObs(overrides: Partial<BotObservation> = {}): BotObservation {
  return ({
    myPlayerId: "p1",
    myHand: [c("Ah"), c("Kh"), c("Qh"), c("Jh"), c("As"), c("Ks"), c("Qs"), c("Ad"), c("Kd")],
    trump: "hearts",
    myBid: 5,
    myTricksWon: 0,
    tricksRemaining: 9,
    knownVoids: new Map(),
    cardsPlayed: [],
    cardsRemaining: new Map([["p2", 9], ["p3", 9]]),
    highCardsOut: new Map([
      ["clubs" as Suit, []], ["hearts" as Suit, []], ["spades" as Suit, []], ["diamonds" as Suit, []],
    ]),
    opponentBids: new Map([["p2", null], ["p3", null]]),
    opponentRevealedHands: new Map([["p2", null], ["p3", null]]),
    premiumBid: { holder: null, type: null },
    cumulativeScores: { p1: 40, p2: 40, p3: 40 },
    ...overrides,
  }) as BotObservation;
}

describe("makePremiumCall", () => {
  it("easy always passes", () => {
    const obs = createTestObs();
    const result = makePremiumCall(obs, EASY_CONFIG, seededRng(42), 5.0);
    expect(result).toBe("pass");
  });

  it("medium declares when estimated tricks are close to bid", () => {
    const obs = createTestObs({ myBid: 3 });
    // gap = |3.1 - 3| = 0.1, threshold = 0.3 → declare
    const result = makePremiumCall(obs, MEDIUM_CONFIG, seededRng(42), 3.1);
    expect(result).toBe("declare");
  });

  it("medium passes when estimated tricks are far from bid", () => {
    const obs = createTestObs({ myBid: 5 });
    // gap = |1.0 - 5| = 4.0, threshold = 0.3 → pass
    const result = makePremiumCall(obs, MEDIUM_CONFIG, seededRng(42), 1.0);
    expect(result).toBe("pass");
  });

  it("medium passes when opponent already declared", () => {
    const obs = createTestObs({
      premiumBid: { holder: "p2", type: "declare" },
    });
    const result = makePremiumCall(obs, MEDIUM_CONFIG, seededRng(42), 5.0);
    expect(result).toBe("pass");
  });

  it("hard declares based on PIMC confidence >= 75%", () => {
    const obs = createTestObs();
    const result = makePremiumCall(obs, HARD_CONFIG, seededRng(42), 5.0, 0.80);
    expect(result).toBe("declare");
  });

  it("hard reveals based on PIMC confidence >= 90%", () => {
    const obs = createTestObs();
    const result = makePremiumCall(obs, HARD_CONFIG, seededRng(42), 5.0, 0.95);
    expect(result).toBe("reveal");
  });

  it("hard passes when PIMC confidence is below declare threshold", () => {
    const obs = createTestObs();
    const result = makePremiumCall(obs, HARD_CONFIG, seededRng(42), 5.0, 0.50);
    expect(result).toBe("pass");
  });

  it("adjusts PIMC threshold when trailing by 30+ points", () => {
    const obs = createTestObs({
      cumulativeScores: { p1: 10, p2: 50, p3: 40 },
    });
    // deficit=40 → riskAdj=1, declareThreshold = 0.75 - 0.05 = 0.70
    // 0.70 >= 0.70 → declare
    const result = makePremiumCall(obs, HARD_CONFIG, seededRng(42), 5.0, 0.70);
    expect(result).toBe("declare");
  });

  it("adjusts PIMC threshold when leading by 30+ points", () => {
    const obs = createTestObs({
      cumulativeScores: { p1: 80, p2: 40, p3: 40 },
    });
    // deficit=-40 → riskAdj=-1, declareThreshold = 0.75 + 0.05 = 0.80
    // 0.78 < 0.80 → pass
    const result = makePremiumCall(obs, HARD_CONFIG, seededRng(42), 5.0, 0.78);
    expect(result).toBe("pass");
  });

  it("only reveals (not declares) when opponent already declared in hard mode", () => {
    const obs = createTestObs({
      premiumBid: { holder: "p2", type: "declare" },
    });
    // 0.80 above declare but below reveal — pass since opponent declared
    const result = makePremiumCall(obs, HARD_CONFIG, seededRng(42), 5.0, 0.80);
    expect(result).toBe("pass");

    // 0.95 above reveal threshold
    const resultHigh = makePremiumCall(obs, HARD_CONFIG, seededRng(42), 5.0, 0.95);
    expect(resultHigh).toBe("reveal");
  });

  it("passes when bid is null", () => {
    const obs = createTestObs({ myBid: null });
    const result = makePremiumCall(obs, MEDIUM_CONFIG, seededRng(42), 0);
    expect(result).toBe("pass");
  });

  it("adjusts heuristic threshold based on score deficit", () => {
    const obs = createTestObs({
      myBid: 3,
      cumulativeScores: { p1: 10, p2: 50, p3: 40 },
    });
    // gap = |3.25 - 3| = 0.25
    // deficit=40 → riskAdj=1, threshold = 0.3 - 1*0.1 = 0.2
    // 0.25 > 0.2 → pass (without adjustment: 0.25 <= 0.3 → would declare)
    const result = makePremiumCall(obs, MEDIUM_CONFIG, seededRng(42), 3.25);
    expect(result).toBe("pass");
  });
});
