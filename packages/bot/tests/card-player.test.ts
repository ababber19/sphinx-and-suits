import { describe, it, expect } from "vitest";
import type { Card, Suit, Trick, TrickCard, Trump, PlayerId } from "@ninety-nine/types";
import { playCardRuleBased } from "../src/card-player.js";
import type { BotConfig, BotObservation } from "../src/types.js";
import { MEDIUM_CONFIG, EASY_CONFIG } from "../src/types.js";

function c(notation: string): Card {
  const suitMap: Record<string, Card["suit"]> = {
    c: "clubs", h: "hearts", s: "spades", d: "diamonds",
  };
  const rankMap: Record<string, Card["rank"]> = {
    A: "A", K: "K", Q: "Q", J: "J", T: "10", "10": "10", "9": "9", "8": "8", "7": "7", "6": "6",
  };
  const suitChar = notation[notation.length - 1];
  const rankStr = notation.slice(0, -1);
  return { suit: suitMap[suitChar], rank: rankMap[rankStr] };
}

function seededRng(seed: number): () => number {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function createObs(overrides: Partial<BotObservation> = {}): BotObservation {
  return ({
    myPlayerId: "p1",
    myHand: [],
    trump: "hearts" as Trump,
    myBid: 3,
    myTricksWon: 0,
    tricksRemaining: 9,
    knownVoids: new Map(),
    cardsPlayed: [],
    cardsRemaining: new Map([["p2", 9], ["p3", 9]]),
    highCardsOut: new Map([
      ["clubs" as Suit, []], ["hearts" as Suit, []], ["spades" as Suit, []], ["diamonds" as Suit, []],
    ]),
    opponentBids: new Map([["p2", null], ["p3", null]]),
    opponentRevealedHands: new Map([["p2", null], ["p3", null]]),
    premiumBid: { holder: null, type: null },
    cumulativeScores: { p1: 0, p2: 0, p3: 0 },
    ...overrides,
  }) as BotObservation;
}

function makeTrick(cards: TrickCard[], trickNumber = 1): Trick {
  return {
    cards,
    leadPlayerId: cards[0].playerId,
    winnerId: null,
    trickNumber,
  };
}

describe("playCardRuleBased — leading", () => {
  it("leads a guaranteed winner when available", () => {
    const hand = [c("Ah"), c("Ks"), c("7d"), c("6c")];
    const obs = createObs({
      myHand: hand,
      cardsPlayed: [],
      myBid: 3,
      myTricksWon: 0,
    });
    const card = playCardRuleBased(hand, null, obs, MEDIUM_CONFIG, seededRng(42));
    expect(card.rank).toBe("A");
  });

  it("leads from longest non-trump suit when no guaranteed winner", () => {
    const hand = [c("Qs"), c("Js"), c("9s"), c("7d"), c("6c")];
    const obs = createObs({
      myHand: hand,
      cardsPlayed: [c("As"), c("Ks")],
      myBid: 2,
      myTricksWon: 0,
    });
    const card = playCardRuleBased(hand, null, obs, MEDIUM_CONFIG, seededRng(42));
    expect(card.suit).toBe("spades");
    expect(card.rank).toBe("Q");
  });

  it("leads lowest card as fallback when only trump remains", () => {
    const hand = [c("9h"), c("7h")];
    const obs = createObs({
      myHand: hand,
      cardsPlayed: [],
      myBid: 0,
      myTricksWon: 0,
      trump: "hearts",
    });
    const card = playCardRuleBased(hand, null, obs, MEDIUM_CONFIG, seededRng(42));
    expect(card).toEqual(c("7h"));
  });
});

describe("playCardRuleBased — following suit", () => {
  it("wins cheaply when needing tricks", () => {
    const trick = makeTrick([
      { playerId: "p2", card: c("Qs") },
    ]);
    const hand = [c("As"), c("Ks"), c("9s")];
    const legalMoves = [c("As"), c("Ks"), c("9s")];
    const obs = createObs({
      myHand: hand,
      myBid: 3,
      myTricksWon: 0,
    });
    const card = playCardRuleBased(hand, trick, obs, MEDIUM_CONFIG, seededRng(42), legalMoves);
    expect(card).toEqual(c("Ks"));
  });

  it("ducks when at or above bid", () => {
    const trick = makeTrick([
      { playerId: "p2", card: c("Qs") },
    ]);
    const hand = [c("As"), c("Ks"), c("9s")];
    const legalMoves = [c("As"), c("Ks"), c("9s")];
    const obs = createObs({
      myHand: hand,
      myBid: 3,
      myTricksWon: 3,
    });
    const card = playCardRuleBased(hand, trick, obs, MEDIUM_CONFIG, seededRng(42), legalMoves);
    expect(card).toEqual(c("9s"));
  });

  it("blocks opponent near bid when awareness enabled", () => {
    const trick = makeTrick([
      { playerId: "p2", card: c("Ks") },
    ]);
    const hand = [c("As"), c("9s")];
    const legalMoves = [c("As"), c("9s")];
    const obs = createObs({
      myHand: hand,
      myBid: 3,
      myTricksWon: 3,
      opponentBids: new Map([
        ["p2", { bid: 5, tricksWon: 4 }],
        ["p3", null],
      ]),
    });
    const card = playCardRuleBased(hand, trick, obs, MEDIUM_CONFIG, seededRng(42), legalMoves);
    expect(card).toEqual(c("As"));
  });
});

describe("playCardRuleBased — can't follow suit", () => {
  it("trumps to win when needing tricks and no trump in trick", () => {
    const trick = makeTrick([
      { playerId: "p2", card: c("As") },
    ]);
    const hand = [c("9h"), c("7d"), c("6c")];
    const legalMoves = [c("9h"), c("7d"), c("6c")];
    const obs = createObs({
      myHand: hand,
      myBid: 3,
      myTricksWon: 0,
      trump: "hearts",
    });
    const card = playCardRuleBased(hand, trick, obs, MEDIUM_CONFIG, seededRng(42), legalMoves);
    expect(card).toEqual(c("9h"));
  });

  it("overtrumps with cheapest higher trump when trick already trumped", () => {
    const trick = makeTrick([
      { playerId: "p2", card: c("As") },
      { playerId: "p3", card: c("8h") },
    ]);
    const hand = [c("Jh"), c("6h"), c("7d")];
    const legalMoves = [c("Jh"), c("6h"), c("7d")];
    const obs = createObs({
      myHand: hand,
      myBid: 3,
      myTricksWon: 0,
      trump: "hearts",
    });
    const card = playCardRuleBased(hand, trick, obs, MEDIUM_CONFIG, seededRng(42), legalMoves);
    expect(card).toEqual(c("Jh"));
  });

  it("discards when trick already trumped and no higher trump available", () => {
    const trick = makeTrick([
      { playerId: "p2", card: c("As") },
      { playerId: "p3", card: c("Kh") },
    ]);
    const hand = [c("7h"), c("6h"), c("7d")];
    const legalMoves = [c("7h"), c("6h"), c("7d")];
    const obs = createObs({
      myHand: hand,
      myBid: 3,
      myTricksWon: 0,
      trump: "hearts",
    });
    const card = playCardRuleBased(hand, trick, obs, MEDIUM_CONFIG, seededRng(42), legalMoves);
    expect(card.suit).not.toBe("hearts");
  });

  it("discards low when not needing tricks", () => {
    const trick = makeTrick([
      { playerId: "p2", card: c("As") },
    ]);
    const hand = [c("9h"), c("7d"), c("6c")];
    const legalMoves = [c("9h"), c("7d"), c("6c")];
    const obs = createObs({
      myHand: hand,
      myBid: 3,
      myTricksWon: 4,
      trump: "hearts",
    });
    const card = playCardRuleBased(hand, trick, obs, MEDIUM_CONFIG, seededRng(42), legalMoves);
    expect(card.suit).not.toBe("hearts");
  });

  it("avoids overtrumping when not needing tricks", () => {
    const trick = makeTrick([
      { playerId: "p2", card: c("As") },
      { playerId: "p3", card: c("Kh") },
    ]);
    const hand = [c("Qh"), c("7d"), c("6c")];
    const legalMoves = [c("Qh"), c("7d"), c("6c")];
    const obs = createObs({
      myHand: hand,
      myBid: 2,
      myTricksWon: 3,
      trump: "hearts",
    });
    const card = playCardRuleBased(hand, trick, obs, MEDIUM_CONFIG, seededRng(42), legalMoves);
    expect(card.suit).not.toBe("hearts");
  });
});

describe("playCardRuleBased — single legal move", () => {
  it("plays the only legal card", () => {
    const hand = [c("As")];
    const card = playCardRuleBased(hand, null, createObs({ myHand: hand }), MEDIUM_CONFIG, seededRng(42), [c("As")]);
    expect(card).toEqual(c("As"));
  });
});

describe("playCardRuleBased — random downgrade (easy)", () => {
  it("sometimes plays a random card instead of the optimal one", () => {
    const hand = [c("As"), c("Ks"), c("9s"), c("6s")];
    const obs = createObs({ myHand: hand, myBid: 3, myTricksWon: 0 });

    let randomCount = 0;
    const trials = 100;
    for (let i = 0; i < trials; i++) {
      const card = playCardRuleBased(hand, null, obs, EASY_CONFIG, seededRng(i));
      if (card.rank !== "A") randomCount++;
    }
    expect(randomCount).toBeGreaterThan(0);
    expect(randomCount).toBeLessThan(trials);
  });
});
