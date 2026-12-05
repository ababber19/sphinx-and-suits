import type { Card } from "@ninety-nine/types";
import { SUITS, RANKS } from "@ninety-nine/types";

/** Builds the 36-card deck (4 suits × 9 ranks). */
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
