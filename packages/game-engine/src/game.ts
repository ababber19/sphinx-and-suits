import type {
  GameState,
  GameConfig,
  PlayerInfo,
  PlayerAction,
  PlayerId,
  BidValue,
  Card,
  PremiumBidCall,
} from "@ninety-nine/types";
import { WINNING_SCORE } from "@ninety-nine/types";
import { startDeal } from "./deal.js";
import { calculateBidValue, validateBidCards } from "./bid.js";
import { processPremiumCall } from "./premium.js";
import { playCard } from "./trick.js";
import { scoreDeal } from "./scoring.js";

export type ActionResult =
  | { valid: true; state: GameState }
  | { valid: false; reason: string };

export function createGame(config: GameConfig, players: PlayerInfo[]): GameState {
  if (players.length !== config.playerCount) {
    throw new Error(`Expected ${config.playerCount} players, got ${players.length}`);
  }
  return {
    config,
    players,
    phase: "lobby",
    dealHistory: [],
    cumulativeScores: Object.fromEntries(players.map((p) => [p.id, 0])),
    currentDeal: null,
    winnerId: null,
    isTiebreaker: false,
    tiedPlayerIds: null,
  };
}

export function beginDeal(state: GameState, rng?: () => number): GameState {
  return startDeal(state, rng);
}

export function finishDeal(state: GameState): GameState {
  const deal = state.currentDeal;
  if (!deal || deal.phase !== "scoring") {
    return state;
  }

  const result = scoreDeal(deal);
  const updatedScores = { ...state.cumulativeScores };
  for (const entry of result.scores) {
    updatedScores[entry.playerId] = (updatedScores[entry.playerId] ?? 0) + entry.totalDealScore;
  }

  const dealHistory = [...state.dealHistory, result];

  return {
    ...state,
    cumulativeScores: updatedScores,
    dealHistory,
    currentDeal: null,
  };
}

export function checkGameEnd(state: GameState): GameState {
  const { config, cumulativeScores, players, dealHistory } = state;

  if (config.modeConfig.mode === "firstTo100") {
    const anyOver100 = players.some((p) => cumulativeScores[p.id] >= WINNING_SCORE);
    if (!anyOver100) return { ...state, phase: "dealing" };
  } else {
    const totalDeals = config.modeConfig.rounds;
    if (dealHistory.length < totalDeals) return { ...state, phase: "dealing" };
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

function handleSelectBidCards(state: GameState, action: { playerId: PlayerId; cards: [Card, Card, Card] }): ActionResult {
  const deal = state.currentDeal;
  if (!deal || deal.phase !== "bidding") {
    return { valid: false, reason: "Not in bidding phase" };
  }

  const playerIndex = deal.players.findIndex((p) => p.playerId === action.playerId);
  if (playerIndex === -1) {
    return { valid: false, reason: "Player not found" };
  }

  const player = deal.players[playerIndex];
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

  const updatedPlayers = deal.players.map((p, i) =>
    i === playerIndex
      ? { ...p, hand: remainingHand, bidCards: action.cards, bid: bidValue as BidValue }
      : p,
  );

  const allBid = updatedPlayers.every((p) => p.bidCards !== null);

  const updatedDeal = {
    ...deal,
    players: updatedPlayers,
    phase: allBid ? ("premiumBidding" as const) : ("bidding" as const),
    turnIndex: allBid ? (deal.dealerIndex + 1) % deal.players.length : deal.turnIndex,
  };

  return {
    valid: true,
    state: { ...state, currentDeal: updatedDeal },
  };
}

function handleMakePremiumCall(state: GameState, action: { playerId: PlayerId; call: PremiumBidCall }): ActionResult {
  const deal = state.currentDeal;
  if (!deal) {
    return { valid: false, reason: "No active deal" };
  }

  const result = processPremiumCall(deal, action.playerId, action.call);
  if (!result.valid) {
    return { valid: false, reason: result.reason };
  }

  return {
    valid: true,
    state: { ...state, currentDeal: result.deal },
  };
}

function handlePlayCard(state: GameState, action: { playerId: PlayerId; card: Card }): ActionResult {
  const deal = state.currentDeal;
  if (!deal) {
    return { valid: false, reason: "No active deal" };
  }

  const result = playCard(deal, action.playerId, action.card);
  if (!result.valid) {
    return { valid: false, reason: result.reason };
  }

  return { valid: true, state: { ...state, currentDeal: result.deal } };
}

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
