/**
 * Player identity, bot configuration, and the fixed 3-player count.
 * BotPlayerInfo narrows isBot to `true` so it works as a type guard.
 * PlayerCount is literal `3` — will widen to `2 | 3 | 4` when variants land.
 * @module
 */

export type PlayerId = string;

export type BotDifficulty = "easy" | "medium" | "hard";

export interface PlayerInfo {
  id: PlayerId;
  name: string;
  isBot: boolean;
}

export interface BotPlayerInfo extends PlayerInfo {
  isBot: true;
  difficulty: BotDifficulty;
}

export type PlayerCount = 3;

export const PLAYER_COUNT: PlayerCount = 3;
