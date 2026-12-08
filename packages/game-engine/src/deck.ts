import type { Card } from "@ninety-nine/types";
import { SUITS, RANKS } from "@ninety-nine/types";

/** All 36 cards in the deck, built once. Frozen — do not mutate. */
export const DECK: readonly Card[] = Object.freeze(
  SUITS.flatMap((suit) => RANKS.map((rank) => Object.freeze({ suit, rank }))),
);

/** Builds a fresh mutable 36-card deck (4 suits × 9 ranks). */
export function createDeck(): Card[] {
  const deck: Card[] = [];
  for (const suit of SUITS) {
    for (const rank of RANKS) {
      deck.push({ suit, rank });
    }
  }
  return deck;
}

/** Fisher-Yates shuffle. Returns a new array. RNG is injectable for deterministic tests. */
export function shuffleDeck(deck: readonly Card[], rng: () => number = Math.random): Card[] {
  const shuffled = [...deck];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  return shuffled;
}
