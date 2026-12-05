import { describe, it, expect } from "vitest";
import { cardEquals, compareByRank, compareCards, sortHand, rankIndex } from "../src/card-utils.js";
import { c, cards } from "./test-helpers.js";

describe("rankIndex", () => {
  it("ranks A highest (index 0) through 6 lowest (index 8)", () => {
    expect(rankIndex("A")).toBe(0);
    expect(rankIndex("K")).toBe(1);
    expect(rankIndex("6")).toBe(8);
  });
});

describe("cardEquals", () => {
  it("returns true for identical cards", () => {
    expect(cardEquals(c("Ah"), c("Ah"))).toBe(true);
  });

  it("returns false for different suit", () => {
    expect(cardEquals(c("Ah"), c("As"))).toBe(false);
  });

  it("returns false for different rank", () => {
    expect(cardEquals(c("Ah"), c("Kh"))).toBe(false);
  });
});

describe("compareByRank", () => {
  it("sorts higher ranks before lower ranks", () => {
    expect(compareByRank(c("Ah"), c("Kh"))).toBeLessThan(0);
    expect(compareByRank(c("6d"), c("Ad"))).toBeGreaterThan(0);
  });

  it("returns 0 for same rank", () => {
    expect(compareByRank(c("Ah"), c("As"))).toBe(0);
  });
});

describe("compareCards", () => {
  it("sorts by suit first (clubs, hearts, spades, diamonds)", () => {
    expect(compareCards(c("Ac"), c("Ah"))).toBeLessThan(0);
    expect(compareCards(c("Ad"), c("As"))).toBeGreaterThan(0);
  });

  it("sorts by rank within same suit", () => {
    expect(compareCards(c("Ah"), c("Kh"))).toBeLessThan(0);
  });
});

describe("sortHand", () => {
  it("sorts cards by suit then rank", () => {
    const hand = cards("6d", "Ac", "Kh", "As", "Ah");
    const sorted = sortHand(hand);
    expect(sorted).toEqual(cards("Ac", "Ah", "Kh", "As", "6d"));
  });

  it("does not mutate the original array", () => {
    const hand = cards("Kh", "Ac");
    const original = [...hand];
    sortHand(hand);
    expect(hand).toEqual(original);
  });
});
