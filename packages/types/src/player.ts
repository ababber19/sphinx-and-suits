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
