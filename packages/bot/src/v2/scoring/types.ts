import type { Card, Suit, PlayerId } from "@ninety-nine/types";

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
