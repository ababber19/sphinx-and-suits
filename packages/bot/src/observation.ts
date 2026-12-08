import type { Card, Suit, PlayerId, PlayerView, BidValue } from "@ninety-nine/types";
import { SUITS, RANKS, TRICKS_PER_ROUND } from "@ninety-nine/types";
import type { BotObservation } from "./types.js";

/** Derives a self-contained BotObservation snapshot from the player's current view. */
export function buildObservation(view: PlayerView): BotObservation {
  const cardsPlayed = collectCardsPlayed(view);
  const knownVoids = detectVoids(view);
  const cardsRemaining = computeCardsRemaining(view);
  const myTricksWon = countMyTricks(view);
  const completedTrickCount = view.completedTricks.length;
  const tricksRemaining = TRICKS_PER_ROUND - completedTrickCount;
  const highCardsOut = computeHighCardsOut(view.hand, cardsPlayed);
  const opponentBids = extractOpponentBids(view);
  const opponentRevealedHands = extractRevealedHands(view);

  const tricksWonBy = computeTricksWonBy(view, myTricksWon);
  const opponentBidCards = extractOpponentBidCards(view);

  return {
    myPlayerId: view.playerId,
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
    premiumBid: view.premiumBid,
    cumulativeScores: view.cumulativeScores,
    myBidCards: view.bidCards ?? null,
    currentTrick: view.currentTrick?.cards ?? [],
    tricksWonBy,
    opponentBidCards,
  };
}

/** Gathers every card played so far — completed tricks plus the current trick in progress. */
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

/** Infers opponent voids by finding tricks where they didn't follow the led suit. */
function detectVoids(view: PlayerView): Map<PlayerId, Set<Suit>> {
  const voids = new Map<PlayerId, Set<Suit>>();

  for (const opp of view.opponents) {
    voids.set(opp.playerId, new Set());
  }

  const allTricks = view.currentTrick
    ? [...view.completedTricks, view.currentTrick]
    : view.completedTricks;

  for (const trick of allTricks) {
    if (trick.cards.length === 0) continue;
    const ledSuit = trick.cards[0].card.suit;
    for (let i = 1; i < trick.cards.length; i++) {
      const tc = trick.cards[i];
      if (tc.playerId !== view.playerId && tc.card.suit !== ledSuit) {
        voids.get(tc.playerId)?.add(ledSuit);
      }
    }
  }

  return voids;
}

/** Returns the number of cards each opponent still holds (from OpponentView.cardCount). */
function computeCardsRemaining(view: PlayerView): Map<PlayerId, number> {
  const remaining = new Map<PlayerId, number>();
  for (const opp of view.opponents) {
    remaining.set(opp.playerId, opp.cardCount);
  }
  return remaining;
}

/** Counts how many completed tricks this player has won. */
function countMyTricks(view: PlayerView): number {
  let count = 0;
  for (const trick of view.completedTricks) {
    if (trick.winnerId === view.playerId) {
      count++;
    }
  }
  return count;
}

/** Finds A/K/Q cards per suit that are neither in our hand nor already played — still out in opponents' hands. */
function computeHighCardsOut(
  myHand: Card[],
  cardsPlayed: Card[],
): Map<Suit, Card[]> {
  const highRanks = new Set(["A", "K", "Q"]);
  const result = new Map<Suit, Card[]>();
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

/** Extracts each opponent's bid value and tricks won (null if they haven't bid yet). */
function extractOpponentBids(
  view: PlayerView,
): Map<PlayerId, { bid: BidValue; tricksWon: number } | null> {
  const bids = new Map<PlayerId, { bid: BidValue; tricksWon: number } | null>();
  for (const opp of view.opponents) {
    if (opp.bid !== null) {
      bids.set(opp.playerId, { bid: opp.bid, tricksWon: opp.tricksWon });
    } else {
      bids.set(opp.playerId, null);
    }
  }
  return bids;
}

/** Extracts opponent hands that have been revealed via premium bid (null if still hidden). */
function extractRevealedHands(
  view: PlayerView,
): Map<PlayerId, Card[] | null> {
  const hands = new Map<PlayerId, Card[] | null>();
  for (const opp of view.opponents) {
    hands.set(opp.playerId, opp.hand);
  }
  return hands;
}

/** Aggregates trick counts for all players. */
function computeTricksWonBy(
  view: PlayerView,
  myTricksWon: number,
): Map<PlayerId, number> {
  const map = new Map<PlayerId, number>();
  map.set(view.playerId, myTricksWon);
  for (const opp of view.opponents) {
    map.set(opp.playerId, opp.tricksWon);
  }
  return map;
}

/** Extracts opponent bid-cards visible from Declare/Reveal (null if hidden). */
function extractOpponentBidCards(
  view: PlayerView,
): Map<PlayerId, Card[] | null> {
  const map = new Map<PlayerId, Card[] | null>();
  for (const opp of view.opponents) {
    map.set(opp.playerId, opp.bidCards);
  }
  return map;
}

