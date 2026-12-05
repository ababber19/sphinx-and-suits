import type {
  Card,
  Suit,
  Rank,
  PlayerId,
  PlayerInfo,
  PlayerHandState,
  RoundState,
  GameState,
  GameConfig,
} from "@ninety-nine/types";

const SUIT_ABBREV: Record<string, Suit> = {
  c: "clubs",
  h: "hearts",
  s: "spades",
  d: "diamonds",
};

const RANK_ABBREV: Record<string, Rank> = {
  A: "A",
  K: "K",
  Q: "Q",
  J: "J",
  "10": "10",
  T: "10",
  "9": "9",
  "8": "8",
  "7": "7",
  "6": "6",
};

/**
 * Terse card shorthand: c("Ah") → { suit: "hearts", rank: "A" }
 * Format: rank + suit abbreviation (c/h/s/d)
 * Use "T" or "10" for ten: c("Th") or c("10h")
 */
export function c(notation: string): Card {
  const suitChar = notation[notation.length - 1];
  const rankStr = notation.slice(0, -1);
  const suit = SUIT_ABBREV[suitChar];
  const rank = RANK_ABBREV[rankStr];
  if (!suit) throw new Error(`Invalid suit abbreviation: "${suitChar}" in "${notation}"`);
  if (!rank) throw new Error(`Invalid rank abbreviation: "${rankStr}" in "${notation}"`);
  return { suit, rank };
}

export function cards(...notations: string[]): Card[] {
  return notations.map(c);
}

export function seededRng(seed: number): () => number {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const DEFAULT_PLAYER_IDS: PlayerId[] = ["p1", "p2", "p3"];

export function createPlayers(ids: PlayerId[] = DEFAULT_PLAYER_IDS): PlayerInfo[] {
  return ids.map((id, i) => ({
    id,
    name: `Player ${i + 1}`,
    isBot: false,
  }));
}

export function createPlayerHandState(
  playerId: PlayerId,
  overrides: Partial<PlayerHandState> = {},
): PlayerHandState {
  return {
    playerId,
    hand: [],
    bidCards: null,
    bid: null,
    premiumCall: null,
    tricksWon: 0,
    ...overrides,
  };
}

export function createRoundState(overrides: Partial<RoundState> = {}): RoundState {
  return {
    roundNumber: 1,
    phase: "bidding",
    dealerIndex: 0,
    trump: null,
    players: DEFAULT_PLAYER_IDS.map((id) => createPlayerHandState(id)),
    currentTrick: null,
    completedTricks: [],
    premiumBid: { holder: null, type: null },
    turnIndex: 1,
    ...overrides,
  };
}

export function createGameConfig(overrides: Partial<GameConfig> = {}): GameConfig {
  return {
    modeConfig: { mode: "firstTo100" },
    variants: {},
    playerCount: 3,
    ...overrides,
  };
}

export function createGameState(overrides: Partial<GameState> = {}): GameState {
  const players = overrides.players ?? createPlayers();
  return {
    config: createGameConfig(),
    players,
    phase: "lobby",
    roundHistory: [],
    cumulativeScores: Object.fromEntries(players.map((p) => [p.id, 0])),
    currentRound: null,
    winnerId: null,
    isTiebreaker: false,
    tiedPlayerIds: null,
    ...overrides,
  };
}
