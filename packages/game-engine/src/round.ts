import type { Trump, RoundState, RoundResult, PlayerHandState, GameState } from "@ninety-nine/types";
import { CARDS_PER_HAND, TRUMP_BY_SUCCESS_COUNT } from "@ninety-nine/types";
import type { SuccessCount } from "@ninety-nine/types";
import { createDeck, shuffleDeck } from "./deck.js";

/** Returns the trump suit for the next round based on the previous round's success count. Null (no trump) for the first round. */
export function determineTrump(roundHistory: readonly RoundResult[]): Trump {
  if (roundHistory.length === 0) return null;
  const lastRound = roundHistory[roundHistory.length - 1];
  const count = Math.min(3, Math.max(0, lastRound.successCount)) as SuccessCount;
  return TRUMP_BY_SUCCESS_COUNT[count];
}

/** Shuffles and deals 12 cards to each player. Returns fresh PlayerHandState[] with all fields at pre-bid defaults. */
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

/** Starts a new round: determines trump, deals cards, sets turn to left of dealer. NOTE: RoundState.phase starts at "bidding" but GameState.phase is set to "dealing" — the client advances to "bidding" after the dealing animation. */
export function startRound(state: GameState, rng?: () => number): GameState {
  const roundNumber = state.roundHistory.length + 1;
  const dealerIndex = (roundNumber - 1) % state.players.length;
  const trump = determineTrump(state.roundHistory);
  const playerIds = state.players.map((p) => p.id);
  const players = dealCards(playerIds, rng);

  const round: RoundState = {
    roundNumber,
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
    currentRound: round,
  };
}
