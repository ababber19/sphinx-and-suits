import type { Card, Suit, Rank } from "@ninety-nine/types";
import { SUITS, RANKS } from "@ninety-nine/types";

const RANK_ORDER: ReadonlyMap<Rank, number> = new Map(
  RANKS.map((r, i) => [r, i]),
);

const SUIT_ORDER: ReadonlyMap<Suit, number> = new Map(
  SUITS.map((s, i) => [s, i]),
);

export function rankIndex(rank: Rank): number {
  return RANK_ORDER.get(rank)!;
}

export function cardEquals(a: Card, b: Card): boolean {
  return a.suit === b.suit && a.rank === b.rank;
}

export function compareByRank(a: Card, b: Card): number {
  return rankIndex(a.rank) - rankIndex(b.rank);
}

export function compareCards(a: Card, b: Card): number {
  const suitDiff = SUIT_ORDER.get(a.suit)! - SUIT_ORDER.get(b.suit)!;
  if (suitDiff !== 0) return suitDiff;
  return compareByRank(a, b);
}

export function sortHand(hand: readonly Card[]): Card[] {
  return [...hand].sort(compareCards);
}
