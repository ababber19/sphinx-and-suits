import type { PlayerInfo, PlayerId, PlayerView } from "@ninety-nine/types";
import { PLAYER_COUNT } from "@ninety-nine/types";
import {
  createGame,
  beginRound,
  applyAction,
  finishRound,
  checkGameEnd,
  toPlayerView,
  getNextPremiumBidder,
  seededRng,
} from "@ninety-nine/game-engine";
import { chooseActionV2, chooseActionRandom, DEFAULT_V2_CONFIG } from "@ninety-nine/bot";
import type { BotDecisionV2, BotConfigV2 } from "@ninety-nine/bot";
import type {
  SimulationConfig,
  SeatConfig,
  SimulationResult,
  GameTrace,
  RoundTrace,
  DecisionTrace,
} from "./types.js";
import { BidWorkerPool } from "./worker-pool.js";

/** Canonical player IDs matching the game engine's convention. */
const PLAYER_IDS: PlayerId[] = Array.from(
  { length: PLAYER_COUNT },
  (_, i) => `player-${i}`,
);

/** Creates the 3 bot players used in every simulated game. */
function createPlayers(): PlayerInfo[] {
  return PLAYER_IDS.map((id, i) => ({
    id,
    name: `Bot ${i}`,
    isBot: true,
  }));
}

/** Maps a player ID to its seat index (0, 1, 2) for bot config lookup. */
function playerIndex(playerId: PlayerId): number {
  const idx = PLAYER_IDS.indexOf(playerId);
  if (idx === -1) throw new Error(`Unknown player: ${playerId}`);
  return idx;
}

/** Builds a full BotConfigV2 from a SeatConfig's partial overrides. */
function resolveBotConfig(seat: SeatConfig): BotConfigV2 {
  if (!seat.botConfig) return DEFAULT_V2_CONFIG;
  return { ...DEFAULT_V2_CONFIG, ...seat.botConfig };
}

/** Dispatches to the right bot based on seat type. */
function chooseBotAction(view: PlayerView, seat: SeatConfig): BotDecisionV2 {
  if (seat.type === "random") return chooseActionRandom(view);
  return chooseActionV2(view, resolveBotConfig(seat));
}

/**
 * Runs a single complete game and returns all traces.
 * Bids are computed from the same pre-bid state (simultaneous bidding).
 * When a worker pool is provided, the 3 bids per round run in parallel.
 */
export async function runGame(
  gameId: number,
  config: SimulationConfig,
  rng: () => number,
  pool?: BidWorkerPool,
): Promise<{ game: GameTrace; rounds: RoundTrace[]; decisions: DecisionTrace[] }> {
  const players = createPlayers();
  let state = createGame(config.gameConfig, players);

  const rounds: RoundTrace[] = [];
  const decisions: DecisionTrace[] = [];
  let decisionCounter = 0;

  while (state.phase !== "gameOver") {
    state = beginRound(state, rng);
    state = { ...state, phase: state.currentRound!.phase };

    // Bidding: compute all 3 bids from the same state (simultaneous), then apply
    if (state.currentRound!.phase === "bidding") {
      const preBidState = state;
      const playersNeedingBids = state.currentRound!.players.filter(
        (p) => p.bidCards === null,
      );

      let bidResults: { playerId: PlayerId; decision: BotDecisionV2 }[];

      if (pool) {
        // Parallel: dispatch all bids to worker pool concurrently
        const promises = playersNeedingBids.map((p) =>
          pool
            .computeBid(
              preBidState,
              p.playerId,
              config.seats[playerIndex(p.playerId)],
            )
            .then((decision) => ({ playerId: p.playerId, decision })),
        );
        bidResults = await Promise.all(promises);
      } else {
        // Sequential fallback (concurrency=1)
        bidResults = playersNeedingBids.map((p) => {
          const view = toPlayerView(preBidState, p.playerId);
          const seat = config.seats[playerIndex(p.playerId)];
          const decision = chooseBotAction(view, seat);
          return { playerId: p.playerId, decision };
        });
      }

      for (const { playerId, decision } of bidResults) {
        decisions.push({
          gameId,
          decisionId: decisionCounter++,
          roundNumber: state.currentRound!.roundNumber,
          trickNumber: null,
          phase: "bidding",
          playerId,
          decision,
        });

        const result = applyAction(state, decision.action);
        if (!result.valid) throw new Error(`Invalid bid: ${result.reason}`);
        state = result.state;
      }
    }

    while (state.currentRound!.phase === "premiumBidding") {
      const nextBidder = getNextPremiumBidder(state.currentRound!);
      if (!nextBidder) break;

      const view = toPlayerView(state, nextBidder);
      const seat = config.seats[playerIndex(nextBidder)];
      const decision = chooseBotAction(view, seat);

      decisions.push({
        gameId,
        decisionId: decisionCounter++,
        roundNumber: state.currentRound!.roundNumber,
        trickNumber: null,
        phase: "premiumBidding",
        playerId: nextBidder,
        decision,
      });

      const result = applyAction(state, decision.action);
      if (!result.valid)
        throw new Error(`Invalid premium call: ${result.reason}`);
      state = result.state;
    }

    while (state.currentRound!.phase === "playing") {
      const round = state.currentRound!;
      const activePlayer = round.players[round.turnIndex];
      const playerId = activePlayer.playerId;
      const trickNumber = round.completedTricks.length + 1;

      const view = toPlayerView(state, playerId);
      const seat = config.seats[playerIndex(playerId)];
      const decision = chooseBotAction(view, seat);

      decisions.push({
        gameId,
        decisionId: decisionCounter++,
        roundNumber: round.roundNumber,
        trickNumber,
        phase: "playing",
        playerId,
        decision,
      });

      const result = applyAction(state, decision.action);
      if (!result.valid)
        throw new Error(`Invalid card play: ${result.reason}`);
      state = result.state;
    }

    const dealerIndex = state.currentRound!.dealerIndex;
    state = finishRound(state);
    state = checkGameEnd(state);

    const lastRound = state.roundHistory[state.roundHistory.length - 1];
    rounds.push({ gameId, roundResult: lastRound, dealerIndex });
  }

  const game: GameTrace = {
    gameId,
    winnerId: state.winnerId,
    finalScores: { ...state.cumulativeScores },
    roundsPlayed: state.roundHistory.length,
    isTiebreaker: state.isTiebreaker,
  };

  return { game, rounds, decisions };
}

/** Runs the full simulation, dispatching games to worker threads when concurrency > 1. */
export async function runSimulation(
  config: SimulationConfig,
  onProgress?: (completed: number, total: number) => void,
): Promise<SimulationResult> {
  if (config.concurrency <= 1) {
    return runSequential(config, onProgress);
  }
  return runParallel(config, onProgress);
}

/** Sequential fallback for single-threaded runs. No worker pool. */
async function runSequential(
  config: SimulationConfig,
  onProgress?: (completed: number, total: number) => void,
): Promise<SimulationResult> {
  const allGames: GameTrace[] = [];
  const allRounds: RoundTrace[] = [];
  const allDecisions: DecisionTrace[] = [];

  for (let i = 0; i < config.gameCount; i++) {
    const rng =
      config.seed !== null ? seededRng(config.seed + i) : seededRng(Date.now() + i);

    const { game, rounds, decisions } = await runGame(i, config, rng);

    const offset = allDecisions.length;
    for (const d of decisions) {
      d.decisionId += offset;
    }

    allGames.push(game);
    allRounds.push(...rounds);
    allDecisions.push(...decisions);

    if (onProgress && (i + 1) % 10 === 0) {
      onProgress(i + 1, config.gameCount);
    }
  }

  return { config, games: allGames, rounds: allRounds, decisions: allDecisions };
}

/**
 * Runs games in parallel using a shared worker pool.
 * Both game-level (multiple games at once) and bid-level (3 bids per round)
 * parallelism share the same pool.
 *
 * Uses a chain-based executor: we start N chains that each run games
 * sequentially, pulling the next game ID from a shared counter. This keeps
 * exactly `concurrency` games in flight at any time.
 */
async function runParallel(
  config: SimulationConfig,
  onProgress?: (completed: number, total: number) => void,
): Promise<SimulationResult> {
  const pool = new BidWorkerPool(config.concurrency);

  try {
    const results = new Map<
      number,
      { game: GameTrace; rounds: RoundTrace[]; decisions: DecisionTrace[] }
    >();
    let completed = 0;
    let nextGameId = 0;

    async function runChain(): Promise<void> {
      while (nextGameId < config.gameCount) {
        const gameId = nextGameId++;
        const rng =
          config.seed !== null
            ? seededRng(config.seed + gameId)
            : seededRng(Date.now() + gameId);

        const result = await runGame(gameId, config, rng, pool);
        results.set(gameId, result);
        completed++;
        if (onProgress) onProgress(completed, config.gameCount);
      }
    }

    // Launch concurrent chains, each pulling games from the shared counter
    const chainCount = Math.min(config.concurrency, config.gameCount);
    const chains: Promise<void>[] = [];
    for (let i = 0; i < chainCount; i++) {
      chains.push(runChain());
    }
    await Promise.all(chains);

    // Assemble results in game order
    const allGames: GameTrace[] = [];
    const allRounds: RoundTrace[] = [];
    const allDecisions: DecisionTrace[] = [];

    for (let i = 0; i < config.gameCount; i++) {
      const { game, rounds, decisions } = results.get(i)!;
      const offset = allDecisions.length;
      for (const d of decisions) {
        d.decisionId += offset;
      }
      allGames.push(game);
      allRounds.push(...rounds);
      allDecisions.push(...decisions);
    }

    return { config, games: allGames, rounds: allRounds, decisions: allDecisions };
  } finally {
    await pool.shutdown();
  }
}
