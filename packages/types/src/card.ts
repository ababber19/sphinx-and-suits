/**
 * Core card types and game-rule constants for a 36-card deck (4 suits × 9 ranks).
 * Every other package depends on these definitions.
 * @module
 */

/** All four suits. Order is descending bid value (clubs=3 … diamonds=0). */
export const SUITS = ["clubs", "hearts", "spades", "diamonds"] as const;
export type Suit = (typeof SUITS)[number];

export const RANKS = ["A", "K", "Q", "J", "10", "9", "8", "7", "6"] as const;
export type Rank = (typeof RANKS)[number];

export interface Card {
  suit: Suit;
  rank: Rank;
}

export const SUIT_BID_VALUES: Readonly<Record<Suit, number>> = {
  diamonds: 0,
  spades: 1,
  hearts: 2,
  clubs: 3,
};

export const DECK_SIZE = 36;
export const CARDS_PER_HAND = 12;
export const BID_CARD_COUNT = 3;
export const PLAYING_HAND_SIZE = 9;
export const TRICKS_PER_ROUND = 9;
