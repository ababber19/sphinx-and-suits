import { describe, it, expect } from "vitest";
import { processPremiumCall, getNextPremiumBidder } from "./premium.js";
import { createDealState, createPlayerHandState, cards } from "./test-helpers.js";

function premiumDeal(dealerIndex = 0) {
  return createDealState({
    phase: "premiumBidding",
    dealerIndex,
    players: [
      createPlayerHandState("p1", { bidCards: [cards("Ad")[0], cards("Kd")[0], cards("Qd")[0]], bid: 0 }),
      createPlayerHandState("p2", { bidCards: [cards("As")[0], cards("Ad")[0], cards("Kd")[0]], bid: 1 }),
      createPlayerHandState("p3", { bidCards: [cards("Ah")[0], cards("Ad")[0], cards("Kd")[0]], bid: 2 }),
    ],
  });
}

describe("getNextPremiumBidder", () => {
  it("starts with player left of dealer", () => {
    const deal = premiumDeal(0);
    expect(getNextPremiumBidder(deal)).toBe("p2");
  });

  it("wraps around from dealer index", () => {
    const deal = premiumDeal(2);
    expect(getNextPremiumBidder(deal)).toBe("p1");
  });

  it("returns null when all have called", () => {
    const deal = premiumDeal(0);
    deal.players[0].premiumCall = "pass";
    deal.players[1].premiumCall = "pass";
    deal.players[2].premiumCall = "pass";
    expect(getNextPremiumBidder(deal)).toBeNull();
  });
});

describe("processPremiumCall", () => {
  it("rejects calls when not in premium bidding phase", () => {
    const deal = premiumDeal();
    const result = processPremiumCall({ ...deal, phase: "playing" }, "p2", "pass");
    expect(result.valid).toBe(false);
  });

  it("rejects calls from wrong player", () => {
    const deal = premiumDeal(0);
    const result = processPremiumCall(deal, "p1", "pass");
    expect(result.valid).toBe(false);
  });

  it("accepts a pass", () => {
    const deal = premiumDeal(0);
    const result = processPremiumCall(deal, "p2", "pass");
    expect(result.valid).toBe(true);
    if (result.valid) {
      expect(result.deal.premiumBid.holder).toBeNull();
    }
  });

  it("accepts a declare", () => {
    const deal = premiumDeal(0);
    const result = processPremiumCall(deal, "p2", "declare");
    expect(result.valid).toBe(true);
    if (result.valid) {
      expect(result.deal.premiumBid).toEqual({ holder: "p2", type: "declare" });
    }
  });

  it("reveal overcalls a prior declare", () => {
    const deal = premiumDeal(0);
    const r1 = processPremiumCall(deal, "p2", "declare");
    expect(r1.valid).toBe(true);
    if (!r1.valid) return;

    const r2 = processPremiumCall(r1.deal, "p3", "reveal");
    expect(r2.valid).toBe(true);
    if (r2.valid) {
      expect(r2.deal.premiumBid).toEqual({ holder: "p3", type: "reveal" });
    }
  });

  it("declare does not overcall an earlier declare", () => {
    const deal = premiumDeal(0);
    const r1 = processPremiumCall(deal, "p2", "declare");
    expect(r1.valid).toBe(true);
    if (!r1.valid) return;

    const r2 = processPremiumCall(r1.deal, "p3", "declare");
    expect(r2.valid).toBe(true);
    if (r2.valid) {
      expect(r2.deal.premiumBid).toEqual({ holder: "p2", type: "declare" });
    }
  });

  it("transitions to playing phase after all three players call", () => {
    const deal = premiumDeal(0);
    const r1 = processPremiumCall(deal, "p2", "pass");
    expect(r1.valid).toBe(true);
    if (!r1.valid) return;

    const r2 = processPremiumCall(r1.deal, "p3", "pass");
    expect(r2.valid).toBe(true);
    if (!r2.valid) return;

    const r3 = processPremiumCall(r2.deal, "p1", "pass");
    expect(r3.valid).toBe(true);
    if (r3.valid) {
      expect(r3.deal.phase).toBe("playing");
    }
  });

  it("sets turnIndex to left of dealer when transitioning to playing", () => {
    const deal = premiumDeal(2);
    const r1 = processPremiumCall(deal, "p1", "pass");
    if (!r1.valid) return;
    const r2 = processPremiumCall(r1.deal, "p2", "pass");
    if (!r2.valid) return;
    const r3 = processPremiumCall(r2.deal, "p3", "pass");
    if (r3.valid) {
      expect(r3.deal.turnIndex).toBe(0);
    }
  });

  it("stays in premiumBidding until all players have called", () => {
    const deal = premiumDeal(0);
    const r1 = processPremiumCall(deal, "p2", "declare");
    if (r1.valid) {
      expect(r1.deal.phase).toBe("premiumBidding");
    }
  });

  it("reveal does not overcall an earlier reveal", () => {
    const deal = premiumDeal(0);
    const r1 = processPremiumCall(deal, "p2", "reveal");
    expect(r1.valid).toBe(true);
    if (!r1.valid) return;
    expect(r1.deal.premiumBid).toEqual({ holder: "p2", type: "reveal" });

    const r2 = processPremiumCall(r1.deal, "p3", "reveal");
    expect(r2.valid).toBe(true);
    if (r2.valid) {
      expect(r2.deal.premiumBid).toEqual({ holder: "p2", type: "reveal" });
    }
  });

  it("pass preserves an existing declare", () => {
    const deal = premiumDeal(0);
    const r1 = processPremiumCall(deal, "p2", "declare");
    expect(r1.valid).toBe(true);
    if (!r1.valid) return;

    const r2 = processPremiumCall(r1.deal, "p3", "pass");
    expect(r2.valid).toBe(true);
    if (r2.valid) {
      expect(r2.deal.premiumBid).toEqual({ holder: "p2", type: "declare" });
    }
  });

  it("rejects a player who has already called", () => {
    const deal = premiumDeal(0);
    const r1 = processPremiumCall(deal, "p2", "pass");
    expect(r1.valid).toBe(true);
    if (!r1.valid) return;

    const r2 = processPremiumCall(r1.deal, "p2", "declare");
    expect(r2.valid).toBe(false);
  });

  it("declare then pass then reveal by dealer: reveal overcalls declare", () => {
    const deal = premiumDeal(0);
    const r1 = processPremiumCall(deal, "p2", "declare");
    expect(r1.valid).toBe(true);
    if (!r1.valid) return;
    expect(r1.deal.premiumBid).toEqual({ holder: "p2", type: "declare" });

    const r2 = processPremiumCall(r1.deal, "p3", "pass");
    expect(r2.valid).toBe(true);
    if (!r2.valid) return;
    expect(r2.deal.premiumBid).toEqual({ holder: "p2", type: "declare" });

    const r3 = processPremiumCall(r2.deal, "p1", "reveal");
    expect(r3.valid).toBe(true);
    if (r3.valid) {
      expect(r3.deal.premiumBid).toEqual({ holder: "p1", type: "reveal" });
      expect(r3.deal.phase).toBe("playing");
    }
  });
});
