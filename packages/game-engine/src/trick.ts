import type { Card, Trump, Trick, TrickCard, PlayerId, RoundState, RoundActionResult } from "@ninety-nine/types";
import { TRICKS_PER_ROUND } from "@ninety-nine/types";
import { cardEquals, rankIndex } from "./card-utils.js";

/** Returns the cards a player may legally play: follow the led suit if able, otherwise any card. */
export function getLegalPlays(hand: readonly Card[], currentTrick: Trick | null): Card[] {
  if (!currentTrick || currentTrick.cards.length === 0) {
    return [...hand];
  }

  const ledSuit = currentTrick.cards[0].card.suit;
  const following = hand.filter((c) => c.suit === ledSuit);
  return following.length > 0 ? following : [...hand];
}

/** Resolves the winner of a completed trick. Trump beats non-trump; among the same category, higher rank wins. Off-suit non-trump never wins. */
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

/** Validates and processes a card play. On trick completion, awards the trick and sets the winner to lead. Transitions to scoring after 9 tricks. */
export function playCard(
  round: RoundState,
  playerId: PlayerId,
  card: Card,
): RoundActionResult {
  if (round.phase !== "playing") {
    return { valid: false, reason: "Not in playing phase" };
  }

  const playerIndex = round.players.findIndex((p) => p.playerId === playerId);
  if (playerIndex === -1) {
    return { valid: false, reason: "Player not found" };
  }

  if (playerIndex !== round.turnIndex) {
    return { valid: false, reason: "Not this player's turn" };
  }

  const player = round.players[playerIndex];
  if (!player.hand.some((c) => cardEquals(c, card))) {
    return { valid: false, reason: "Card not in player's hand" };
  }

  const legalPlays = getLegalPlays(player.hand, round.currentTrick);
  if (!legalPlays.some((c) => cardEquals(c, card))) {
    return { valid: false, reason: "Must follow suit" };
  }

  const trickCard: TrickCard = { playerId, card };
  const currentTrick: Trick = round.currentTrick ?? {
    cards: [],
    leadPlayerId: playerId,
    winnerId: null,
    trickNumber: round.completedTricks.length + 1,
  };

  const updatedTrick: Trick = {
    ...currentTrick,
    cards: [...currentTrick.cards, trickCard],
  };

  const updatedHand = player.hand.filter((c) => !cardEquals(c, card));
  let updatedPlayers = round.players.map((p, i) =>
    i === playerIndex ? { ...p, hand: updatedHand } : p,
  );

  const trickComplete = updatedTrick.cards.length === round.players.length;

  if (trickComplete) {
    const winnerId = getTrickWinner(updatedTrick, round.trump);
    const completedTrick: Trick = { ...updatedTrick, winnerId };

    updatedPlayers = updatedPlayers.map((p) =>
      p.playerId === winnerId ? { ...p, tricksWon: p.tricksWon + 1 } : p,
    );

    const completedTricks = [...round.completedTricks, completedTrick];
    const allTricksPlayed = completedTricks.length === TRICKS_PER_ROUND;
    const winnerIndex = updatedPlayers.findIndex((p) => p.playerId === winnerId);

    return {
      valid: true,
      round: {
        ...round,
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
    round: {
      ...round,
      players: updatedPlayers,
      currentTrick: updatedTrick,
      turnIndex: (round.turnIndex + 1) % round.players.length,
    },
  };
}
