import type { Card, Suit, PlayerId, PlayerView, Trump } from "@ninety-nine/types";
import { SUITS, RANKS, TRICKS_PER_DEAL } from "@ninety-nine/types";
import { cardEquals, rankIndex } from "@ninety-nine/game-engine";
import type { BotObservation } from "./types.js";

export function buildObservation(view: PlayerView): BotObservation {
  const cardsPlayed = collectCardsPlayed(view);
  const knownVoids = detectVoids(view);
  const cardsRemaining = computeCardsRemaining(view);
  const myTricksWon = countMyTricks(view);
  const completedTrickCount = view.completedTricks.length;
  const tricksRemaining = TRICKS_PER_DEAL - completedTrickCount;
  const highCardsOut = computeHighCardsOut(view.hand, cardsPlayed, view.trump);
  const opponentBids = extractOpponentBids(view);
  const opponentRevealedHands = extractRevealedHands(view);

  return {
    myHand: view.hand,
    trump: view.trump,
    myBid: view.bid,
    myTricksWon,
    tricksRemaining,
    knownVoids,
    cardsPlayed,
    cardsRemaining,
    highCardsOut,
    opponentBids,
    opponentRevealedHands,
  };
}

function collectCardsPlayed(view: PlayerView): Card[] {
  const played: Card[] = [];
  for (const trick of view.completedTricks) {
    for (const tc of trick.cards) {
      played.push(tc.card);
    }
  }
  if (view.currentTrick) {
    for (const tc of view.currentTrick.cards) {
      played.push(tc.card);
    }
  }
  return played;
}

function detectVoids(view: PlayerView): Map<PlayerId, Set<Suit>> {
  const voids = new Map<PlayerId, Set<Suit>>();

  for (const opp of view.opponents) {
    voids.set(opp.playerId, new Set());
  }

  for (const trick of view.completedTricks) {
    if (trick.cards.length === 0) continue;
    const ledSuit = trick.cards[0].card.suit;
    for (let i = 1; i < trick.cards.length; i++) {
      const tc = trick.cards[i];
      if (tc.playerId !== view.playerId && tc.card.suit !== ledSuit) {
        voids.get(tc.playerId)?.add(ledSuit);
      }
    }
  }

  if (view.currentTrick && view.currentTrick.cards.length > 0) {
    const ledSuit = view.currentTrick.cards[0].card.suit;
    for (let i = 1; i < view.currentTrick.cards.length; i++) {
      const tc = view.currentTrick.cards[i];
      if (tc.playerId !== view.playerId && tc.card.suit !== ledSuit) {
        voids.get(tc.playerId)?.add(ledSuit);
      }
    }
  }

  return voids;
}

function computeCardsRemaining(view: PlayerView): Map<PlayerId, number> {
  const remaining = new Map<PlayerId, number>();
  for (const opp of view.opponents) {
    remaining.set(opp.playerId, opp.cardCount);
  }
  return remaining;
}

function countMyTricks(view: PlayerView): number {
  let count = 0;
  for (const trick of view.completedTricks) {
    if (trick.winnerId === view.playerId) {
      count++;
    }
  }
  return count;
}

function computeHighCardsOut(
  myHand: Card[],
  cardsPlayed: Card[],
  trump: Trump,
): Map<Suit, Card[]> {
  const highRanks = new Set(["A", "K", "Q"]);
  const result = new Map<Suit, Card[]>();

  for (const suit of SUITS) {
    result.set(suit, []);
  }

  const inHandOrPlayed = new Set<string>();
  for (const card of myHand) {
    inHandOrPlayed.add(`${card.rank}-${card.suit}`);
  }
  for (const card of cardsPlayed) {
    inHandOrPlayed.add(`${card.rank}-${card.suit}`);
  }

  for (const suit of SUITS) {
    const highCards: Card[] = [];
    for (const rank of RANKS) {
      if (!highRanks.has(rank)) continue;
      const key = `${rank}-${suit}`;
      if (!inHandOrPlayed.has(key)) {
        highCards.push({ suit, rank });
      }
    }
    result.set(suit, highCards);
  }

  return result;
}

function extractOpponentBids(
  view: PlayerView,
): Map<PlayerId, { bid: number; tricksWon: number } | null> {
  const bids = new Map<PlayerId, { bid: number; tricksWon: number } | null>();
  for (const opp of view.opponents) {
    if (opp.bid !== null) {
      bids.set(opp.playerId, { bid: opp.bid, tricksWon: opp.tricksWon });
    } else {
      bids.set(opp.playerId, null);
    }
  }
  return bids;
}

function extractRevealedHands(
  view: PlayerView,
): Map<PlayerId, Card[] | null> {
  const hands = new Map<PlayerId, Card[] | null>();
  for (const opp of view.opponents) {
    hands.set(opp.playerId, opp.hand);
  }
  return hands;
}
