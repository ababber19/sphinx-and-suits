import { describe, it, expect } from "vitest";
import type { PlayerView, Trick, OpponentView } from "@ninety-nine/types";
import { buildObservation } from "../src/observation.js";

function c(notation: string): { suit: "clubs" | "hearts" | "spades" | "diamonds"; rank: "A" | "K" | "Q" | "J" | "10" | "9" | "8" | "7" | "6" } {
  const suitMap: Record<string, "clubs" | "hearts" | "spades" | "diamonds"> = {
    c: "clubs", h: "hearts", s: "spades", d: "diamonds",
  };
  const rankMap: Record<string, "A" | "K" | "Q" | "J" | "10" | "9" | "8" | "7" | "6"> = {
    A: "A", K: "K", Q: "Q", J: "J", T: "10", "10": "10", "9": "9", "8": "8", "7": "7", "6": "6",
  };
  const suitChar = notation[notation.length - 1];
  const rankStr = notation.slice(0, -1);
  return { suit: suitMap[suitChar], rank: rankMap[rankStr] };
}

function createTestView(overrides: Partial<PlayerView> = {}): PlayerView {
  return ({
    playerId: "p1",
    name: "Bot 1",
    hand: [],
    bidCards: null,
    bid: null,
    premiumCall: null,
    opponents: [
      { playerId: "p2", name: "Bot 2", isBot: true, cardCount: 9, bidCards: null, bid: null, hand: null, premiumCall: null, tricksWon: 0 },
      { playerId: "p3", name: "Bot 3", isBot: true, cardCount: 9, bidCards: null, bid: null, hand: null, premiumCall: null, tricksWon: 0 },
    ],
    currentTrick: null,
    completedTricks: [],
    trump: "hearts",
    phase: "playing",
    roundNumber: 1,
    dealerIndex: 0,
    turnIndex: 0,
    isMyTurn: true,
    legalMoves: null,
    validPremiumCalls: null,
    premiumBid: { holder: null, type: null },
    cumulativeScores: { p1: 0, p2: 0, p3: 0 },
    roundHistory: [],
    config: { modeConfig: { mode: "firstTo100" }, variants: {}, playerCount: 3 },
    winnerId: null,
    isTiebreaker: false,
    ...overrides,
  }) as PlayerView;
}

describe("buildObservation", () => {
  it("returns correct basics for a fresh playing phase", () => {
    const hand = [c("Ah"), c("Kh"), c("Qs"), c("Jd"), c("9c"), c("8c"), c("7d"), c("6s"), c("6d")];
    const view = createTestView({ hand, bid: 4 });
    const obs = buildObservation(view);

    expect(obs.myHand).toEqual(hand);
    expect(obs.trump).toBe("hearts");
    expect(obs.myBid).toBe(4);
    expect(obs.myTricksWon).toBe(0);
    expect(obs.tricksRemaining).toBe(9);
    expect(obs.cardsPlayed).toEqual([]);
  });

  it("counts tricks won by the bot", () => {
    const completedTricks: Trick[] = [
      { cards: [{ playerId: "p1", card: c("Ah") }, { playerId: "p2", card: c("Kh") }, { playerId: "p3", card: c("Qh") }], leadPlayerId: "p1", winnerId: "p1", trickNumber: 1 },
      { cards: [{ playerId: "p1", card: c("As") }, { playerId: "p2", card: c("Ks") }, { playerId: "p3", card: c("Qs") }], leadPlayerId: "p1", winnerId: "p1", trickNumber: 2 },
      { cards: [{ playerId: "p1", card: c("6d") }, { playerId: "p2", card: c("Ad") }, { playerId: "p3", card: c("Kd") }], leadPlayerId: "p1", winnerId: "p2", trickNumber: 3 },
    ];
    const view = createTestView({ completedTricks, hand: [c("Jd"), c("9c"), c("8c"), c("7d"), c("6s"), c("6c")] });
    const obs = buildObservation(view);

    expect(obs.myTricksWon).toBe(2);
    expect(obs.tricksRemaining).toBe(6);
    expect(obs.cardsPlayed).toHaveLength(9);
  });

  it("detects voids from trick history", () => {
    const completedTricks: Trick[] = [
      {
        cards: [
          { playerId: "p1", card: c("Ah") },
          { playerId: "p2", card: c("9c") },
          { playerId: "p3", card: c("Kh") },
        ],
        leadPlayerId: "p1",
        winnerId: "p1",
        trickNumber: 1,
      },
    ];
    const view = createTestView({ completedTricks, hand: [c("Kh"), c("Qs")] });
    const obs = buildObservation(view);

    expect(obs.knownVoids.get("p2")!.has("hearts")).toBe(true);
    expect(obs.knownVoids.get("p3")!.has("hearts")).toBe(false);
  });

  it("detects voids from current trick", () => {
    const currentTrick: Trick = {
      cards: [
        { playerId: "p1", card: c("As") },
        { playerId: "p2", card: c("7d") },
      ],
      leadPlayerId: "p1",
      winnerId: null,
      trickNumber: 1,
    };
    const view = createTestView({ currentTrick, hand: [c("As")] });
    const obs = buildObservation(view);

    expect(obs.knownVoids.get("p2")!.has("spades")).toBe(true);
  });

  it("tracks cards remaining per opponent", () => {
    const opponents: OpponentView[] = [
      { playerId: "p2", name: "Bot 2", isBot: true, cardCount: 7, bidCards: null, bid: null, hand: null, premiumCall: null, tricksWon: 2 },
      { playerId: "p3", name: "Bot 3", isBot: true, cardCount: 6, bidCards: null, bid: null, hand: null, premiumCall: null, tricksWon: 3 },
    ];
    const view = createTestView({ opponents });
    const obs = buildObservation(view);

    expect(obs.cardsRemaining.get("p2")).toBe(7);
    expect(obs.cardsRemaining.get("p3")).toBe(6);
  });

  it("computes high cards out correctly", () => {
    const hand = [c("Ah"), c("Kh"), c("Qs"), c("Jd")];
    const completedTricks: Trick[] = [
      {
        cards: [
          { playerId: "p2", card: c("As") },
          { playerId: "p3", card: c("Ks") },
          { playerId: "p1", card: c("6s") },
        ],
        leadPlayerId: "p2",
        winnerId: "p2",
        trickNumber: 1,
      },
    ];
    const view = createTestView({ hand, completedTricks });
    const obs = buildObservation(view);

    expect(obs.highCardsOut.get("hearts")).toEqual([c("Qh")]);
    expect(obs.highCardsOut.get("spades")).toEqual([]);
    expect(obs.highCardsOut.get("clubs")).toEqual([c("Ac"), c("Kc"), c("Qc")]);
    expect(obs.highCardsOut.get("diamonds")).toEqual([c("Ad"), c("Kd"), c("Qd")]);
  });

  it("extracts opponent bids when declared", () => {
    const opponents: OpponentView[] = [
      { playerId: "p2", name: "Bot 2", isBot: true, cardCount: 9, bidCards: [c("Ac"), c("Kc"), c("Qc")], bid: 9, hand: null, premiumCall: "declare", tricksWon: 3 },
      { playerId: "p3", name: "Bot 3", isBot: true, cardCount: 9, bidCards: null, bid: null, hand: null, premiumCall: "pass", tricksWon: 1 },
    ];
    const view = createTestView({ opponents, premiumBid: { holder: "p2", type: "declare" } });
    const obs = buildObservation(view);

    expect(obs.opponentBids.get("p2")).toEqual({ bid: 9, tricksWon: 3 });
    expect(obs.opponentBids.get("p3")).toBeNull();
  });

  it("extracts revealed hands", () => {
    const revealedHand = [c("Ah"), c("Kh"), c("Qh"), c("Jh"), c("9h"), c("8h"), c("7h"), c("6h"), c("As")];
    const opponents: OpponentView[] = [
      { playerId: "p2", name: "Bot 2", isBot: true, cardCount: 9, bidCards: [c("Ac"), c("Kc"), c("Qc")], bid: 9, hand: revealedHand, premiumCall: "reveal", tricksWon: 0 },
      { playerId: "p3", name: "Bot 3", isBot: true, cardCount: 9, bidCards: null, bid: null, hand: null, premiumCall: null, tricksWon: 0 },
    ];
    const view = createTestView({ opponents });
    const obs = buildObservation(view);

    expect(obs.opponentRevealedHands.get("p2")).toEqual(revealedHand);
    expect(obs.opponentRevealedHands.get("p3")).toBeNull();
  });

  it("includes cards from current trick in cardsPlayed", () => {
    const currentTrick: Trick = {
      cards: [
        { playerId: "p2", card: c("Kd") },
      ],
      leadPlayerId: "p2",
      winnerId: null,
      trickNumber: 1,
    };
    const view = createTestView({ currentTrick, hand: [c("Ad")] });
    const obs = buildObservation(view);

    expect(obs.cardsPlayed).toHaveLength(1);
    expect(obs.cardsPlayed[0]).toEqual(c("Kd"));
  });
});
