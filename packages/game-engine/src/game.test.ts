import { describe, it, expect } from "vitest";
import { createGame, beginDeal, applyAction, finishDeal, checkGameEnd } from "./game.js";
import {
  createGameState,
  createGameConfig,
  createPlayers,
  seededRng,
} from "./test-helpers.js";
import type { GameState, Card, PlayerAction } from "@ninety-nine/types";

describe("createGame", () => {
  it("creates a game in lobby phase", () => {
    const config = createGameConfig();
    const players = createPlayers();
    const state = createGame(config, players);
    expect(state.phase).toBe("lobby");
    expect(state.players).toHaveLength(3);
    expect(state.currentDeal).toBeNull();
  });

  it("initializes cumulative scores to 0", () => {
    const state = createGame(createGameConfig(), createPlayers());
    for (const p of state.players) {
      expect(state.cumulativeScores[p.id]).toBe(0);
    }
  });

  it("throws when player count mismatches config", () => {
    const config = createGameConfig();
    expect(() => createGame(config, createPlayers(["p1", "p2"]))).toThrow();
  });
});

describe("beginDeal", () => {
  it("starts a deal with hands dealt", () => {
    const state = createGame(createGameConfig(), createPlayers());
    const next = beginDeal(state, seededRng(42));
    expect(next.currentDeal).not.toBeNull();
    expect(next.currentDeal!.phase).toBe("bidding");
    for (const p of next.currentDeal!.players) {
      expect(p.hand).toHaveLength(12);
    }
  });
});

describe("applyAction — selectBidCards", () => {
  function biddingState(): GameState {
    return beginDeal(createGame(createGameConfig(), createPlayers()), seededRng(42));
  }

  it("accepts valid bid card selection", () => {
    const state = biddingState();
    const player = state.currentDeal!.players[0];
    const bidCards = player.hand.slice(0, 3) as [Card, Card, Card];
    const action: PlayerAction = {
      type: "selectBidCards",
      playerId: player.playerId,
      cards: bidCards,
    };
    const result = applyAction(state, action);
    expect(result.valid).toBe(true);
  });

  it("removes bid cards from playing hand", () => {
    const state = biddingState();
    const player = state.currentDeal!.players[0];
    const bidCards = player.hand.slice(0, 3) as [Card, Card, Card];
    const result = applyAction(state, {
      type: "selectBidCards",
      playerId: player.playerId,
      cards: bidCards,
    });
    if (result.valid) {
      const updatedPlayer = result.state.currentDeal!.players.find(
        (p) => p.playerId === player.playerId,
      )!;
      expect(updatedPlayer.hand).toHaveLength(9);
    }
  });

  it("rejects duplicate bid", () => {
    const state = biddingState();
    const player = state.currentDeal!.players[0];
    const bidCards = player.hand.slice(0, 3) as [Card, Card, Card];
    const r1 = applyAction(state, {
      type: "selectBidCards",
      playerId: player.playerId,
      cards: bidCards,
    });
    if (!r1.valid) return;

    const r2 = applyAction(r1.state, {
      type: "selectBidCards",
      playerId: player.playerId,
      cards: bidCards,
    });
    expect(r2.valid).toBe(false);
  });

  it("transitions to premiumBidding after all players bid", () => {
    let state = biddingState();
    for (const player of state.currentDeal!.players) {
      const bidCards = player.hand.slice(0, 3) as [Card, Card, Card];
      const result = applyAction(state, {
        type: "selectBidCards",
        playerId: player.playerId,
        cards: bidCards,
      });
      expect(result.valid).toBe(true);
      if (result.valid) state = result.state;
    }
    expect(state.currentDeal!.phase).toBe("premiumBidding");
  });
});

describe("applyAction — makePremiumCall", () => {
  function premiumState(): GameState {
    let state = beginDeal(createGame(createGameConfig(), createPlayers()), seededRng(42));
    for (const player of state.currentDeal!.players) {
      const bidCards = player.hand.slice(0, 3) as [Card, Card, Card];
      const result = applyAction(state, {
        type: "selectBidCards",
        playerId: player.playerId,
        cards: bidCards,
      });
      if (result.valid) state = result.state;
    }
    return state;
  }

  it("accepts pass from correct player", () => {
    const state = premiumState();
    const turnIdx = state.currentDeal!.turnIndex;
    const playerId = state.currentDeal!.players[turnIdx].playerId;
    const result = applyAction(state, {
      type: "makePremiumCall",
      playerId,
      call: "pass",
    });
    expect(result.valid).toBe(true);
  });

  it("transitions to playing after all pass", () => {
    let state = premiumState();
    const playerCount = state.currentDeal!.players.length;
    const dealerIdx = state.currentDeal!.dealerIndex;
    for (let offset = 1; offset <= playerCount; offset++) {
      const idx = (dealerIdx + offset) % playerCount;
      const playerId = state.currentDeal!.players[idx].playerId;
      const result = applyAction(state, {
        type: "makePremiumCall",
        playerId,
        call: "pass",
      });
      expect(result.valid).toBe(true);
      if (result.valid) state = result.state;
    }
    expect(state.currentDeal!.phase).toBe("playing");
  });

  it("accepts declare and records premium bid", () => {
    let state = premiumState();
    const dealerIdx = state.currentDeal!.dealerIndex;
    const firstIdx = (dealerIdx + 1) % state.currentDeal!.players.length;
    const firstPlayer = state.currentDeal!.players[firstIdx].playerId;
    const r1 = applyAction(state, {
      type: "makePremiumCall",
      playerId: firstPlayer,
      call: "declare",
    });
    expect(r1.valid).toBe(true);
    if (r1.valid) {
      expect(r1.state.currentDeal!.premiumBid).toEqual({ holder: firstPlayer, type: "declare" });
    }
  });

  it("reveal overcalls a prior declare", () => {
    let state = premiumState();
    const dealerIdx = state.currentDeal!.dealerIndex;
    const playerCount = state.currentDeal!.players.length;
    const firstIdx = (dealerIdx + 1) % playerCount;
    const secondIdx = (dealerIdx + 2) % playerCount;
    const firstPlayer = state.currentDeal!.players[firstIdx].playerId;
    const secondPlayer = state.currentDeal!.players[secondIdx].playerId;

    const r1 = applyAction(state, {
      type: "makePremiumCall",
      playerId: firstPlayer,
      call: "declare",
    });
    expect(r1.valid).toBe(true);
    if (!r1.valid) return;

    const r2 = applyAction(r1.state, {
      type: "makePremiumCall",
      playerId: secondPlayer,
      call: "reveal",
    });
    expect(r2.valid).toBe(true);
    if (r2.valid) {
      expect(r2.state.currentDeal!.premiumBid).toEqual({ holder: secondPlayer, type: "reveal" });
    }
  });
});

describe("applyAction — playCard", () => {
  function playingState(): GameState {
    let state = beginDeal(createGame(createGameConfig(), createPlayers()), seededRng(42));
    for (const player of state.currentDeal!.players) {
      const bidCards = player.hand.slice(0, 3) as [Card, Card, Card];
      const result = applyAction(state, {
        type: "selectBidCards",
        playerId: player.playerId,
        cards: bidCards,
      });
      if (result.valid) state = result.state;
    }
    const playerCount = state.currentDeal!.players.length;
    const dealerIdx = state.currentDeal!.dealerIndex;
    for (let offset = 1; offset <= playerCount; offset++) {
      const idx = (dealerIdx + offset) % playerCount;
      const playerId = state.currentDeal!.players[idx].playerId;
      const result = applyAction(state, {
        type: "makePremiumCall",
        playerId,
        call: "pass",
      });
      if (result.valid) state = result.state;
    }
    return state;
  }

  it("accepts a valid card play", () => {
    const state = playingState();
    const turnIdx = state.currentDeal!.turnIndex;
    const player = state.currentDeal!.players[turnIdx];
    const card = player.hand[0];
    const result = applyAction(state, {
      type: "playCard",
      playerId: player.playerId,
      card,
    });
    expect(result.valid).toBe(true);
  });

  it("rejects play from wrong player", () => {
    const state = playingState();
    const turnIdx = state.currentDeal!.turnIndex;
    const wrongIdx = (turnIdx + 1) % state.currentDeal!.players.length;
    const player = state.currentDeal!.players[wrongIdx];
    const result = applyAction(state, {
      type: "playCard",
      playerId: player.playerId,
      card: player.hand[0],
    });
    expect(result.valid).toBe(false);
  });
});

describe("checkGameEnd", () => {
  it("continues when no one has reached 100 (firstTo100)", () => {
    const state = createGameState({
      config: createGameConfig({ modeConfig: { mode: "firstTo100" } }),
      cumulativeScores: { p1: 50, p2: 40, p3: 30 },
      dealHistory: [{ dealNumber: 1, scores: [], successCount: 1, trump: null, premiumBid: { holder: null, type: null } }],
    });
    const result = checkGameEnd(state);
    expect(result.phase).toBe("dealing");
    expect(result.winnerId).toBeNull();
  });

  it("declares winner when one player reaches 100", () => {
    const state = createGameState({
      config: createGameConfig({ modeConfig: { mode: "firstTo100" } }),
      cumulativeScores: { p1: 105, p2: 40, p3: 30 },
    });
    const result = checkGameEnd(state);
    expect(result.phase).toBe("gameOver");
    expect(result.winnerId).toBe("p1");
  });

  it("higher score wins when multiple players cross 100", () => {
    const state = createGameState({
      config: createGameConfig({ modeConfig: { mode: "firstTo100" } }),
      cumulativeScores: { p1: 110, p2: 105, p3: 30 },
    });
    const result = checkGameEnd(state);
    expect(result.winnerId).toBe("p1");
  });

  it("triggers tiebreaker when tied at top", () => {
    const state = createGameState({
      config: createGameConfig({ modeConfig: { mode: "firstTo100" } }),
      cumulativeScores: { p1: 110, p2: 110, p3: 30 },
    });
    const result = checkGameEnd(state);
    expect(result.phase).toBe("dealing");
    expect(result.isTiebreaker).toBe(true);
    expect(result.tiedPlayerIds).toEqual(["p1", "p2"]);
  });

  it("declares draw after tiebreaker round if still tied", () => {
    const state = createGameState({
      config: createGameConfig({ modeConfig: { mode: "firstTo100" } }),
      cumulativeScores: { p1: 120, p2: 120, p3: 40 },
      isTiebreaker: true,
      tiedPlayerIds: ["p1", "p2"],
    });
    const result = checkGameEnd(state);
    expect(result.phase).toBe("gameOver");
    expect(result.winnerId).toBeNull();
    expect(result.tiedPlayerIds).toEqual(["p1", "p2"]);
  });

  it("round-based: continues until all rounds played", () => {
    const state = createGameState({
      config: createGameConfig({ modeConfig: { mode: "roundBased", rounds: 3 } }),
      cumulativeScores: { p1: 50, p2: 40, p3: 30 },
      dealHistory: [
        { dealNumber: 1, scores: [], successCount: 1, trump: null, premiumBid: { holder: null, type: null } },
        { dealNumber: 2, scores: [], successCount: 1, trump: null, premiumBid: { holder: null, type: null } },
      ],
    });
    const result = checkGameEnd(state);
    expect(result.phase).toBe("dealing");
  });

  it("round-based: ends after all rounds", () => {
    const state = createGameState({
      config: createGameConfig({ modeConfig: { mode: "roundBased", rounds: 3 } }),
      cumulativeScores: { p1: 50, p2: 40, p3: 30 },
      dealHistory: [
        { dealNumber: 1, scores: [], successCount: 1, trump: null, premiumBid: { holder: null, type: null } },
        { dealNumber: 2, scores: [], successCount: 1, trump: null, premiumBid: { holder: null, type: null } },
        { dealNumber: 3, scores: [], successCount: 1, trump: null, premiumBid: { holder: null, type: null } },
      ],
    });
    const result = checkGameEnd(state);
    expect(result.phase).toBe("gameOver");
    expect(result.winnerId).toBe("p1");
  });

  it("tiebreaker resolves when one originally-tied player pulls ahead", () => {
    const state = createGameState({
      config: createGameConfig({ modeConfig: { mode: "firstTo100" } }),
      cumulativeScores: { p1: 125, p2: 120, p3: 40 },
      isTiebreaker: true,
      tiedPlayerIds: ["p1", "p2"],
    });
    const result = checkGameEnd(state);
    expect(result.phase).toBe("gameOver");
    expect(result.winnerId).toBe("p1");
  });

  it("three-way tie triggers tiebreaker", () => {
    const state = createGameState({
      config: createGameConfig({ modeConfig: { mode: "firstTo100" } }),
      cumulativeScores: { p1: 110, p2: 110, p3: 110 },
    });
    const result = checkGameEnd(state);
    expect(result.phase).toBe("dealing");
    expect(result.isTiebreaker).toBe(true);
    expect(result.tiedPlayerIds).toEqual(["p1", "p2", "p3"]);
  });

  it("three-way tie becomes draw after tiebreaker", () => {
    const state = createGameState({
      config: createGameConfig({ modeConfig: { mode: "firstTo100" } }),
      cumulativeScores: { p1: 130, p2: 130, p3: 130 },
      isTiebreaker: true,
      tiedPlayerIds: ["p1", "p2", "p3"],
    });
    const result = checkGameEnd(state);
    expect(result.phase).toBe("gameOver");
    expect(result.winnerId).toBeNull();
    expect(result.tiedPlayerIds).toEqual(["p1", "p2", "p3"]);
  });

  it("round-based: triggers tiebreaker when top scores are tied", () => {
    const state = createGameState({
      config: createGameConfig({ modeConfig: { mode: "roundBased", rounds: 3 } }),
      cumulativeScores: { p1: 50, p2: 50, p3: 30 },
      dealHistory: [
        { dealNumber: 1, scores: [], successCount: 1, trump: null, premiumBid: { holder: null, type: null } },
        { dealNumber: 2, scores: [], successCount: 1, trump: null, premiumBid: { holder: null, type: null } },
        { dealNumber: 3, scores: [], successCount: 1, trump: null, premiumBid: { holder: null, type: null } },
      ],
    });
    const result = checkGameEnd(state);
    expect(result.phase).toBe("dealing");
    expect(result.isTiebreaker).toBe(true);
    expect(result.tiedPlayerIds).toEqual(["p1", "p2"]);
  });

  it("tiebreaker only compares originally tied players, not all", () => {
    const state = createGameState({
      config: createGameConfig({ modeConfig: { mode: "firstTo100" } }),
      cumulativeScores: { p1: 115, p2: 116, p3: 117 },
      isTiebreaker: true,
      tiedPlayerIds: ["p1", "p2"],
    });
    const result = checkGameEnd(state);
    expect(result.phase).toBe("gameOver");
    expect(result.winnerId).toBe("p2");
  });
});

describe("full deal integration", () => {
  it("plays through bid → premium → play → scoring → game end check", () => {
    let state = beginDeal(createGame(createGameConfig(), createPlayers()), seededRng(100));

    for (const player of state.currentDeal!.players) {
      const bidCards = player.hand.slice(0, 3) as [Card, Card, Card];
      const result = applyAction(state, {
        type: "selectBidCards",
        playerId: player.playerId,
        cards: bidCards,
      });
      expect(result.valid).toBe(true);
      if (result.valid) state = result.state;
    }

    expect(state.currentDeal!.phase).toBe("premiumBidding");

    const playerCount = state.currentDeal!.players.length;
    const dealerIdx = state.currentDeal!.dealerIndex;
    for (let offset = 1; offset <= playerCount; offset++) {
      const idx = (dealerIdx + offset) % playerCount;
      const playerId = state.currentDeal!.players[idx].playerId;
      const result = applyAction(state, {
        type: "makePremiumCall",
        playerId,
        call: "pass",
      });
      expect(result.valid).toBe(true);
      if (result.valid) state = result.state;
    }

    expect(state.currentDeal!.phase).toBe("playing");

    for (let trick = 0; trick < 9; trick++) {
      for (let card = 0; card < 3; card++) {
        const deal = state.currentDeal!;
        const turnIdx = deal.turnIndex;
        const player = deal.players[turnIdx];

        const legalPlays = player.hand.filter((h) => {
          if (!deal.currentTrick || deal.currentTrick.cards.length === 0) return true;
          const ledSuit = deal.currentTrick.cards[0].card.suit;
          const hasSuit = player.hand.some((c) => c.suit === ledSuit);
          return hasSuit ? h.suit === ledSuit : true;
        });

        const result = applyAction(state, {
          type: "playCard",
          playerId: player.playerId,
          card: legalPlays[0],
        });
        expect(result.valid).toBe(true);
        if (result.valid) state = result.state;
      }
    }

    expect(state.currentDeal).not.toBeNull();
    expect(state.currentDeal!.phase).toBe("scoring");

    state = finishDeal(state);
    expect(state.currentDeal).toBeNull();
    expect(state.dealHistory).toHaveLength(1);
    const totalTricks = state.dealHistory[0].scores.reduce((s, e) => s + e.tricksWon, 0);
    expect(totalTricks).toBe(9);

    state = checkGameEnd(state);
    expect(state.phase).toBe("dealing");
  });

  it("finishDeal preserves bid cards for successful players and hides for failed", () => {
    let state = beginDeal(createGame(createGameConfig(), createPlayers()), seededRng(100));

    for (const player of state.currentDeal!.players) {
      const bidCards = player.hand.slice(0, 3) as [Card, Card, Card];
      const result = applyAction(state, {
        type: "selectBidCards",
        playerId: player.playerId,
        cards: bidCards,
      });
      if (result.valid) state = result.state;
    }

    const playerCount = state.currentDeal!.players.length;
    const dealerIdx = state.currentDeal!.dealerIndex;
    for (let offset = 1; offset <= playerCount; offset++) {
      const idx = (dealerIdx + offset) % playerCount;
      const playerId = state.currentDeal!.players[idx].playerId;
      const result = applyAction(state, {
        type: "makePremiumCall",
        playerId,
        call: "pass",
      });
      if (result.valid) state = result.state;
    }

    for (let trick = 0; trick < 9; trick++) {
      for (let card = 0; card < 3; card++) {
        const deal = state.currentDeal!;
        const turnIdx = deal.turnIndex;
        const player = deal.players[turnIdx];

        const legalPlays = player.hand.filter((h) => {
          if (!deal.currentTrick || deal.currentTrick.cards.length === 0) return true;
          const ledSuit = deal.currentTrick.cards[0].card.suit;
          const hasSuit = player.hand.some((c) => c.suit === ledSuit);
          return hasSuit ? h.suit === ledSuit : true;
        });

        const result = applyAction(state, {
          type: "playCard",
          playerId: player.playerId,
          card: legalPlays[0],
        });
        if (result.valid) state = result.state;
      }
    }

    state = finishDeal(state);

    for (const entry of state.dealHistory[0].scores) {
      if (entry.succeeded) {
        expect(entry.bidCards).not.toBeNull();
        expect(entry.bid).not.toBeNull();
      } else {
        expect(entry.bidCards).toBeNull();
      }
    }
  });
});
