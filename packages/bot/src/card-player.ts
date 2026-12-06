import type { Card, Suit, Trick, TrickCard, Trump } from "@ninety-nine/types";
import { SUITS } from "@ninety-nine/types";
import { cardEquals, rankIndex, getLegalPlays } from "@ninety-nine/game-engine";
import type { BotConfig, BotObservation } from "./types.js";

/** Selects a card using the rule-based heuristic cascade. See docs/bot-card-play-logic.md. */
export function playCardRuleBased(
  hand: Card[],
  currentTrick: Trick | null,
  observation: BotObservation,
  config: BotConfig,
  rng: () => number,
  legalMoves?: Card[],
): Card {
  const legal = legalMoves ?? getLegalPlays(hand, currentTrick);
  const trickCards = currentTrick?.cards ?? [];
  if (legal.length === 1) return legal[0];

  const card = trickCards.length === 0
    ? selectLead(legal, observation, config)
    : selectFollow(legal, trickCards, observation, config);

  if (config.randomDowngradeRate > 0 && rng() < config.randomDowngradeRate) {
    return legal[Math.floor(rng() * legal.length)];
  }

  return card;
}

/** Picks a card to lead with — priority: guaranteed winner, longest suit, trump draw, shortest suit. */
function selectLead(
  legal: Card[],
  obs: BotObservation,
  config: BotConfig,
): Card {
  const { trump, myBid, myTricksWon } = obs;
  const needsTricks = myBid !== null && myTricksWon < myBid;

  const winner = findGuaranteedWinner(legal, obs);
  if (winner) return winner;

  const nonTrump = legal.filter((c) => trump === null || c.suit !== trump);

  if (nonTrump.length > 0) {
    const longestSuit = findLongestSuit(nonTrump);
    if (longestSuit.length > 0) {
      return highestInSuit(longestSuit);
    }
  }

  if (needsTricks && trump !== null) {
    const trumpCards = legal.filter((c) => c.suit === trump);
    if (trumpCards.length >= 3) {
      const sorted = [...trumpCards].sort((a, b) => rankIndex(a.rank) - rankIndex(b.rank));
      return sorted[Math.floor(sorted.length / 2)];
    }
  }

  const shortestSuit = findShortestNonTrumpSuit(legal, trump);
  if (shortestSuit.length > 0) {
    return lowestCard(shortestSuit);
  }

  return lowestCard(legal);
}

/** Dispatches to followSuit or cantFollow based on whether we hold the led suit. */
function selectFollow(
  legal: Card[],
  trick: TrickCard[],
  obs: BotObservation,
  config: BotConfig,
): Card {
  const ledSuit = trick[0].card.suit;
  const canFollow = legal[0].suit === ledSuit;

  if (canFollow) {
    return followSuit(legal, trick, obs, config);
  }
  return cantFollow(legal, trick, obs, config);
}

/** Follows the led suit — tries to win cheaply if behind bid, blocks or ducks otherwise. */
function followSuit(
  legal: Card[],
  trick: TrickCard[],
  obs: BotObservation,
  config: BotConfig,
): Card {
  const { myBid, myTricksWon, trump } = obs;
  const needsTricks = myBid !== null && myTricksWon < myBid;
  const aheadOfBid = myBid !== null && myTricksWon > myBid;

  if (needsTricks) {
    const cheapWinner = findCheapestWinner(legal, trick, trump);
    if (cheapWinner) return cheapWinner;
  }

  if (aheadOfBid || !needsTricks) {
    if (config.useOpponentBidAwareness) {
      const blocker = findBlockingPlay(legal, trick, obs, trump);
      if (blocker) return blocker;
    }
    return lowestCard(legal);
  }

  return lowestCard(legal);
}

/** Void in the led suit — ruffs with trump if behind bid, otherwise discards from weakest suit. */
function cantFollow(
  legal: Card[],
  trick: TrickCard[],
  obs: BotObservation,
  config: BotConfig,
): Card {
  const { trump, myBid, myTricksWon } = obs;
  const needsTricks = myBid !== null && myTricksWon < myBid;

  if (needsTricks && trump !== null) {
    const trumpCards = legal.filter((c) => c.suit === trump);
    if (trumpCards.length > 0) {
      const currentTrumpInTrick = trick.find((tc) => tc.card.suit === trump);
      if (!currentTrumpInTrick) {
        return lowestCard(trumpCards);
      }
      const higherTrumps = trumpCards.filter(
        (c) => rankIndex(c.rank) < rankIndex(currentTrumpInTrick.card.rank),
      );
      if (higherTrumps.length > 0) {
        return lowestCard(higherTrumps);
      }
    }
  }

  const nonTrump = legal.filter((c) => trump === null || c.suit !== trump);
  if (nonTrump.length > 0) {
    return discardFromWeakestSuit(nonTrump);
  }

  return lowestCard(legal);
}

/** Finds a legal card that is the highest remaining in its suit — prefers non-trump winners. */
function findGuaranteedWinner(legal: Card[], obs: BotObservation): Card | null {
  const { trump, cardsPlayed, myHand } = obs;

  const nonTrumpWinners: Card[] = [];
  const trumpWinners: Card[] = [];

  for (const card of legal) {
    if (isHighestRemaining(card, cardsPlayed, myHand, trump)) {
      if (trump !== null && card.suit === trump) {
        trumpWinners.push(card);
      } else {
        nonTrumpWinners.push(card);
      }
    }
  }

  if (nonTrumpWinners.length > 0) return nonTrumpWinners[0];
  if (trumpWinners.length > 0) return trumpWinners[0];
  return null;
}

/** True if all cards that outrank this one in its suit are accounted for (played or in our hand). */
function isHighestRemaining(
  card: Card,
  cardsPlayed: Card[],
  myHand: Card[],
  trump: Trump,
): boolean {
  const suit = card.suit;
  const myRank = rankIndex(card.rank);

  const allKnown = [...cardsPlayed, ...myHand];
  const higherInSuit = allKnown.filter(
    (c) => c.suit === suit && rankIndex(c.rank) < myRank && !cardEquals(c, card),
  );

  const totalHigherPossible = countCardsHigherInSuit(card);
  return higherInSuit.length >= totalHigherPossible;
}

/** Returns how many cards in the deck outrank this card within its suit (rankIndex is 0 for A). */
function countCardsHigherInSuit(card: Card): number {
  const myRank = rankIndex(card.rank);
  return myRank;
}

/** Finds the lowest-ranked card that beats the current trick winner — the "cheapest" win. */
function findCheapestWinner(
  legal: Card[],
  trick: TrickCard[],
  trump: Trump,
): Card | null {
  const currentBest = currentWinningCard(trick, trump);
  if (!currentBest) return null;

  const winners = legal.filter((c) => beatsCard(c, currentBest, trick[0].card.suit, trump));
  if (winners.length === 0) return null;

  winners.sort((a, b) => rankIndex(b.rank) - rankIndex(a.rank));
  return winners[0];
}

/** Steals a trick from an opponent who is exactly one trick away from making their bid. */
function findBlockingPlay(
  legal: Card[],
  trick: TrickCard[],
  obs: BotObservation,
  trump: Trump,
): Card | null {
  for (const [oppId, info] of obs.opponentBids) {
    if (info === null) continue;
    if (info.tricksWon === info.bid - 1) {
      const oppInTrick = trick.find((tc) => tc.playerId === oppId);
      if (oppInTrick) {
        const currentBest = currentWinningCard(trick, trump);
        if (currentBest && cardEquals(currentBest, oppInTrick.card)) {
          const beaters = legal.filter((c) =>
            beatsCard(c, currentBest, trick[0].card.suit, trump),
          );
          if (beaters.length > 0) {
            beaters.sort((a, b) => rankIndex(b.rank) - rankIndex(a.rank));
            return beaters[0];
          }
        }
      }
    }
  }
  return null;
}

/** Returns the card currently winning the trick, accounting for trump and led suit. */
function currentWinningCard(trick: TrickCard[], trump: Trump): Card | null {
  if (trick.length === 0) return null;
  const ledSuit = trick[0].card.suit;
  let best = trick[0].card;

  for (let i = 1; i < trick.length; i++) {
    const candidate = trick[i].card;
    if (beatsCard(candidate, best, ledSuit, trump)) {
      best = candidate;
    }
  }
  return best;
}

/** True if card `a` beats card `b` given the led suit and trump. Trump > led suit > off-suit. */
function beatsCard(a: Card, b: Card, ledSuit: Suit, trump: Trump): boolean {
  const aIsTrump = trump !== null && a.suit === trump;
  const bIsTrump = trump !== null && b.suit === trump;

  if (aIsTrump && !bIsTrump) return true;
  if (!aIsTrump && bIsTrump) return false;
  if (aIsTrump && bIsTrump) return rankIndex(a.rank) < rankIndex(b.rank);

  if (a.suit === ledSuit && b.suit !== ledSuit) return true;
  if (a.suit !== ledSuit && b.suit === ledSuit) return false;
  if (a.suit === ledSuit && b.suit === ledSuit) {
    return rankIndex(a.rank) < rankIndex(b.rank);
  }
  return false;
}

/** Returns the cards belonging to the suit with the most cards. */
function findLongestSuit(cards: Card[]): Card[] {
  const bySuit = groupBySuit(cards);
  let longest: Card[] = [];
  for (const group of bySuit.values()) {
    if (group.length > longest.length) {
      longest = group;
    }
  }
  return longest;
}

/** Returns the cards belonging to the shortest non-trump suit. */
function findShortestNonTrumpSuit(cards: Card[], trump: Trump): Card[] {
  const bySuit = groupBySuit(cards);
  let shortest: Card[] = [];
  let shortestLen = Infinity;

  for (const [suit, group] of bySuit) {
    if (suit === trump) continue;
    if (group.length > 0 && group.length < shortestLen) {
      shortest = group;
      shortestLen = group.length;
    }
  }
  return shortest;
}

/** Discards the lowest card from the suit with the fewest cards — thins weak suits first. */
function discardFromWeakestSuit(cards: Card[]): Card {
  const bySuit = groupBySuit(cards);
  let weakest: Card[] = cards;
  let weakestLen = Infinity;

  for (const [, group] of bySuit) {
    if (group.length > 0 && group.length < weakestLen) {
      weakest = group;
      weakestLen = group.length;
    }
  }
  return lowestCard(weakest);
}

/** Groups cards by suit, initializing all four suits to empty arrays. */
function groupBySuit(cards: Card[]): Map<Suit, Card[]> {
  const result = new Map<Suit, Card[]>();
  for (const suit of SUITS) {
    result.set(suit, []);
  }
  for (const card of cards) {
    result.get(card.suit)!.push(card);
  }
  return result;
}

/** Returns the highest-ranked card (lowest rankIndex = strongest). */
function highestInSuit(cards: Card[]): Card {
  return [...cards].sort((a, b) => rankIndex(a.rank) - rankIndex(b.rank))[0];
}

/** Returns the lowest-ranked card (highest rankIndex = weakest). */
function lowestCard(cards: Card[]): Card {
  return [...cards].sort((a, b) => rankIndex(b.rank) - rankIndex(a.rank))[0];
}
