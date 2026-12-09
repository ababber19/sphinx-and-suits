import type { Rank } from "@ninety-nine/types";
import type { Profile, ScoringConstants } from "./types.js";

export const RANK_DISCARD_BIAS: Readonly<Record<Rank, number>> = {
  A: 0.70,
  K: 0.70,
  Q: 1.00,
  J: 1.25,
  "10": 1.25,
  "9": 1.25,
  "8": 1.00,
  "7": 0.90,
  "6": 0.90,
};

export const Q_MIN = 0.05;
export const Q_MAX = 0.95;
export const Q_UNKNOWN_MIN = 0.20;
export const Q_UNKNOWN_MAX = 0.60;
export const Q_BUST = 0.60;

export const HONOUR_BOOST = 1.0;
export const WANT_MAX = 0.95;

export const ENTRY_BASE = 0.35;
export const ENTRY_PER_WINNER = 0.20;
export const ENTRY_MAX = 0.90;

export const RUFF_CHANCES: readonly number[] = [1.2, 0.6, 0.2, 0];
export const RUFF_SUIT_NORM = 4;
export const RUFF_SUCCESS = 0.85;

export const GUARANTEED_WIN_T = 0.85;
export const GUARANTEED_LOSS_T = 0.15;

export const DECLARE_SAMPLES = 20;
export const WEIGHT_FLOOR = 0.05;

export const DEAD_BID_THRESHOLD = 1e-6;

export const NEUTRAL: Profile = {
  qTry: null,
  qLose: null,
  endplay: 0.30,
  underplayRate: 0.30,
};

export const DECLARED: Profile = {
  qTry: 0.85,
  qLose: 0.15,
  endplay: 0.50,
  underplayRate: 0.15,
};

export const REVEALED: Profile = {
  qTry: 1.00,
  qLose: 0.00,
  endplay: 0.80,
  underplayRate: 0.05,
};

export const DEFAULT_SCORING_CONSTANTS: ScoringConstants = {
  rankDiscardBias: RANK_DISCARD_BIAS,
  qMin: Q_MIN,
  qMax: Q_MAX,
  qUnknownMin: Q_UNKNOWN_MIN,
  qUnknownMax: Q_UNKNOWN_MAX,
  qBust: Q_BUST,
  honourBoost: HONOUR_BOOST,
  wantMax: WANT_MAX,
  entryBase: ENTRY_BASE,
  entryPerWinner: ENTRY_PER_WINNER,
  entryMax: ENTRY_MAX,
  ruffChances: RUFF_CHANCES,
  ruffSuitNorm: RUFF_SUIT_NORM,
  ruffSuccess: RUFF_SUCCESS,
  guaranteedWinT: GUARANTEED_WIN_T,
  guaranteedLossT: GUARANTEED_LOSS_T,
  declareSamples: DECLARE_SAMPLES,
  weightFloor: WEIGHT_FLOOR,
  deadBidThreshold: DEAD_BID_THRESHOLD,
  neutral: NEUTRAL,
  declared: DECLARED,
  revealed: REVEALED,
};

export function resolveConstants(overrides?: Partial<ScoringConstants>): ScoringConstants {
  if (!overrides) return DEFAULT_SCORING_CONSTANTS;
  return { ...DEFAULT_SCORING_CONSTANTS, ...overrides };
}
