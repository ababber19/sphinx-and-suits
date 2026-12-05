import type { Card } from "./card.js";
import type { PlayerId } from "./player.js";
import type { PremiumBidCall } from "./play.js";

export interface SelectBidCardsAction {
  type: "selectBidCards";
  playerId: PlayerId;
  cards: [Card, Card, Card];
}

export interface MakePremiumCallAction {
  type: "makePremiumCall";
  playerId: PlayerId;
  call: PremiumBidCall;
}

export interface PlayCardAction {
  type: "playCard";
  playerId: PlayerId;
  card: Card;
}

export type PlayerAction =
  | SelectBidCardsAction
  | MakePremiumCallAction
  | PlayCardAction;
