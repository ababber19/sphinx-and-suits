import type { Card, Suit, Rank, PlayerId } from "@ninety-nine/types";

export interface ScoringContext {
  hand: Card[];
  opps: [PlayerId, PlayerId];
  trump: Suit | null;
  out: Card[];
  p: Map<PlayerId, Map<string, number>>;
  pDead: Map<string, number>;
  q: Map<PlayerId, number>;
}

export interface Profile {
  qTry: number | null;
  qLose: number | null;
  endplay: number;
  underplayRate: number;
}

export interface Assignment {
  pMatch: number;
  winners: Set<string>;
  pmf: number[];
}

export interface ScoringConstants {
  rankDiscardBias: Readonly<Record<Rank, number>>;
  qMin: number;
  qMax: number;
  qUnknownMin: number;
  qUnknownMax: number;
  qBust: number;
  honourBoost: number;
  wantMax: number;
  entryBase: number;
  entryPerWinner: number;
  entryMax: number;
  ruffChances: readonly number[];
  ruffSuitNorm: number;
  ruffSuccess: number;
  guaranteedWinT: number;
  guaranteedLossT: number;
  declareSamples: number;
  weightFloor: number;
  deadBidThreshold: number;
  neutral: Profile;
  declared: Profile;
  revealed: Profile;
}
