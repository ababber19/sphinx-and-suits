import { describe, it, expect } from "vitest";
import { createDeck, shuffleDeck } from "../src/deck.js";
import { DECK_SIZE } from "@ninety-nine/types";
import { seededRng } from "./test-helpers.js";

describe("createDeck", () => {
  it("creates a 36-card deck", () => {
    expect(createDeck()).toHaveLength(DECK_SIZE);
  });

  it("contains no duplicates", () => {
    const deck = createDeck();
    const keys = deck.map((c) => `${c.rank}${c.suit}`);
    expect(new Set(keys).size).toBe(DECK_SIZE);
  });

  it("contains 4 suits x 9 ranks", () => {
    const deck = createDeck();
    const suits = new Set(deck.map((c) => c.suit));
    const ranks = new Set(deck.map((c) => c.rank));
    expect(suits.size).toBe(4);
    expect(ranks.size).toBe(9);
  });
});

describe("shuffleDeck", () => {
  it("returns a deck of the same size", () => {
    const deck = createDeck();
    expect(shuffleDeck(deck)).toHaveLength(DECK_SIZE);
  });

  it("contains the same cards as the original", () => {
    const deck = createDeck();
    const shuffled = shuffleDeck(deck);
    const toKey = (c: { suit: string; rank: string }) => `${c.rank}${c.suit}`;
    expect([...shuffled].sort((a, b) => toKey(a).localeCompare(toKey(b)))).toEqual(
      [...deck].sort((a, b) => toKey(a).localeCompare(toKey(b))),
    );
  });

  it("does not mutate the input", () => {
    const deck = createDeck();
    const original = [...deck];
    shuffleDeck(deck);
    expect(deck).toEqual(original);
  });

  it("produces deterministic results with a seeded RNG", () => {
    const deck = createDeck();
    const a = shuffleDeck(deck, seededRng(42));
    const b = shuffleDeck(deck, seededRng(42));
    expect(a).toEqual(b);
  });

  it("produces different results with different seeds", () => {
    const deck = createDeck();
    const a = shuffleDeck(deck, seededRng(1));
    const b = shuffleDeck(deck, seededRng(2));
    expect(a).not.toEqual(b);
  });
});
