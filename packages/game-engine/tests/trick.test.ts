import { describe, it, expect } from "vitest";
import { getLegalPlays, getTrickWinner, playCard } from "../src/trick.js";
import { c, cards, createRoundState, createPlayerHandState } from "./test-helpers.js";
import type { Trick } from "@ninety-nine/types";

function mkTrick(cardSpecs: [string, string][], leadPlayerId?: string): Trick {
  const trickCards = cardSpecs.map(([pid, card]) => ({
    playerId: pid,
    card: c(card),
  }));
  return {
    cards: trickCards,
    leadPlayerId: leadPlayerId ?? trickCards[0]?.playerId ?? "p1",
    winnerId: null,
    trickNumber: 1,
  };
}

describe("getLegalPlays", () => {
  it("allows any card when leading", () => {
    const hand = cards("Ah", "Ks", "Qd");
    expect(getLegalPlays(hand, null)).toEqual(hand);
  });

  it("allows any card when trick is empty", () => {
    const hand = cards("Ah", "Ks", "Qd");
    const trick: Trick = { cards: [], leadPlayerId: "p1", winnerId: null, trickNumber: 1 };
    expect(getLegalPlays(hand, trick)).toEqual(hand);
  });

  it("requires following suit when able", () => {
    const hand = cards("Ah", "Kh", "Qs", "Jd");
    const trick = mkTrick([["p1", "9h"]]);
    expect(getLegalPlays(hand, trick)).toEqual(cards("Ah", "Kh"));
  });

  it("allows any card when void in led suit", () => {
    const hand = cards("As", "Ks", "Qd");
    const trick = mkTrick([["p1", "Ah"]]);
    expect(getLegalPlays(hand, trick)).toEqual(hand);
  });

  it("requires following led suit even when holding trump", () => {
    const hand = cards("Ah", "Kh", "As", "Ks");
    const trick = mkTrick([["p1", "9h"]]);
    expect(getLegalPlays(hand, trick)).toEqual(cards("Ah", "Kh"));
  });
});

describe("getTrickWinner", () => {
  it("highest card of led suit wins (no trump)", () => {
    const trick = mkTrick([["p1", "Kh"], ["p2", "Ah"], ["p3", "Qh"]]);
    expect(getTrickWinner(trick, null)).toBe("p2");
  });

  it("off-suit card loses to led suit (no trump)", () => {
    const trick = mkTrick([["p1", "9h"], ["p2", "As"], ["p3", "8h"]]);
    expect(getTrickWinner(trick, null)).toBe("p1");
  });

  it("trump beats led suit", () => {
    const trick = mkTrick([["p1", "Ah"], ["p2", "6s"], ["p3", "Kh"]]);
    expect(getTrickWinner(trick, "spades")).toBe("p2");
  });

  it("higher trump beats lower trump", () => {
    const trick = mkTrick([["p1", "Ah"], ["p2", "Ks"], ["p3", "As"]]);
    expect(getTrickWinner(trick, "spades")).toBe("p3");
  });

  it("off-suit non-trump loses to everything", () => {
    const trick = mkTrick([["p1", "Ah"], ["p2", "Ad"], ["p3", "Kh"]]);
    expect(getTrickWinner(trick, "spades")).toBe("p1");
  });

  it("leader wins when all off-suit (no trump)", () => {
    const trick = mkTrick([["p1", "9h"], ["p2", "As"], ["p3", "Ac"]]);
    expect(getTrickWinner(trick, null)).toBe("p1");
  });

  it("higher trump wins when multiple players trump a non-trump lead", () => {
    const trick = mkTrick([["p1", "Ah"], ["p2", "9s"], ["p3", "As"]]);
    expect(getTrickWinner(trick, "spades")).toBe("p3");
  });

  it("highest trump wins when trump is the led suit", () => {
    const trick = mkTrick([["p1", "9s"], ["p2", "As"], ["p3", "Ks"]]);
    expect(getTrickWinner(trick, "spades")).toBe("p2");
  });
});

describe("playCard", () => {
  function playingDeal() {
    return createRoundState({
      phase: "playing",
      dealerIndex: 0,
      trump: null,
      turnIndex: 1,
      players: [
        createPlayerHandState("p1", { hand: cards("Ah", "Kh", "Qs", "Jd", "9d", "8d", "7d", "6d", "Tc") }),
        createPlayerHandState("p2", { hand: cards("Qh", "Jh", "As", "Ks", "Ad", "Kd", "Qd", "Ac", "Kc") }),
        createPlayerHandState("p3", { hand: cards("9h", "8h", "7h", "6h", "9s", "8s", "7s", "6s", "Qc") }),
      ],
    });
  }

  it("rejects play when not in playing phase", () => {
    const deal = playingDeal();
    const result = playCard({ ...deal, phase: "bidding" }, "p2", c("Qh"));
    expect(result.valid).toBe(false);
  });

  it("rejects play from wrong player", () => {
    const deal = playingDeal();
    const result = playCard(deal, "p1", c("Ah"));
    expect(result.valid).toBe(false);
  });

  it("rejects card not in hand", () => {
    const deal = playingDeal();
    const result = playCard(deal, "p2", c("Ah"));
    expect(result.valid).toBe(false);
  });

  it("rejects not following suit", () => {
    const deal = playingDeal();
    const r1 = playCard(deal, "p2", c("Qh"));
    if (!r1.valid) return;
    const result = playCard(r1.round, "p3", c("Qc"));
    expect(result.valid).toBe(false);
    if (!result.valid) {
      expect(result.reason).toContain("follow suit");
    }
  });

  it("accepts a valid leading play", () => {
    const deal = playingDeal();
    const result = playCard(deal, "p2", c("Qh"));
    expect(result.valid).toBe(true);
    if (result.valid) {
      expect(result.round.currentTrick!.cards).toHaveLength(1);
      expect(result.round.turnIndex).toBe(2);
    }
  });

  it("removes played card from hand", () => {
    const deal = playingDeal();
    const result = playCard(deal, "p2", c("Qh"));
    if (result.valid) {
      const p2 = result.round.players.find((p) => p.playerId === "p2")!;
      expect(p2.hand).toHaveLength(8);
      expect(p2.hand.some((h) => h.suit === "hearts" && h.rank === "Q")).toBe(false);
    }
  });

  it("completes a trick after 3 cards and awards to winner", () => {
    const deal = playingDeal();
    const r1 = playCard(deal, "p2", c("Qh"));
    if (!r1.valid) return;
    const r2 = playCard(r1.round, "p3", c("9h"));
    if (!r2.valid) return;
    const r3 = playCard(r2.round, "p1", c("Ah"));
    expect(r3.valid).toBe(true);
    if (r3.valid) {
      expect(r3.round.currentTrick).toBeNull();
      expect(r3.round.completedTricks).toHaveLength(1);
      expect(r3.round.completedTricks[0].winnerId).toBe("p1");
      const p1 = r3.round.players.find((p) => p.playerId === "p1")!;
      expect(p1.tricksWon).toBe(1);
    }
  });

  it("trick winner leads next trick", () => {
    const deal = playingDeal();
    const r1 = playCard(deal, "p2", c("Qh"));
    if (!r1.valid) return;
    const r2 = playCard(r1.round, "p3", c("9h"));
    if (!r2.valid) return;
    const r3 = playCard(r2.round, "p1", c("Ah"));
    if (r3.valid) {
      expect(r3.round.turnIndex).toBe(0);
    }
  });

  it("transitions to scoring after 9 tricks", () => {
    const deal = createRoundState({
      phase: "playing",
      dealerIndex: 0,
      trump: null,
      turnIndex: 1,
      completedTricks: [],
      players: [
        createPlayerHandState("p1", { hand: cards("Ah") }),
        createPlayerHandState("p2", { hand: cards("Kh") }),
        createPlayerHandState("p3", { hand: cards("Qh") }),
      ],
    });
    deal.completedTricks = Array.from({ length: 8 }, (_, i) => ({
      cards: [],
      leadPlayerId: "p1",
      winnerId: "p1",
      trickNumber: i + 1,
    }));
    deal.players[0].tricksWon = 8;

    const r1 = playCard(deal, "p2", c("Kh"));
    if (!r1.valid) return;
    const r2 = playCard(r1.round, "p3", c("Qh"));
    if (!r2.valid) return;
    const r3 = playCard(r2.round, "p1", c("Ah"));
    if (r3.valid) {
      expect(r3.round.phase).toBe("scoring");
      expect(r3.round.completedTricks).toHaveLength(9);
    }
  });
});
