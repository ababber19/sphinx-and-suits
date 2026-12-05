/**
 * In-play types for a single deal: bids, premium bids, trump, and tricks.
 * PremiumBidState is a discriminated union — holder and type are always both present or both null.
 * Trump is null on the first deal of a game (no trump suit).
 * @module
 */

import type { Card, Suit } from "./card.js";
import type { PlayerId } from "./player.js";

export type BidValue = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9;

export type PremiumBidCall = "pass" | "declare" | "reveal";

export type PremiumBidState =
  | { holder: null; type: null }
  | { holder: PlayerId; type: "declare" | "reveal" };

export interface BidSelection {
  bidCards: [Card, Card, Card];
  bidValue: BidValue;
}

export type Trump = Suit | null;

export interface TrickCard {
  playerId: PlayerId;
  card: Card;
}

export interface Trick {
  cards: TrickCard[];
  leadPlayerId: PlayerId;
  winnerId: PlayerId | null;
  trickNumber: number;
}
