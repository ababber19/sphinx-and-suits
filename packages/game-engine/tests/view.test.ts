import { describe, it, expect } from "vitest";
import { toPlayerView } from "../src/view.js";
import {
  createGameState,
  createRoundState,
  createPlayerHandState,
  createPlayers,
  cards,
  c,
} from "./test-helpers.js";

function viewState() {
  return createGameState({
    phase: "playing",
    players: createPlayers(),
    currentRound: createRoundState({
      phase: "playing",
      dealerIndex: 0,
      trump: "spades",
      turnIndex: 1,
      players: [
        createPlayerHandState("p1", {
          hand: cards("Ah", "Kh", "Qh", "Jh", "Th", "9h", "8h", "7h", "6h"),
          bidCards: [c("Ad"), c("Kd"), c("Qd")],
          bid: 0,
          premiumCall: "pass",
        }),
        createPlayerHandState("p2", {
          hand: cards("As", "Ks", "Qs", "Js", "Ts", "9s", "8s", "7s", "6s"),
          bidCards: [c("Ac"), c("Kc"), c("Qc")],
          bid: 9,
          premiumCall: "declare",
        }),
        createPlayerHandState("p3", {
          hand: cards("Ad", "Kd", "Qd", "Jd", "Td", "9d", "8d", "7d", "6d"),
          bidCards: [c("Ah"), c("Kh"), c("Qh")],
          bid: 6,
          premiumCall: "pass",
        }),
      ],
      premiumBid: { holder: "p2", type: "declare" },
    }),
  });
}

describe("toPlayerView", () => {
  it("shows the player their own hand", () => {
    const state = viewState();
    const view = toPlayerView(state, "p1");
    expect(view.hand).toHaveLength(9);
    expect(view.bid).toBe(0);
    expect(view.bidCards).toEqual([c("Ad"), c("Kd"), c("Qd")]);
  });

  it("shows opponent card counts, not hands", () => {
    const state = viewState();
    const view = toPlayerView(state, "p1");
    for (const opp of view.opponents) {
      expect(opp.cardCount).toBe(9);
    }
  });

  it("hides opponent bids during play", () => {
    const state = viewState();
    const view = toPlayerView(state, "p1");
    const p3View = view.opponents.find((o) => o.playerId === "p3")!;
    expect(p3View.bid).toBeNull();
    expect(p3View.bidCards).toBeNull();
  });

  it("reveals declared player's bid cards", () => {
    const state = viewState();
    const view = toPlayerView(state, "p1");
    const p2View = view.opponents.find((o) => o.playerId === "p2")!;
    expect(p2View.bidCards).toEqual([c("Ac"), c("Kc"), c("Qc")]);
    expect(p2View.bid).toBe(9);
    expect(p2View.hand).toBeNull();
  });

  it("reveals hand for a Reveal premium bid", () => {
    const state = viewState();
    state.currentRound!.premiumBid = { holder: "p2", type: "reveal" };
    const view = toPlayerView(state, "p1");
    const p2View = view.opponents.find((o) => o.playerId === "p2")!;
    expect(p2View.hand).toHaveLength(9);
    expect(p2View.bid).toBe(9);
  });

  it("sets isMyTurn correctly", () => {
    const state = viewState();
    const p1View = toPlayerView(state, "p1");
    const p2View = toPlayerView(state, "p2");
    expect(p1View.isMyTurn).toBe(false);
    expect(p2View.isMyTurn).toBe(true);
  });

  it("computes legal moves for the active player", () => {
    const state = viewState();
    const view = toPlayerView(state, "p2");
    expect(view.legalMoves).not.toBeNull();
    expect(view.legalMoves!.length).toBeGreaterThan(0);
  });

  it("returns null legal moves for non-active player", () => {
    const state = viewState();
    const view = toPlayerView(state, "p1");
    expect(view.legalMoves).toBeNull();
  });

  it("reveals successful player's bid at end of deal", () => {
    const state = viewState();
    state.currentRound!.phase = "scoring";
    state.currentRound!.players[2].tricksWon = 6;
    state.currentRound!.premiumBid = { holder: null, type: null };
    const view = toPlayerView(state, "p1");
    const p3View = view.opponents.find((o) => o.playerId === "p3")!;
    expect(p3View.bid).toBe(6);
    expect(p3View.bidCards).toEqual([c("Ah"), c("Kh"), c("Qh")]);
  });

  it("hides failed player's bid at end of deal", () => {
    const state = viewState();
    state.currentRound!.phase = "scoring";
    state.currentRound!.players[2].tricksWon = 4;
    state.currentRound!.premiumBid = { holder: null, type: null };
    const view = toPlayerView(state, "p1");
    const p3View = view.opponents.find((o) => o.playerId === "p3")!;
    expect(p3View.bid).toBeNull();
    expect(p3View.bidCards).toBeNull();
  });

  it("works without an active deal", () => {
    const state = createGameState({ phase: "lobby", players: createPlayers() });
    const view = toPlayerView(state, "p1");
    expect(view.phase).toBe("lobby");
    expect(view.hand).toEqual([]);
    expect(view.opponents).toHaveLength(2);
  });

  it("includes game-level state", () => {
    const state = viewState();
    state.cumulativeScores = { p1: 50, p2: 30, p3: 20 };
    const view = toPlayerView(state, "p1");
    expect(view.cumulativeScores).toEqual({ p1: 50, p2: 30, p3: 20 });
    expect(view.trump).toBe("spades");
    expect(view.config).toBe(state.config);
  });

  it("shows own bid but hides opponents during bidding phase", () => {
    const state = createGameState({
      phase: "dealing",
      players: createPlayers(),
      currentRound: createRoundState({
        phase: "bidding",
        dealerIndex: 0,
        trump: null,
        turnIndex: 1,
        players: [
          createPlayerHandState("p1", {
            hand: cards("Ah", "Kh", "Qh", "Jh", "Th", "9h", "8h", "7h", "6h"),
            bidCards: [c("Ad"), c("Kd"), c("Qd")],
            bid: 0,
          }),
          createPlayerHandState("p2", {
            hand: cards("As", "Ks", "Qs", "Js", "Ts", "9s", "8s", "7s", "6s", "Ad", "Kd", "Qd"),
            bidCards: null,
            bid: null,
          }),
          createPlayerHandState("p3", {
            hand: cards("Ac", "Kc", "Qc", "Jc", "Tc", "9c", "8c", "7c", "6c", "Ah", "Kh", "Qh"),
            bidCards: null,
            bid: null,
          }),
        ],
      }),
    });
    const view = toPlayerView(state, "p1");
    expect(view.bid).toBe(0);
    expect(view.bidCards).toEqual([c("Ad"), c("Kd"), c("Qd")]);
    for (const opp of view.opponents) {
      expect(opp.bid).toBeNull();
      expect(opp.bidCards).toBeNull();
    }
    expect(view.legalMoves).toBeNull();
    expect(view.phase).toBe("bidding");
  });

  it("shows premium calls during premium bidding phase", () => {
    const state = createGameState({
      phase: "dealing",
      players: createPlayers(),
      currentRound: createRoundState({
        phase: "premiumBidding",
        dealerIndex: 0,
        trump: null,
        turnIndex: 2,
        players: [
          createPlayerHandState("p1", {
            hand: cards("Ah", "Kh", "Qh", "Jh", "Th", "9h", "8h", "7h", "6h"),
            bidCards: [c("Ad"), c("Kd"), c("Qd")],
            bid: 0,
            premiumCall: null,
          }),
          createPlayerHandState("p2", {
            hand: cards("As", "Ks", "Qs", "Js", "Ts", "9s", "8s", "7s", "6s"),
            bidCards: [c("Ac"), c("Kc"), c("Qc")],
            bid: 9,
            premiumCall: "declare",
          }),
          createPlayerHandState("p3", {
            hand: cards("Ac", "Kc", "Qc", "Jc", "Tc", "9c", "8c", "7c", "6c"),
            bidCards: [c("Ah"), c("Kh"), c("Qh")],
            bid: 6,
            premiumCall: null,
          }),
        ],
      }),
    });
    const view = toPlayerView(state, "p1");
    const p2Opp = view.opponents.find((o) => o.playerId === "p2")!;
    const p3Opp = view.opponents.find((o) => o.playerId === "p3")!;
    expect(p2Opp.premiumCall).toBe("declare");
    expect(p3Opp.premiumCall).toBeNull();
    expect(view.legalMoves).toBeNull();
    expect(view.phase).toBe("premiumBidding");
  });

  it("premium bid holder sees their own bid and bidCards", () => {
    const state = viewState();
    const view = toPlayerView(state, "p2");
    expect(view.bid).toBe(9);
    expect(view.bidCards).toEqual([c("Ac"), c("Kc"), c("Qc")]);
    expect(view.hand).toHaveLength(9);
  });

  it("passes completed tricks through to the view", () => {
    const state = viewState();
    state.currentRound!.completedTricks = [
      {
        cards: [
          { playerId: "p2", card: c("As") },
          { playerId: "p3", card: c("9s") },
          { playerId: "p1", card: c("Ks") },
        ],
        leadPlayerId: "p2",
        winnerId: "p2",
        trickNumber: 1,
      },
    ];
    const view = toPlayerView(state, "p1");
    expect(view.completedTricks).toHaveLength(1);
    expect(view.completedTricks[0].winnerId).toBe("p2");
    expect(view.completedTricks[0].cards).toHaveLength(3);
  });

  it("trump is visible to all players during play", () => {
    const state = viewState();
    expect(toPlayerView(state, "p1").trump).toBe("spades");
    expect(toPlayerView(state, "p2").trump).toBe("spades");
    expect(toPlayerView(state, "p3").trump).toBe("spades");
  });
});
