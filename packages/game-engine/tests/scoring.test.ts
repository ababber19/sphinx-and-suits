import { describe, it, expect } from "vitest";
import { scoreRound } from "../src/scoring.js";
import { createRoundState, createPlayerHandState, c, cards } from "./test-helpers.js";
import type { Card, RoundState } from "@ninety-nine/types";

function scoringDeal(overrides: Partial<RoundState> = {}): RoundState {
  return createRoundState({
    phase: "scoring",
    players: [
      createPlayerHandState("p1", { bid: 3, tricksWon: 3 }),
      createPlayerHandState("p2", { bid: 4, tricksWon: 4 }),
      createPlayerHandState("p3", { bid: 2, tricksWon: 2 }),
    ],
    ...overrides,
  });
}

describe("scoreDeal", () => {
  describe("trick points", () => {
    it("awards 1 point per trick won", () => {
      const result = scoreRound(scoringDeal());
      expect(result.scores.find((s) => s.playerId === "p1")!.tricksWon).toBe(3);
      expect(result.scores.find((s) => s.playerId === "p2")!.tricksWon).toBe(4);
      expect(result.scores.find((s) => s.playerId === "p3")!.tricksWon).toBe(2);
    });

    it("awards trick points even to players who failed", () => {
      const deal = scoringDeal({
        players: [
          createPlayerHandState("p1", { bid: 3, tricksWon: 5 }),
          createPlayerHandState("p2", { bid: 4, tricksWon: 2 }),
          createPlayerHandState("p3", { bid: 2, tricksWon: 2 }),
        ],
      });
      const result = scoreRound(deal);
      expect(result.scores.find((s) => s.playerId === "p1")!.tricksWon).toBe(5);
    });
  });

  describe("contract bonus", () => {
    it("awards 10 each when all 3 succeed", () => {
      const result = scoreRound(scoringDeal());
      expect(result.successCount).toBe(3);
      for (const score of result.scores) {
        expect(score.contractBonus).toBe(10);
        expect(score.succeeded).toBe(true);
      }
    });

    it("awards 20 each when 2 succeed", () => {
      const deal = scoringDeal({
        players: [
          createPlayerHandState("p1", { bid: 3, tricksWon: 3 }),
          createPlayerHandState("p2", { bid: 4, tricksWon: 5 }),
          createPlayerHandState("p3", { bid: 2, tricksWon: 2 }),
        ],
      });
      const result = scoreRound(deal);
      expect(result.successCount).toBe(2);
      expect(result.scores.find((s) => s.playerId === "p1")!.contractBonus).toBe(20);
      expect(result.scores.find((s) => s.playerId === "p2")!.contractBonus).toBe(0);
      expect(result.scores.find((s) => s.playerId === "p3")!.contractBonus).toBe(20);
    });

    it("awards 30 when only 1 succeeds", () => {
      const deal = scoringDeal({
        players: [
          createPlayerHandState("p1", { bid: 3, tricksWon: 3 }),
          createPlayerHandState("p2", { bid: 4, tricksWon: 5 }),
          createPlayerHandState("p3", { bid: 2, tricksWon: 1 }),
        ],
      });
      const result = scoreRound(deal);
      expect(result.successCount).toBe(1);
      expect(result.scores.find((s) => s.playerId === "p1")!.contractBonus).toBe(30);
    });

    it("awards 0 contract bonus to failed players when 1 succeeds", () => {
      const deal = scoringDeal({
        players: [
          createPlayerHandState("p1", { bid: 3, tricksWon: 4 }),
          createPlayerHandState("p2", { bid: 4, tricksWon: 3 }),
          createPlayerHandState("p3", { bid: 2, tricksWon: 2 }),
        ],
      });
      const result = scoreRound(deal);
      expect(result.successCount).toBe(1);
      expect(result.scores.find((s) => s.playerId === "p1")!.contractBonus).toBe(0);
      expect(result.scores.find((s) => s.playerId === "p2")!.contractBonus).toBe(0);
      expect(result.scores.find((s) => s.playerId === "p3")!.contractBonus).toBe(30);
    });

    it("awards 0 contract bonus to all when no one succeeds", () => {
      const deal = scoringDeal({
        players: [
          createPlayerHandState("p1", { bid: 3, tricksWon: 4 }),
          createPlayerHandState("p2", { bid: 4, tricksWon: 3 }),
          createPlayerHandState("p3", { bid: 2, tricksWon: 3 }),
        ],
      });
      const result = scoreRound(deal);
      expect(result.successCount).toBe(0);
      for (const score of result.scores) {
        expect(score.contractBonus).toBe(0);
        expect(score.succeeded).toBe(false);
      }
    });
  });

  describe("premium bonus", () => {
    it("awards declare bonus to holder when they succeed", () => {
      const deal = scoringDeal({
        premiumBid: { holder: "p1", type: "declare" },
      });
      const result = scoreRound(deal);
      expect(result.scores.find((s) => s.playerId === "p1")!.premiumBonus).toBe(30);
      expect(result.scores.find((s) => s.playerId === "p2")!.premiumBonus).toBe(0);
      expect(result.scores.find((s) => s.playerId === "p3")!.premiumBonus).toBe(0);
    });

    it("awards declare bonus to opponents when holder fails", () => {
      const deal = scoringDeal({
        premiumBid: { holder: "p1", type: "declare" },
        players: [
          createPlayerHandState("p1", { bid: 3, tricksWon: 5 }),
          createPlayerHandState("p2", { bid: 4, tricksWon: 2 }),
          createPlayerHandState("p3", { bid: 2, tricksWon: 2 }),
        ],
      });
      const result = scoreRound(deal);
      expect(result.scores.find((s) => s.playerId === "p1")!.premiumBonus).toBe(0);
      expect(result.scores.find((s) => s.playerId === "p2")!.premiumBonus).toBe(30);
      expect(result.scores.find((s) => s.playerId === "p3")!.premiumBonus).toBe(30);
    });

    it("awards reveal bonus (+60) to holder when they succeed", () => {
      const deal = scoringDeal({
        premiumBid: { holder: "p1", type: "reveal" },
      });
      const result = scoreRound(deal);
      expect(result.scores.find((s) => s.playerId === "p1")!.premiumBonus).toBe(60);
    });

    it("awards reveal bonus (+60) to opponents when holder fails", () => {
      const deal = scoringDeal({
        premiumBid: { holder: "p1", type: "reveal" },
        players: [
          createPlayerHandState("p1", { bid: 3, tricksWon: 5 }),
          createPlayerHandState("p2", { bid: 4, tricksWon: 2 }),
          createPlayerHandState("p3", { bid: 2, tricksWon: 2 }),
        ],
      });
      const result = scoreRound(deal);
      expect(result.scores.find((s) => s.playerId === "p2")!.premiumBonus).toBe(60);
      expect(result.scores.find((s) => s.playerId === "p3")!.premiumBonus).toBe(60);
    });

    it("opponents get premium bonus regardless of their own success", () => {
      const deal = scoringDeal({
        premiumBid: { holder: "p1", type: "declare" },
        players: [
          createPlayerHandState("p1", { bid: 3, tricksWon: 5 }),
          createPlayerHandState("p2", { bid: 4, tricksWon: 5 }),
          createPlayerHandState("p3", { bid: 2, tricksWon: 2 }),
        ],
      });
      const result = scoreRound(deal);
      expect(result.scores.find((s) => s.playerId === "p2")!.premiumBonus).toBe(30);
      expect(result.scores.find((s) => s.playerId === "p3")!.premiumBonus).toBe(30);
    });

    it("no premium bonus when no premium bid", () => {
      const result = scoreRound(scoringDeal());
      for (const score of result.scores) {
        expect(score.premiumBonus).toBe(0);
      }
    });
  });

  describe("total deal score", () => {
    it("sums trick points + contract bonus + premium bonus", () => {
      const deal = scoringDeal({
        premiumBid: { holder: "p1", type: "reveal" },
      });
      const result = scoreRound(deal);
      const p1 = result.scores.find((s) => s.playerId === "p1")!;
      expect(p1.totalRoundScore).toBe(3 + 10 + 60);
    });

    it("maximum score: 9 tricks + sole success (30) + reveal (60) = 99", () => {
      const deal = scoringDeal({
        premiumBid: { holder: "p1", type: "reveal" },
        players: [
          createPlayerHandState("p1", { bid: 9, tricksWon: 9 }),
          createPlayerHandState("p2", { bid: 5, tricksWon: 0 }),
          createPlayerHandState("p3", { bid: 1, tricksWon: 0 }),
        ],
      });
      const result = scoreRound(deal);
      expect(result.successCount).toBe(1);
      const p1 = result.scores.find((s) => s.playerId === "p1")!;
      expect(p1.totalRoundScore).toBe(99);
    });

    it("minimum score: 0 tricks, failed, no premium = 0", () => {
      const deal = scoringDeal({
        players: [
          createPlayerHandState("p1", { bid: 1, tricksWon: 0 }),
          createPlayerHandState("p2", { bid: 4, tricksWon: 5 }),
          createPlayerHandState("p3", { bid: 4, tricksWon: 4 }),
        ],
      });
      const result = scoreRound(deal);
      const p1 = result.scores.find((s) => s.playerId === "p1")!;
      expect(p1.totalRoundScore).toBe(0);
    });
  });

  describe("bid and bidCards in result", () => {
    const bidCardsP1: [Card, Card, Card] = [c("As"), c("Ad"), c("Kd")];
    const bidCardsP2: [Card, Card, Card] = [c("Ah"), c("Kh"), c("Ad")];
    const bidCardsP3: [Card, Card, Card] = [c("Ah"), c("Ad"), c("Kd")];

    it("includes bid value for all players", () => {
      const deal = scoringDeal({
        players: [
          createPlayerHandState("p1", { bid: 3, tricksWon: 3, bidCards: bidCardsP1 }),
          createPlayerHandState("p2", { bid: 4, tricksWon: 5, bidCards: bidCardsP2 }),
          createPlayerHandState("p3", { bid: 2, tricksWon: 2, bidCards: bidCardsP3 }),
        ],
      });
      const result = scoreRound(deal);
      expect(result.scores.find((s) => s.playerId === "p1")!.bid).toBe(3);
      expect(result.scores.find((s) => s.playerId === "p2")!.bid).toBe(4);
      expect(result.scores.find((s) => s.playerId === "p3")!.bid).toBe(2);
    });

    it("includes bidCards for succeeded players", () => {
      const deal = scoringDeal({
        players: [
          createPlayerHandState("p1", { bid: 3, tricksWon: 3, bidCards: bidCardsP1 }),
          createPlayerHandState("p2", { bid: 4, tricksWon: 5, bidCards: bidCardsP2 }),
          createPlayerHandState("p3", { bid: 2, tricksWon: 2, bidCards: bidCardsP3 }),
        ],
      });
      const result = scoreRound(deal);
      expect(result.scores.find((s) => s.playerId === "p1")!.bidCards).toEqual(bidCardsP1);
      expect(result.scores.find((s) => s.playerId === "p3")!.bidCards).toEqual(bidCardsP3);
    });

    it("stores bidCards for all players including failed", () => {
      const deal = scoringDeal({
        players: [
          createPlayerHandState("p1", { bid: 3, tricksWon: 3, bidCards: bidCardsP1 }),
          createPlayerHandState("p2", { bid: 4, tricksWon: 5, bidCards: bidCardsP2 }),
          createPlayerHandState("p3", { bid: 2, tricksWon: 2, bidCards: bidCardsP3 }),
        ],
      });
      const result = scoreRound(deal);
      expect(result.scores.find((s) => s.playerId === "p1")!.bidCards).toEqual(bidCardsP1);
      expect(result.scores.find((s) => s.playerId === "p2")!.bidCards).toEqual(bidCardsP2);
      expect(result.scores.find((s) => s.playerId === "p3")!.bidCards).toEqual(bidCardsP3);
    });

    it("stores bidCards for all when no one succeeds", () => {
      const deal = scoringDeal({
        players: [
          createPlayerHandState("p1", { bid: 3, tricksWon: 4, bidCards: bidCardsP1 }),
          createPlayerHandState("p2", { bid: 4, tricksWon: 3, bidCards: bidCardsP2 }),
          createPlayerHandState("p3", { bid: 2, tricksWon: 3, bidCards: bidCardsP3 }),
        ],
      });
      const result = scoreRound(deal);
      expect(result.scores.find((s) => s.playerId === "p1")!.bidCards).toEqual(bidCardsP1);
      expect(result.scores.find((s) => s.playerId === "p2")!.bidCards).toEqual(bidCardsP2);
      expect(result.scores.find((s) => s.playerId === "p3")!.bidCards).toEqual(bidCardsP3);
    });
  });
});
