import type { GameConfig, PlayerId } from "@ninety-nine/types";
import type { BotConfigV2, BotDecisionV2 } from "@ninety-nine/bot";
import type { RoundResult } from "@ninety-nine/types";

/** Per-seat bot configuration for the eval. */
export interface SeatConfig {
  /** Which bot implementation to use. */
  type: "random" | "v2";
  /** Partial BotConfigV2 overrides (v2 only). Merged onto DEFAULT_V2_CONFIG. */
  botConfig?: Partial<BotConfigV2>;
}

/** Full configuration for a simulation run. Every field has a CLI default; see cli.ts. */
export interface SimulationConfig {
  /** Number of games to simulate. */
  gameCount: number;
  /** Game rules: mode (firstTo100 or roundBased), variants, player count. */
  gameConfig: GameConfig;
  /** Bot configuration per seat, indexed by player position (0, 1, 2). */
  seats: [SeatConfig, SeatConfig, SeatConfig];
  /** RNG seed for reproducibility. null = non-deterministic (seed derived from Date.now). */
  seed: number | null;
  /** Number of parallel workers. Reserved for future use — currently single-threaded. */
  concurrency: number;
  /** Directory where CSVs and config.json are written. */
  outputDir: string;
}

/** One bot decision point captured during simulation. Contains the full observation and decision for analysis. */
export interface DecisionTrace {
  gameId: number;
  /** Globally unique within the simulation run. */
  decisionId: number;
  roundNumber: number;
  /** Current trick number (1-based) during playing phase, null otherwise. */
  trickNumber: number | null;
  phase: "bidding" | "premiumBidding" | "playing";
  playerId: PlayerId;
  /** The bot's full decision: chosen action, plan, observation snapshot, and debug data. */
  decision: BotDecisionV2;
}

/** One completed round captured during simulation. */
export interface RoundTrace {
  gameId: number;
  /** Engine's RoundResult with scores, tricks, trump, and premium bid info. */
  roundResult: RoundResult;
  /** Index of the dealer this round, used to derive seat positions in the CSV. */
  dealerIndex: number;
}

/** One completed game captured during simulation. */
export interface GameTrace {
  gameId: number;
  /** Winning player's ID, or null if the game ended in a draw. */
  winnerId: PlayerId | null;
  finalScores: Record<PlayerId, number>;
  roundsPlayed: number;
  /** Whether the game went to a tiebreaker round. */
  isTiebreaker: boolean;
}

/** Aggregated output of a full simulation run. Fed to the CSV writer. */
export interface SimulationResult {
  config: SimulationConfig;
  games: GameTrace[];
  rounds: RoundTrace[];
  decisions: DecisionTrace[];
}
