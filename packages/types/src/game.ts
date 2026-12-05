/**
 * Game-level types: phases, modes, variant toggles, and trump determination.
 * GamePhase drives the engine's action validation — each phase defines what moves are legal.
 * GameModeConfig is a discriminated union so round-based carries its round count while first-to-100 doesn't.
 * @module
 */

import type { Suit } from "./card.js";
import type { PlayerCount } from "./player.js";

export type GamePhase =
  | "lobby"
  | "dealing"
  | "bidding"
  | "premiumBidding"
  | "playing"
  | "scoring"
  | "gameOver";

export type GameMode = "firstTo100" | "roundBased";

export type RoundCount = 3 | 6 | 9;

export interface FirstTo100Config {
  mode: "firstTo100";
}

export interface RoundBasedConfig {
  mode: "roundBased";
  rounds: RoundCount;
}

export type GameModeConfig = FirstTo100Config | RoundBasedConfig;

export type VariantId = "declarerChoosesTrump" | "additionalTiebreakerRounds";

export type VariantConfig = Partial<Record<VariantId, boolean>>;

export type SuccessCount = 0 | 1 | 2 | 3;

export interface GameConfig {
  modeConfig: GameModeConfig;
  variants: VariantConfig;
  playerCount: PlayerCount;
}

export const WINNING_SCORE = 100;

export const TRUMP_BY_SUCCESS_COUNT: Readonly<Record<SuccessCount, Suit>> = {
  0: "diamonds",
  1: "spades",
  2: "hearts",
  3: "clubs",
};
