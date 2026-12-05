import type { Trump, DealState, DealResult, PlayerHandState, GameState } from "@ninety-nine/types";
import { CARDS_PER_HAND, TRUMP_BY_SUCCESS_COUNT } from "@ninety-nine/types";
import type { SuccessCount } from "@ninety-nine/types";
import { createDeck, shuffleDeck } from "./deck.js";

export function determineTrump(dealHistory: readonly DealResult[]): Trump {
  if (dealHistory.length === 0) return null;
  const lastDeal = dealHistory[dealHistory.length - 1];
  const count = Math.min(3, Math.max(0, lastDeal.successCount)) as SuccessCount;
  return TRUMP_BY_SUCCESS_COUNT[count];
}

export function dealCards(
  playerIds: readonly string[],
  rng?: () => number,
): PlayerHandState[] {
  const deck = shuffleDeck(createDeck(), rng);
  return playerIds.map((playerId, i) => ({
    playerId,
    hand: deck.slice(i * CARDS_PER_HAND, (i + 1) * CARDS_PER_HAND),
    bidCards: null,
    bid: null,
    premiumCall: null,
    tricksWon: 0,
  }));
}

export function startDeal(state: GameState, rng?: () => number): GameState {
  const dealNumber = state.dealHistory.length + 1;
  const dealerIndex = (dealNumber - 1) % state.players.length;
  const trump = determineTrump(state.dealHistory);
  const playerIds = state.players.map((p) => p.id);
  const players = dealCards(playerIds, rng);

  const deal: DealState = {
    dealNumber,
    phase: "bidding",
    dealerIndex,
    trump,
    players,
    currentTrick: null,
    completedTricks: [],
    premiumBid: { holder: null, type: null },
    turnIndex: (dealerIndex + 1) % state.players.length,
  };

  return {
    ...state,
    phase: "dealing",
    currentDeal: deal,
  };
}
