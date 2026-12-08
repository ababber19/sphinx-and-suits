import { create } from "zustand";
import type { GameState, GameConfig, PlayerView, PlayerAction, PlayerId, Card, BotDifficulty } from "@ninety-nine/types";
import { BID_CARD_COUNT, PLAYER_COUNT } from "@ninety-nine/types";
import { createGame, beginRound, applyAction, finishRound, checkGameEnd, toPlayerView, getLegalPlays, getValidPremiumCalls, getNextPremiumBidder } from "@ninety-nine/game-engine";
import { BOT_CONFIGS, buildObservation, selectBidCards, playCardRuleBased, makePremiumCall, chooseActionV2, DEFAULT_V2_CONFIG } from "@ninety-nine/bot";
import type { BotConfig } from "@ninety-nine/bot";

export type BotMode = "manual" | "random" | BotDifficulty;

export interface ActionLogEntry {
  message: string;
  timestamp: number;
}

export interface GameStore {
  gameState: GameState | null;
  playerView: PlayerView | null;
  debugMode: boolean;
  controlledPlayer: PlayerId;
  actionLog: ActionLogEntry[];
  botModes: Record<string, BotMode>;
  botExpectedTricks: Record<string, number>;

  startGame: (config: GameConfig, botSetup?: Record<string, BotMode>) => void;
  dispatch: (action: PlayerAction) => void;
  beginRound: () => void;
  advanceFromDealing: () => void;
  finishRound: () => void;
  switchPlayer: (playerId: PlayerId) => void;
  toggleDebugMode: () => void;
  setBotMode: (playerId: PlayerId, mode: BotMode) => void;
}

function defaultPlayers(): { id: PlayerId; name: string; isBot: boolean }[] {
  return Array.from({ length: PLAYER_COUNT }, (_, i) => ({
    id: `player-${i}`,
    name: `Player ${i}`,
    isBot: false,
  }));
}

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

function recomputeView(gameState: GameState, controlledPlayer: PlayerId): PlayerView | null {
  if (!gameState) return null;
  return toPlayerView(gameState, controlledPlayer);
}

function isManual(botModes: Record<string, BotMode>, playerId: string): boolean {
  return !botModes[playerId] || botModes[playerId] === "manual";
}

// --- Random bot helpers ---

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

function generateRandomAction(state: GameState, playerId: PlayerId): PlayerAction | null {
  const round = state.currentRound;
  if (!round) return null;

  if (round.phase === "bidding") {
    const player = round.players.find((p) => p.playerId === playerId);
    if (!player || player.bidCards !== null) return null;
    const cards = pickN(player.hand, BID_CARD_COUNT) as [Card, Card, Card];
    return { type: "selectBidCards", playerId, cards };
  }

  if (round.phase === "premiumBidding") {
    const nextBidder = getNextPremiumBidder(round);
    if (nextBidder !== playerId) return null;
    const validCalls = getValidPremiumCalls(round);
    return { type: "makePremiumCall", playerId, call: pick(validCalls) };
  }

  if (round.phase === "playing") {
    const activePlayer = round.players[round.turnIndex];
    if (!activePlayer || activePlayer.playerId !== playerId) return null;
    const legal = getLegalPlays(activePlayer.hand, round.currentTrick);
    if (legal.length === 0) return null;
    return { type: "playCard", playerId, card: pick(legal) };
  }

  return null;
}

// --- Real bot logic ---

function generateSmartAction(
  state: GameState,
  playerId: PlayerId,
  config: BotConfig,
  expectedTricksMap: Record<string, number>,
): { action: PlayerAction; expectedTricks?: number } | null {
  const round = state.currentRound;
  if (!round) return null;

  const view = toPlayerView(state, playerId);
  const rng = Math.random;

  if (round.phase === "bidding") {
    const player = round.players.find((p) => p.playerId === playerId);
    if (!player || player.bidCards !== null) return null;
    const result = selectBidCards(player.hand, round.trump, config, rng);
    return {
      action: { type: "selectBidCards", playerId, cards: result.bidCards },
      expectedTricks: result.expectedTricks,
    };
  }

  if (round.phase === "premiumBidding") {
    const nextBidder = getNextPremiumBidder(round);
    if (nextBidder !== playerId) return null;
    const obs = buildObservation(view);
    const expectedTricks = expectedTricksMap[playerId] ?? 0;
    const call = makePremiumCall(obs, config, rng, expectedTricks);
    return {
      action: { type: "makePremiumCall", playerId, call },
    };
  }

  if (round.phase === "playing") {
    const activePlayer = round.players[round.turnIndex];
    if (!activePlayer || activePlayer.playerId !== playerId) return null;
    const obs = buildObservation(view);
    const card = playCardRuleBased(activePlayer.hand, round.currentTrick, obs, config, rng);
    return {
      action: { type: "playCard", playerId, card },
    };
  }

  return null;
}

// --- Unified bot scheduling ---

function findNextBotToAct(state: GameState, botModes: Record<string, BotMode>): PlayerId | null {
  const round = state.currentRound;
  if (!round) return null;

  if (round.phase === "bidding") {
    const unbid = round.players.find((p) => p.bidCards === null && !isManual(botModes, p.playerId));
    return unbid?.playerId ?? null;
  }

  if (round.phase === "premiumBidding") {
    const nextBidder = getNextPremiumBidder(round);
    if (nextBidder && !isManual(botModes, nextBidder)) return nextBidder;
    return null;
  }

  if (round.phase === "playing") {
    const active = round.players[round.turnIndex];
    if (active && !isManual(botModes, active.playerId)) return active.playerId;
    return null;
  }

  return null;
}

let botTimer: ReturnType<typeof setTimeout> | null = null;

function scheduleBotTurn() {
  if (botTimer) clearTimeout(botTimer);
  botTimer = setTimeout(() => {
    botTimer = null;
    const { gameState, botModes, botExpectedTricks } = useGameStore.getState();
    if (!gameState) return;

    const botId = findNextBotToAct(gameState, botModes);
    if (!botId) return;

    const mode = botModes[botId];

    if (mode === "random") {
      const action = generateRandomAction(gameState, botId);
      if (action) useGameStore.getState().dispatch(action);
      return;
    }

    if (mode === "hard") {
      const view = toPlayerView(gameState, botId);
      const decision = chooseActionV2(view, DEFAULT_V2_CONFIG);
      useGameStore.getState().dispatch(decision.action);
      return;
    }

    const config = BOT_CONFIGS[mode as BotDifficulty];
    const result = generateSmartAction(gameState, botId, config, botExpectedTricks);
    if (result) {
      if (result.expectedTricks !== undefined) {
        useGameStore.setState((s) => ({
          botExpectedTricks: { ...s.botExpectedTricks, [botId]: result.expectedTricks! },
        }));
      }
      useGameStore.getState().dispatch(result.action);
    }
  }, 400);
}

function hasBots(botModes: Record<string, BotMode>): boolean {
  return Object.values(botModes).some((m) => m !== "manual");
}

export const useGameStore = create<GameStore>((set, get) => ({
  gameState: null,
  playerView: null,
  debugMode: true,
  controlledPlayer: "player-0",
  actionLog: [],
  botModes: {},
  botExpectedTricks: {},

  startGame: (config, botSetup) => {
    const players = defaultPlayers();
    let state = createGame(config, players);
    state = beginRound(state);
    const view = recomputeView(state, get().controlledPlayer);

    const modes: Record<string, BotMode> = {};
    for (const p of players) {
      modes[p.id] = botSetup?.[p.id] ?? "manual";
    }

    set({
      gameState: state,
      playerView: view,
      actionLog: [],
      botModes: modes,
      botExpectedTricks: {},
    });
  },

  dispatch: (action) => {
    const { gameState, controlledPlayer, botModes } = get();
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
        const nextUnbid = round.players.find((p) => p.bidCards === null && isManual(botModes, p.playerId));
        if (nextUnbid) nextControlled = nextUnbid.playerId;
      } else if (action.type === "makePremiumCall" && round.phase === "premiumBidding") {
        const nextCaller = round.players.find((p) => p.premiumCall === null && isManual(botModes, p.playerId));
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
    if (hasBots(get().botModes)) scheduleBotTurn();
  },

  beginRound: () => {
    const { gameState, controlledPlayer } = get();
    if (!gameState) return;
    const state = beginRound(gameState);
    const view = recomputeView(state, controlledPlayer);
    set({ gameState: state, playerView: view, botExpectedTricks: {} });
  },

  advanceFromDealing: () => {
    const { gameState, controlledPlayer } = get();
    if (!gameState || gameState.phase !== "dealing" || !gameState.currentRound) return;
    const state = { ...gameState, phase: gameState.currentRound.phase };
    const view = recomputeView(state, controlledPlayer);
    set({ gameState: state, playerView: view });
    if (hasBots(get().botModes)) scheduleBotTurn();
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

  setBotMode: (playerId, mode) => {
    set((s) => ({
      botModes: { ...s.botModes, [playerId]: mode },
    }));
    if (mode !== "manual") scheduleBotTurn();
  },
}));
