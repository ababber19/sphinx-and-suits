import type { Card, Trump, Trick, TrickCard, PlayerId, DealState } from "@ninety-nine/types";
import { TRICKS_PER_DEAL } from "@ninety-nine/types";
import { cardEquals, rankIndex } from "./card-utils.js";

export function getLegalPlays(hand: readonly Card[], currentTrick: Trick | null): Card[] {
  if (!currentTrick || currentTrick.cards.length === 0) {
    return [...hand];
  }

  const ledSuit = currentTrick.cards[0].card.suit;
  const following = hand.filter((c) => c.suit === ledSuit);
  return following.length > 0 ? following : [...hand];
}

export function getTrickWinner(trick: Trick, trump: Trump): PlayerId {
  if (trick.cards.length === 0) {
    throw new Error("Cannot determine winner of empty trick");
  }

  const ledSuit = trick.cards[0].card.suit;
  let winner = trick.cards[0];

  for (let i = 1; i < trick.cards.length; i++) {
    const candidate = trick.cards[i];
    const winnerIsTrump = trump !== null && winner.card.suit === trump;
    const candidateIsTrump = trump !== null && candidate.card.suit === trump;

    if (candidateIsTrump && !winnerIsTrump) {
      winner = candidate;
    } else if (candidateIsTrump && winnerIsTrump) {
      if (rankIndex(candidate.card.rank) < rankIndex(winner.card.rank)) {
        winner = candidate;
      }
    } else if (!candidateIsTrump && !winnerIsTrump) {
      if (candidate.card.suit === ledSuit && winner.card.suit === ledSuit) {
        if (rankIndex(candidate.card.rank) < rankIndex(winner.card.rank)) {
          winner = candidate;
        }
      } else if (candidate.card.suit === ledSuit) {
        winner = candidate;
      }
    }
  }

  return winner.playerId;
}

export function playCard(
  deal: DealState,
  playerId: PlayerId,
  card: Card,
): { valid: true; deal: DealState } | { valid: false; reason: string } {
  if (deal.phase !== "playing") {
    return { valid: false, reason: "Not in playing phase" };
  }

  const playerIndex = deal.players.findIndex((p) => p.playerId === playerId);
  if (playerIndex === -1) {
    return { valid: false, reason: "Player not found" };
  }

  if (playerIndex !== deal.turnIndex) {
    return { valid: false, reason: "Not this player's turn" };
  }

  const player = deal.players[playerIndex];
  if (!player.hand.some((c) => cardEquals(c, card))) {
    return { valid: false, reason: "Card not in player's hand" };
  }

  const legalPlays = getLegalPlays(player.hand, deal.currentTrick);
  if (!legalPlays.some((c) => cardEquals(c, card))) {
    return { valid: false, reason: "Must follow suit" };
  }

  const trickCard: TrickCard = { playerId, card };
  const currentTrick: Trick = deal.currentTrick ?? {
    cards: [],
    leadPlayerId: playerId,
    winnerId: null,
    trickNumber: deal.completedTricks.length + 1,
  };

  const updatedTrick: Trick = {
    ...currentTrick,
    cards: [...currentTrick.cards, trickCard],
  };

  const updatedHand = player.hand.filter((c) => !cardEquals(c, card));
  let updatedPlayers = deal.players.map((p, i) =>
    i === playerIndex ? { ...p, hand: updatedHand } : p,
  );

  const trickComplete = updatedTrick.cards.length === deal.players.length;

  if (trickComplete) {
    const winnerId = getTrickWinner(updatedTrick, deal.trump);
    const completedTrick: Trick = { ...updatedTrick, winnerId };

    updatedPlayers = updatedPlayers.map((p) =>
      p.playerId === winnerId ? { ...p, tricksWon: p.tricksWon + 1 } : p,
    );

    const completedTricks = [...deal.completedTricks, completedTrick];
    const allTricksPlayed = completedTricks.length === TRICKS_PER_DEAL;
    const winnerIndex = updatedPlayers.findIndex((p) => p.playerId === winnerId);

    return {
      valid: true,
      deal: {
        ...deal,
        players: updatedPlayers,
        currentTrick: null,
        completedTricks,
        turnIndex: winnerIndex,
        phase: allTricksPlayed ? "scoring" : "playing",
      },
    };
  }

  return {
    valid: true,
    deal: {
      ...deal,
      players: updatedPlayers,
      currentTrick: updatedTrick,
      turnIndex: (deal.turnIndex + 1) % deal.players.length,
    },
  };
}
