import type { Card, Suit, Rank, Trump } from "@ninety-nine/types";
import { SUITS } from "@ninety-nine/types";

const NON_TRUMP_VALUES: Record<string, number> = {
  A: 0.9,
  K: 0.6,
  Q: 0.3,
  J: 0.1,
};

const TRUMP_VALUES: Record<string, number> = {
  A: 0.95,
  K: 0.80,
  Q: 0.55,
  J: 0.35,
  "10": 0.20,
  "9": 0.15,
  "8": 0.10,
  "7": 0.05,
  "6": 0.03,
};

export function estimateTricks(
  hand: Card[],
  trump: Trump,
  simplified: boolean,
): number {
  if (simplified) {
    return estimateSimplified(hand, trump);
  }
  return estimateFull(hand, trump);
}

function estimateSimplified(hand: Card[], trump: Trump): number {
  let total = 0;

  for (const card of hand) {
    if (trump !== null && card.suit === trump) {
      total += TRUMP_VALUES[card.rank] ?? 0;
    } else {
      total += NON_TRUMP_VALUES[card.rank] ?? 0;
    }
  }

  return total;
}

function estimateFull(hand: Card[], trump: Trump): number {
  let total = 0;

  const suitCounts = new Map<Suit, number>();
  for (const suit of SUITS) {
    suitCounts.set(suit, 0);
  }
  for (const card of hand) {
    suitCounts.set(card.suit, suitCounts.get(card.suit)! + 1);
  }

  for (const card of hand) {
    if (trump !== null && card.suit === trump) {
      total += TRUMP_VALUES[card.rank] ?? 0;
    } else {
      total += NON_TRUMP_VALUES[card.rank] ?? 0;
    }
  }

  if (trump === null) {
    return total;
  }

  for (const suit of SUITS) {
    const count = suitCounts.get(suit)!;
    if (suit === trump) {
      if (count > 3) {
        total += 0.3 * (count - 3);
      }
    } else {
      if (count === 0) {
        const trumpCount = suitCounts.get(trump)!;
        if (trumpCount > 0) {
          total += 0.5;
        }
      } else if (count === 1) {
        total += 0.2;
      } else if (count === 4) {
        total += 0.3;
      } else if (count >= 5) {
        total += 0.6;
      }
    }
  }

  return total;
}
