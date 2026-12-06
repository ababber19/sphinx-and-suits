import type { Card, Suit, PlayerId } from "@ninety-nine/types";
import { SUITS, RANKS } from "@ninety-nine/types";
import { cardEquals } from "@ninety-nine/game-engine";
import type { BotObservation } from "./types.js";

// used for hard implementation
export interface SampledWorld {
  hands: Map<PlayerId, Card[]>;
}

const MAX_REJECTION_ATTEMPTS = 100;

export function sampleWorld(
  observation: BotObservation,
  opponentIds: PlayerId[],
  rng: () => number,
): SampledWorld | null {
  const unseenCards = collectUnseenCards(observation);

  const knownHands = new Map<PlayerId, Card[]>();
  const remainingUnseen: Card[] = [];

  for (const oppId of opponentIds) {
    const revealed = observation.opponentRevealedHands.get(oppId);
    if (revealed && revealed !== null) {
      knownHands.set(oppId, [...revealed]);
    }
  }

  for (const card of unseenCards) {
    let isInKnownHand = false;
    for (const hand of knownHands.values()) {
      if (hand.some((c) => cardEquals(c, card))) {
        isInKnownHand = true;
        break;
      }
    }
    if (!isInKnownHand) {
      remainingUnseen.push(card);
    }
  }

  const opponentsNeedingCards = opponentIds.filter((id) => !knownHands.has(id));
  if (opponentsNeedingCards.length === 0) {
    return { hands: knownHands };
  }

  const cardCounts = new Map<PlayerId, number>();
  for (const oppId of opponentsNeedingCards) {
    cardCounts.set(oppId, observation.cardsRemaining.get(oppId) ?? 0);
  }

  for (let attempt = 0; attempt < MAX_REJECTION_ATTEMPTS; attempt++) {
    const shuffled = fisherYatesShuffle([...remainingUnseen], rng);
    const deal = dealToOpponents(shuffled, opponentsNeedingCards, cardCounts);
    if (deal && satisfiesVoidConstraints(deal, observation.knownVoids)) {
      const hands = new Map(knownHands);
      for (const [id, cards] of deal) {
        hands.set(id, cards);
      }
      return { hands };
    }
  }

  return null;
}

function collectUnseenCards(observation: BotObservation): Card[] {
  const seen = new Set<string>();
  for (const card of observation.myHand) {
    seen.add(cardKey(card));
  }
  for (const card of observation.cardsPlayed) {
    seen.add(cardKey(card));
  }

  const unseen: Card[] = [];
  for (const suit of SUITS) {
    for (const rank of RANKS) {
      const key = `${rank}-${suit}`;
      if (!seen.has(key)) {
        unseen.push({ suit, rank });
      }
    }
  }
  return unseen;
}

function cardKey(card: Card): string {
  return `${card.rank}-${card.suit}`;
}

function fisherYatesShuffle(cards: Card[], rng: () => number): Card[] {
  for (let i = cards.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [cards[i], cards[j]] = [cards[j], cards[i]];
  }
  return cards;
}

function dealToOpponents(
  shuffled: Card[],
  opponentIds: PlayerId[],
  cardCounts: Map<PlayerId, number>,
): Map<PlayerId, Card[]> | null {
  const hands = new Map<PlayerId, Card[]>();
  let offset = 0;

  for (const id of opponentIds) {
    const count = cardCounts.get(id) ?? 0;
    if (offset + count > shuffled.length) return null;
    hands.set(id, shuffled.slice(offset, offset + count));
    offset += count;
  }

  return hands;
}

function satisfiesVoidConstraints(
  deal: Map<PlayerId, Card[]>,
  knownVoids: Map<PlayerId, Set<Suit>>,
): boolean {
  for (const [playerId, voids] of knownVoids) {
    const hand = deal.get(playerId);
    if (!hand) continue;
    for (const suit of voids) {
      if (hand.some((c) => c.suit === suit)) {
        return false;
      }
    }
  }
  return true;
}
