import type { Card, Suit, Rank } from "@ninety-nine/types";
import { SUITS, RANKS } from "@ninety-nine/types";

const RANK_ORDER: ReadonlyMap<Rank, number> = new Map(
  RANKS.map((r, i) => [r, i]),
);

const SUIT_ORDER: ReadonlyMap<Suit, number> = new Map(
  SUITS.map((s, i) => [s, i]),
);

/** Returns the rank's position in high-to-low order (A=0 … 6=8). Lower index = higher rank. */
export function rankIndex(rank: Rank): number {
  return RANK_ORDER.get(rank)!;
}

/** Canonical string key for a Card, usable as a Map/Set key. */
export function cardKey(card: Card): string {
  return `${card.rank}-${card.suit}`;
}

/** Value equality for Card objects (same suit and rank). Needed because Card is a plain object, not a reference. */
export function cardEquals(a: Card, b: Card): boolean {
  return a.suit === b.suit && a.rank === b.rank;
}

/** Rank-only comparison ignoring suit. Negative = a is higher rank. */
export function compareByRank(a: Card, b: Card): number {
  return rankIndex(a.rank) - rankIndex(b.rank);
}

/** Display sort: groups by suit, then high-to-low rank within suit. Not related to gameplay strength (trump is handled in trick resolution). */
export function compareCards(a: Card, b: Card): number {
  const suitDiff = SUIT_ORDER.get(a.suit)! - SUIT_ORDER.get(b.suit)!;
  if (suitDiff !== 0) return suitDiff;
  return compareByRank(a, b);
}

/** Returns a new array sorted for display (grouped by suit, high-to-low rank). Does not mutate the input. */
export function sortHand(hand: readonly Card[]): Card[] {
  return [...hand].sort(compareCards);
}
