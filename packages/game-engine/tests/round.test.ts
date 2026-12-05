import { describe, it, expect } from "vitest";
import { determineTrump, dealCards, startRound } from "../src/round.js";
import { createGameState, seededRng } from "./test-helpers.js";
import type { RoundResult } from "@ninety-nine/types";
import { CARDS_PER_HAND } from "@ninety-nine/types";

function makeRoundResult(successCount: number): RoundResult {
  return {
    roundNumber: 1,
    scores: [],
    successCount,
    trump: null,
    premiumBid: { holder: null, type: null },
    tricks: [],
  };
}

describe("determineTrump", () => {
  it("returns null (no trump) for the first deal", () => {
    expect(determineTrump([])).toBeNull();
  });

  it("returns diamonds when 0 players succeeded last deal", () => {
    expect(determineTrump([makeRoundResult(0)])).toBe("diamonds");
  });

  it("returns spades when 1 player succeeded", () => {
    expect(determineTrump([makeRoundResult(1)])).toBe("spades");
  });

  it("returns hearts when 2 players succeeded", () => {
    expect(determineTrump([makeRoundResult(2)])).toBe("hearts");
  });

  it("returns clubs when 3 players succeeded", () => {
    expect(determineTrump([makeRoundResult(3)])).toBe("clubs");
  });

  it("uses the most recent deal result", () => {
    expect(determineTrump([makeRoundResult(0), makeRoundResult(3)])).toBe("clubs");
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

describe("startRound", () => {
  it("creates the first deal with no trump", () => {
    const state = createGameState({ phase: "dealing" });
    const next = startRound(state);
    expect(next.currentRound).not.toBeNull();
    expect(next.currentRound!.trump).toBeNull();
    expect(next.currentRound!.roundNumber).toBe(1);
  });

  it("rotates dealer each deal", () => {
    const state = createGameState({
      phase: "dealing",
      roundHistory: [makeRoundResult(1)],
    });
    const next = startRound(state);
    expect(next.currentRound!.dealerIndex).toBe(1);
  });

  it("sets phase to bidding", () => {
    const state = createGameState({ phase: "dealing" });
    const next = startRound(state);
    expect(next.currentRound!.phase).toBe("bidding");
  });

  it("sets turnIndex to player left of dealer", () => {
    const state = createGameState({ phase: "dealing" });
    const next = startRound(state);
    expect(next.currentRound!.turnIndex).toBe(1);
  });

  it("dealer rotation wraps past player count", () => {
    const state2 = createGameState({
      phase: "dealing",
      roundHistory: [makeRoundResult(1), makeRoundResult(2)],
    });
    const next2 = startRound(state2);
    expect(next2.currentRound!.dealerIndex).toBe(2);

    const state3 = createGameState({
      phase: "dealing",
      roundHistory: [makeRoundResult(1), makeRoundResult(2), makeRoundResult(0)],
    });
    const next3 = startRound(state3);
    expect(next3.currentRound!.dealerIndex).toBe(0);
  });
});
