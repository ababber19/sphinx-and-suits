import type { Card, BidValue } from "@ninety-nine/types";
import { SUIT_BID_VALUES, BID_CARD_COUNT, CARDS_PER_HAND } from "@ninety-nine/types";
import { cardEquals } from "./card-utils.js";

/** Sums the suit values of 3 bid cards to produce a bid (0–9). Throws if not exactly 3 cards. */
export function calculateBidValue(bidCards: readonly Card[]): BidValue {
  if (bidCards.length !== BID_CARD_COUNT) {
    throw new Error(`Expected ${BID_CARD_COUNT} bid cards, got ${bidCards.length}`);
  }
  const sum = bidCards.reduce((total, card) => total + SUIT_BID_VALUES[card.suit], 0);
  return sum as BidValue;
}

/** Validates a bid selection: exactly 3 cards, no duplicates, all present in the 12-card hand. Returns a reason on failure instead of throwing. */
export function validateBidCards(
  bidCards: readonly Card[],
  hand: readonly Card[],
): { valid: true } | { valid: false; reason: string } {
  if (bidCards.length !== BID_CARD_COUNT) {
    return { valid: false, reason: `Must select exactly ${BID_CARD_COUNT} cards, got ${bidCards.length}` };
  }

  if (hand.length !== CARDS_PER_HAND) {
    return { valid: false, reason: `Hand must have ${CARDS_PER_HAND} cards, got ${hand.length}` };
  }

  for (let i = 0; i < bidCards.length; i++) {
    for (let j = i + 1; j < bidCards.length; j++) {
      if (cardEquals(bidCards[i], bidCards[j])) {
        return { valid: false, reason: "Bid cards contain duplicates" };
      }
    }
  }

  for (const bidCard of bidCards) {
    if (!hand.some((h) => cardEquals(h, bidCard))) {
      return { valid: false, reason: `Card ${bidCard.rank} of ${bidCard.suit} is not in hand` };
    }
  }

  return { valid: true };
}
