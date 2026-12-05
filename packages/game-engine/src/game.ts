import type {
  GameState,
  GameConfig,
  PlayerInfo,
  PlayerAction,
  PlayerId,
  BidValue,
  Card,
  PremiumBidCall,
  RoundScoreEntry,
  PremiumBidState,
  Trump,
} from "@ninety-nine/types";
import { WINNING_SCORE } from "@ninety-nine/types";
import { startRound } from "./round.js";
import { calculateBidValue, validateBidCards } from "./bid.js";
import { processPremiumCall } from "./premium.js";
import { playCard } from "./trick.js";
import { scoreRound } from "./scoring.js";

export type ActionResult =
  | { valid: true; state: GameState }
  | { valid: false; reason: string };

export interface PlayerRoundHistory {
  roundNumber: number;
  trump: Trump;
  entry: RoundScoreEntry;
  premiumBid: PremiumBidState;
}

export interface PlayerGameHistory {
  playerId: PlayerId;
  cumulativeScore: number;
  rounds: PlayerRoundHistory[];
}

/** Initializes a new game in the lobby phase with zeroed scores and no active round. */
export function createGame(config: GameConfig, players: PlayerInfo[]): GameState {
  if (players.length !== config.playerCount) {
    throw new Error(`Expected ${config.playerCount} players, got ${players.length}`);
  }
  return {
    config,
    players,
    phase: "lobby",
    roundHistory: [],
    cumulativeScores: Object.fromEntries(players.map((p) => [p.id, 0])),
    currentRound: null,
    winnerId: null,
    isTiebreaker: false,
    tiedPlayerIds: null,
  };
}

/** Starts a new round: shuffles, deals, determines trump, sets phase to dealing. */
export function beginRound(state: GameState, rng?: () => number): GameState {
  return startRound(state, rng);
}

/** Scores the current round, updates cumulative scores, appends to history, and clears the round. Call checkGameEnd after this. */
export function finishRound(state: GameState): GameState {
  const round = state.currentRound;
  if (!round || round.phase !== "scoring") {
    return state;
  }

  const result = scoreRound(round);
  const updatedScores = { ...state.cumulativeScores };
  for (const entry of result.scores) {
    updatedScores[entry.playerId] = (updatedScores[entry.playerId] ?? 0) + entry.totalRoundScore;
  }

  const roundHistory = [...state.roundHistory, result];

  return {
    ...state,
    cumulativeScores: updatedScores,
    roundHistory: roundHistory,
    currentRound: null,
  };
}

/** Checks win conditions and tiebreaking. Returns the state with phase set to dealing (continue), gameOver (winner or draw), or tiebreaker setup. */
export function checkGameEnd(state: GameState): GameState {
  const { config, cumulativeScores, players, roundHistory: roundHistory } = state;

  if (config.modeConfig.mode === "firstTo100") {
    const anyOver100 = players.some((p) => cumulativeScores[p.id] >= WINNING_SCORE);
    if (!anyOver100) return { ...state, phase: "dealing" };
  } else {
    const totalRounds = config.modeConfig.rounds;
    if (roundHistory.length < totalRounds) return { ...state, phase: "dealing" };
  }

  const candidates = state.isTiebreaker && state.tiedPlayerIds
    ? players.filter((p) => state.tiedPlayerIds!.includes(p.id))
    : players;

  const sorted = [...candidates].sort(
    (a, b) => cumulativeScores[b.id] - cumulativeScores[a.id],
  );
  const topScore = cumulativeScores[sorted[0].id];
  const tied = sorted.filter((p) => cumulativeScores[p.id] === topScore);

  if (tied.length === 1) {
    return { ...state, phase: "gameOver", winnerId: tied[0].id };
  }

  if (state.isTiebreaker) {
    return { ...state, phase: "gameOver", winnerId: null, tiedPlayerIds: tied.map((p) => p.id) };
  }

  return {
    ...state,
    phase: "dealing",
    isTiebreaker: true,
    tiedPlayerIds: tied.map((p) => p.id),
  };
}

/** Validates and applies a bid card selection. Transitions to premiumBidding when all players have bid. */
function handleSelectBidCards(state: GameState, action: { playerId: PlayerId; cards: [Card, Card, Card] }): ActionResult {
  const round = state.currentRound;
  if (!round || round.phase !== "bidding") {
    return { valid: false, reason: "Not in bidding phase" };
  }

  const playerIndex = round.players.findIndex((p) => p.playerId === action.playerId);
  if (playerIndex === -1) {
    return { valid: false, reason: "Player not found" };
  }

  const player = round.players[playerIndex];
  if (player.bidCards !== null) {
    return { valid: false, reason: "Player has already bid" };
  }

  const validation = validateBidCards(action.cards, player.hand);
  if (!validation.valid) {
    return { valid: false, reason: validation.reason };
  }

  const bidValue = calculateBidValue(action.cards);
  const remainingHand = player.hand.filter(
    (h) => !action.cards.some((bc) => bc.suit === h.suit && bc.rank === h.rank),
  );

  const updatedPlayers = round.players.map((p, i) =>
    i === playerIndex
      ? { ...p, hand: remainingHand, bidCards: action.cards, bid: bidValue as BidValue }
      : p,
  );

  const allBid = updatedPlayers.every((p) => p.bidCards !== null);

  const updatedRound = {
    ...round,
    players: updatedPlayers,
    phase: allBid ? ("premiumBidding" as const) : ("bidding" as const),
    turnIndex: allBid ? (round.dealerIndex + 1) % round.players.length : round.turnIndex,
  };

  return {
    valid: true,
    state: { ...state, phase: updatedRound.phase, currentRound: updatedRound },
  };
}

/** Delegates a premium call to processPremiumCall and syncs game-level phase. */
function handleMakePremiumCall(state: GameState, action: { playerId: PlayerId; call: PremiumBidCall }): ActionResult {
  const round = state.currentRound;
  if (!round) {
    return { valid: false, reason: "No active round" };
  }

  const result = processPremiumCall(round, action.playerId, action.call);
  if (!result.valid) {
    return { valid: false, reason: result.reason };
  }

  return {
    valid: true,
    state: { ...state, phase: result.round.phase, currentRound: result.round },
  };
}

/** Delegates a card play to playCard and syncs game-level phase. */
function handlePlayCard(state: GameState, action: { playerId: PlayerId; card: Card }): ActionResult {
  const round = state.currentRound;
  if (!round) {
    return { valid: false, reason: "No active round" };
  }

  const result = playCard(round, action.playerId, action.card);
  if (!result.valid) {
    return { valid: false, reason: result.reason };
  }

  return { valid: true, state: { ...state, phase: result.round.phase, currentRound: result.round } };
}

/** Dispatches a player action to the appropriate handler. Exhaustive over all action types. */
export function applyAction(state: GameState, action: PlayerAction): ActionResult {
  switch (action.type) {
    case "selectBidCards":
      return handleSelectBidCards(state, action);
    case "makePremiumCall":
      return handleMakePremiumCall(state, action);
    case "playCard":
      return handlePlayCard(state, action);
    default: {
      const _exhaustive: never = action;
      return { valid: false, reason: `Unknown action type: ${(_exhaustive as PlayerAction).type}` };
    }
  }
}

/** Derives a single player's per-round history and cumulative score from game state. */
export function getPlayerHistory(state: GameState, playerId: PlayerId): PlayerGameHistory {
  const rounds = state.roundHistory.map((result) => {
    const entry = result.scores.find((s) => s.playerId === playerId);
    if (!entry) {
      throw new Error(`Player ${playerId} not found in round ${result.roundNumber}`);
    }
    return {
      roundNumber: result.roundNumber,
      trump: result.trump,
      entry,
      premiumBid: result.premiumBid,
    };
  });

  return {
    playerId,
    cumulativeScore: state.cumulativeScores[playerId] ?? 0,
    rounds,
  };
}
