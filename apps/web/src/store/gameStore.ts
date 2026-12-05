import { create } from "zustand";
import type { GameState, GameConfig, PlayerView, PlayerAction, PlayerId, Card } from "@ninety-nine/types";
import { BID_CARD_COUNT, PLAYER_COUNT } from "@ninety-nine/types";
import { createGame, beginRound, applyAction, finishRound, checkGameEnd, toPlayerView, getLegalPlays, getValidPremiumCalls, getNextPremiumBidder } from "@ninety-nine/game-engine";

/** One entry in the debug action log, recording what happened and when. */
export interface ActionLogEntry {
  /** Human-readable description of the action (e.g. "Player 1 played Ah"). */
  message: string;
  /** Timestamp for display ordering. */
  timestamp: number;
}

export interface GameStore {
  gameState: GameState | null;
  playerView: PlayerView | null;
  debugMode: boolean;
  controlledPlayer: PlayerId;
  actionLog: ActionLogEntry[];
  autoBots: boolean;
  humanPlayer: PlayerId;

  startGame: (config: GameConfig) => void;
  dispatch: (action: PlayerAction) => void;
  beginRound: () => void;
  advanceFromDealing: () => void;
  finishRound: () => void;
  switchPlayer: (playerId: PlayerId) => void;
  toggleDebugMode: () => void;
  toggleAutoBots: () => void;
}

/** Builds a default 3-player roster with placeholder names. */
function defaultPlayers(): { id: PlayerId; name: string; isBot: boolean }[] {
  return Array.from({ length: PLAYER_COUNT }, (_, i) => ({
    id: `player-${i}`,
    name: `Player ${i}`,
    isBot: false,
  }));
}

/** Formats a PlayerAction into a human-readable log message. */
function describeAction(action: PlayerAction): string {
  switch (action.type) {
    case "selectBidCards": {
      const cards = action.cards.map((c) => `${c.rank}${c.suit[0]}`).join(", ");
      return `${action.playerId} bid with [${cards}]`;
    }
    case "makePremiumCall":
      return `${action.playerId} called ${action.call}`;
    case "playCard":
      return `${action.playerId} played ${action.card.rank}${action.card.suit[0]}`;
  }
}

/** Recomputes the player view from the current game state. */
function recomputeView(gameState: GameState, controlledPlayer: PlayerId): PlayerView | null {
  if (!gameState) return null;
  return toPlayerView(gameState, controlledPlayer);
}

function pick<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

function pickN<T>(arr: T[], n: number): T[] {
  const copy = [...arr];
  const result: T[] = [];
  for (let i = 0; i < n && copy.length > 0; i++) {
    const idx = Math.floor(Math.random() * copy.length);
    result.push(copy.splice(idx, 1)[0]);
  }
  return result;
}

function generateBotAction(state: GameState, humanPlayer: PlayerId): PlayerAction | null {
  const round = state.currentRound;
  if (!round) return null;

  if (round.phase === "bidding") {
    const player = round.players.find((p) => p.bidCards === null && p.playerId !== humanPlayer);
    if (!player) return null;
    const cards = pickN(player.hand, BID_CARD_COUNT) as [Card, Card, Card];
    return { type: "selectBidCards", playerId: player.playerId, cards };
  }

  if (round.phase === "premiumBidding") {
    const nextBidder = getNextPremiumBidder(round);
    if (!nextBidder || nextBidder === humanPlayer) return null;
    const validCalls = getValidPremiumCalls(round);
    return { type: "makePremiumCall", playerId: nextBidder, call: pick(validCalls) };
  }

  if (round.phase === "playing") {
    const activePlayer = round.players[round.turnIndex];
    if (!activePlayer || activePlayer.playerId === humanPlayer) return null;
    const legal = getLegalPlays(activePlayer.hand, round.currentTrick);
    if (legal.length === 0) return null;
    return { type: "playCard", playerId: activePlayer.playerId, card: pick(legal) };
  }

  return null;
}

let botTimer: ReturnType<typeof setTimeout> | null = null;

function scheduleBotAction() {
  if (botTimer) clearTimeout(botTimer);
  botTimer = setTimeout(() => {
    botTimer = null;
    const { autoBots, gameState, humanPlayer } = useGameStore.getState();
    if (!autoBots || !gameState) return;
    const action = generateBotAction(gameState, humanPlayer);
    if (action) useGameStore.getState().dispatch(action);
  }, 400);
}

export const useGameStore = create<GameStore>((set, get) => ({
  gameState: null,
  playerView: null,
  debugMode: true,
  controlledPlayer: "player-0",
  actionLog: [],
  autoBots: false,
  humanPlayer: "player-0" as PlayerId,

  startGame: (config) => {
    const players = defaultPlayers();
    let state = createGame(config, players);
    state = beginRound(state);
    const view = recomputeView(state, get().controlledPlayer);
    set({ gameState: state, playerView: view, actionLog: [] });
  },

  dispatch: (action) => {
    const { gameState, controlledPlayer } = get();
    if (!gameState) return;

    const result = applyAction(gameState, action);
    if (!result.valid) {
      console.warn("Invalid action:", result.reason);
      return;
    }

    let nextControlled = controlledPlayer;
    const { debugMode } = get();
    if (debugMode && result.state.currentRound) {
      const round = result.state.currentRound;
      if (action.type === "selectBidCards" && round.phase === "bidding") {
        const nextUnbid = round.players.find((p) => p.bidCards === null);
        if (nextUnbid) nextControlled = nextUnbid.playerId;
      } else if (action.type === "makePremiumCall" && round.phase === "premiumBidding") {
        const nextCaller = round.players.find((p) => p.premiumCall === null);
        if (nextCaller) nextControlled = nextCaller.playerId;
      }
    }

    const view = recomputeView(result.state, nextControlled);
    const entry: ActionLogEntry = { message: describeAction(action), timestamp: Date.now() };
    set((s) => ({
      gameState: result.state,
      playerView: view,
      controlledPlayer: nextControlled,
      actionLog: [entry, ...s.actionLog],
    }));
    if (get().autoBots) scheduleBotAction();
  },

  beginRound: () => {
    const { gameState, controlledPlayer } = get();
    if (!gameState) return;

    const state = beginRound(gameState);
    const view = recomputeView(state, controlledPlayer);
    set({ gameState: state, playerView: view });
  },

  advanceFromDealing: () => {
    const { gameState, controlledPlayer } = get();
    if (!gameState || gameState.phase !== "dealing" || !gameState.currentRound) return;

    const state = { ...gameState, phase: gameState.currentRound.phase };
    const view = recomputeView(state, controlledPlayer);
    set({ gameState: state, playerView: view });
    if (get().autoBots) scheduleBotAction();
  },

  finishRound: () => {
    const { gameState, controlledPlayer } = get();
    if (!gameState) return;

    let state = finishRound(gameState);
    state = checkGameEnd(state);
    const view = recomputeView(state, controlledPlayer);
    set({ gameState: state, playerView: view });
  },

  switchPlayer: (playerId) => {
    const { gameState } = get();
    const view = gameState ? recomputeView(gameState, playerId) : null;
    set({ controlledPlayer: playerId, playerView: view });
  },

  toggleDebugMode: () => {
    set((s) => ({ debugMode: !s.debugMode }));
  },

  toggleAutoBots: () => {
    const next = !get().autoBots;
    set({ autoBots: next });
    if (next) scheduleBotAction();
  },
}));
