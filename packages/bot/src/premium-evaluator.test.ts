import { describe, it, expect } from "vitest";
import type { Card, PlayerView } from "@ninety-nine/types";
import { makePremiumCall } from "./premium-evaluator.js";
import type { BotObservation } from "./types.js";
import { EASY_CONFIG, MEDIUM_CONFIG, HARD_CONFIG } from "./types.js";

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

function createTestView(overrides: Partial<PlayerView> = {}): PlayerView {
  return {
    playerId: "p1",
    hand: [c("Ah"), c("Kh"), c("Qh"), c("Jh"), c("As"), c("Ks"), c("Qs"), c("Ad"), c("Kd")],
    bidCards: [c("Ac"), c("Kc"), c("Qc")],
    bid: 5,
    premiumCall: null,
    opponents: [
      { playerId: "p2", name: "Bot 2", isBot: true, cardCount: 9, bidCards: null, bid: null, hand: null, premiumCall: null, tricksWon: 0 },
      { playerId: "p3", name: "Bot 3", isBot: true, cardCount: 9, bidCards: null, bid: null, hand: null, premiumCall: null, tricksWon: 0 },
    ],
    currentTrick: null,
    completedTricks: [],
    trump: "hearts",
    phase: "premiumBidding",
    roundNumber: 2,
    dealerIndex: 0,
    turnIndex: 0,
    isMyTurn: true,
    legalMoves: null,
    premiumBid: { holder: null, type: null },
    cumulativeScores: { p1: 40, p2: 40, p3: 40 },
    roundHistory: [],
    config: { modeConfig: { mode: "firstTo100" }, variants: {}, playerCount: 3 },
    winnerId: null,
    isTiebreaker: false,
    ...overrides,
  };
}

function createTestObs(overrides: Partial<BotObservation> = {}): BotObservation {
  return {
    myHand: [c("Ah"), c("Kh"), c("Qh"), c("Jh"), c("As"), c("Ks"), c("Qs"), c("Ad"), c("Kd")],
    trump: "hearts",
    myBid: 5,
    myTricksWon: 0,
    tricksRemaining: 9,
    knownVoids: new Map(),
    cardsPlayed: [],
    cardsRemaining: new Map([["p2", 9], ["p3", 9]]),
    highCardsOut: new Map(),
    opponentBids: new Map([["p2", null], ["p3", null]]),
    opponentRevealedHands: new Map([["p2", null], ["p3", null]]),
    ...overrides,
  };
}

describe("makePremiumCall", () => {
  it("easy always passes", () => {
    const view = createTestView();
    const obs = createTestObs();
    const result = makePremiumCall(view, obs, EASY_CONFIG, seededRng(42));
    expect(result).toBe("pass");
  });

  it("medium declares when estimated tricks are close to bid", () => {
    // Hand: trump A,K,Q (2.30) + Ks (0.6) + singleton clubs (+0.2) = 3.10 → gap 0.1 from bid 3
    const hand = [c("Ah"), c("Kh"), c("Qh"), c("Ks"), c("9s"), c("8s"), c("7d"), c("6d"), c("6c")];
    const view = createTestView({ hand, bid: 3 });
    const obs = createTestObs({ myHand: hand, myBid: 3 });
    const result = makePremiumCall(view, obs, MEDIUM_CONFIG, seededRng(42));
    expect(result).toBe("declare");
  });

  it("medium passes when estimated tricks are far from bid", () => {
    // Weak hand, bid of 5
    const weakHand = [c("6h"), c("7h"), c("8s"), c("6s"), c("7d"), c("6d"), c("9c"), c("8c"), c("7c")];
    const view = createTestView({ hand: weakHand, bid: 5 });
    const obs = createTestObs({ myHand: weakHand, myBid: 5 });
    const result = makePremiumCall(view, obs, MEDIUM_CONFIG, seededRng(42));
    expect(result).toBe("pass");
  });

  it("medium passes when opponent already declared", () => {
    const view = createTestView({
      premiumBid: { holder: "p2", type: "declare" },
    });
    const obs = createTestObs();
    const result = makePremiumCall(view, obs, MEDIUM_CONFIG, seededRng(42));
    expect(result).toBe("pass");
  });

  it("hard declares based on PIMC confidence >= 75%", () => {
    const view = createTestView();
    const obs = createTestObs();
    const result = makePremiumCall(view, obs, HARD_CONFIG, seededRng(42), 0.80);
    expect(result).toBe("declare");
  });

  it("hard reveals based on PIMC confidence >= 90%", () => {
    const view = createTestView();
    const obs = createTestObs();
    const result = makePremiumCall(view, obs, HARD_CONFIG, seededRng(42), 0.95);
    expect(result).toBe("reveal");
  });

  it("hard passes when PIMC confidence is below declare threshold", () => {
    const view = createTestView();
    const obs = createTestObs();
    const result = makePremiumCall(view, obs, HARD_CONFIG, seededRng(42), 0.50);
    expect(result).toBe("pass");
  });

  it("adjusts threshold when trailing by 30+ points", () => {
    const view = createTestView({
      cumulativeScores: { p1: 10, p2: 50, p3: 40 },
    });
    const obs = createTestObs();
    // 0.70 is below normal 0.75 threshold, but trailing by 40 lowers it
    const result = makePremiumCall(view, obs, HARD_CONFIG, seededRng(42), 0.70);
    expect(result).toBe("declare");
  });

  it("raises threshold when leading by 30+ points", () => {
    const view = createTestView({
      cumulativeScores: { p1: 80, p2: 40, p3: 40 },
    });
    const obs = createTestObs();
    // 0.78 is above normal 0.75 but leading raises to 0.80
    const result = makePremiumCall(view, obs, HARD_CONFIG, seededRng(42), 0.78);
    expect(result).toBe("pass");
  });

  it("only reveals (not declares) when opponent already declared in hard mode", () => {
    const view = createTestView({
      premiumBid: { holder: "p2", type: "declare" },
    });
    const obs = createTestObs();
    // 0.80 is above declare threshold but below reveal — should pass since opponent declared
    const result = makePremiumCall(view, obs, HARD_CONFIG, seededRng(42), 0.80);
    expect(result).toBe("pass");

    // 0.95 is above reveal threshold
    const resultHigh = makePremiumCall(view, obs, HARD_CONFIG, seededRng(42), 0.95);
    expect(resultHigh).toBe("reveal");
  });

  it("passes when bid is null", () => {
    const view = createTestView({ bid: null });
    const obs = createTestObs({ myBid: null });
    const result = makePremiumCall(view, obs, MEDIUM_CONFIG, seededRng(42));
    expect(result).toBe("pass");
  });
});
