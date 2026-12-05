import { describe, it, expect } from "vitest";
import { determineTrump, dealCards, startDeal } from "./deal.js";
import { createGameState, seededRng } from "./test-helpers.js";
import type { DealResult } from "@ninety-nine/types";
import { CARDS_PER_HAND } from "@ninety-nine/types";

function makeDealResult(successCount: number): DealResult {
  return {
    dealNumber: 1,
    scores: [],
    successCount,
    trump: null,
    premiumBid: { holder: null, type: null },
  };
}

describe("determineTrump", () => {
  it("returns null (no trump) for the first deal", () => {
    expect(determineTrump([])).toBeNull();
  });

  it("returns diamonds when 0 players succeeded last deal", () => {
    expect(determineTrump([makeDealResult(0)])).toBe("diamonds");
  });

  it("returns spades when 1 player succeeded", () => {
    expect(determineTrump([makeDealResult(1)])).toBe("spades");
  });

  it("returns hearts when 2 players succeeded", () => {
    expect(determineTrump([makeDealResult(2)])).toBe("hearts");
  });

  it("returns clubs when 3 players succeeded", () => {
    expect(determineTrump([makeDealResult(3)])).toBe("clubs");
  });

  it("uses the most recent deal result", () => {
    expect(determineTrump([makeDealResult(0), makeDealResult(3)])).toBe("clubs");
  });
});

describe("dealCards", () => {
  it("gives each player 12 cards", () => {
    const hands = dealCards(["p1", "p2", "p3"]);
    for (const p of hands) {
      expect(p.hand).toHaveLength(CARDS_PER_HAND);
    }
  });

  it("deals all 36 unique cards across 3 players", () => {
    const hands = dealCards(["p1", "p2", "p3"]);
    const allCards = hands.flatMap((p) => p.hand);
    expect(allCards).toHaveLength(36);
    const keys = allCards.map((c) => `${c.rank}${c.suit}`);
    expect(new Set(keys).size).toBe(36);
  });

  it("produces deterministic hands with seeded RNG", () => {
    const a = dealCards(["p1", "p2", "p3"], seededRng(42));
    const b = dealCards(["p1", "p2", "p3"], seededRng(42));
    expect(a).toEqual(b);
  });

  it("initializes player state correctly", () => {
    const hands = dealCards(["p1", "p2", "p3"]);
    for (const p of hands) {
      expect(p.bidCards).toBeNull();
      expect(p.bid).toBeNull();
      expect(p.premiumCall).toBeNull();
      expect(p.tricksWon).toBe(0);
    }
  });
});

describe("startDeal", () => {
  it("creates the first deal with no trump", () => {
    const state = createGameState({ phase: "dealing" });
    const next = startDeal(state);
    expect(next.currentDeal).not.toBeNull();
    expect(next.currentDeal!.trump).toBeNull();
    expect(next.currentDeal!.dealNumber).toBe(1);
  });

  it("rotates dealer each deal", () => {
    const state = createGameState({
      phase: "dealing",
      dealHistory: [makeDealResult(1)],
    });
    const next = startDeal(state);
    expect(next.currentDeal!.dealerIndex).toBe(1);
  });

  it("sets phase to bidding", () => {
    const state = createGameState({ phase: "dealing" });
    const next = startDeal(state);
    expect(next.currentDeal!.phase).toBe("bidding");
  });

  it("sets turnIndex to player left of dealer", () => {
    const state = createGameState({ phase: "dealing" });
    const next = startDeal(state);
    expect(next.currentDeal!.turnIndex).toBe(1);
  });

  it("dealer rotation wraps past player count", () => {
    const state2 = createGameState({
      phase: "dealing",
      dealHistory: [makeDealResult(1), makeDealResult(2)],
    });
    const next2 = startDeal(state2);
    expect(next2.currentDeal!.dealerIndex).toBe(2);

    const state3 = createGameState({
      phase: "dealing",
      dealHistory: [makeDealResult(1), makeDealResult(2), makeDealResult(0)],
    });
    const next3 = startDeal(state3);
    expect(next3.currentDeal!.dealerIndex).toBe(0);
  });
});
