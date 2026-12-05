import { describe, it, expect } from "vitest";
import { createGame, beginRound, applyAction, finishRound, checkGameEnd, getPlayerHistory } from "../src/game.js";
import {
  createGameState,
  createGameConfig,
  createPlayers,
  seededRng,
} from "./test-helpers.js";
import type { GameState, Card, PlayerAction, RoundResult, RoundScoreEntry } from "@ninety-nine/types";

function makeRoundResult(roundNumber: number): RoundResult {
  return { roundNumber, scores: [], successCount: 1, trump: null, premiumBid: { holder: null, type: null }, tricks: [] };
}

describe("createGame", () => {
  it("creates a game in lobby phase", () => {
    const config = createGameConfig();
    const players = createPlayers();
    const state = createGame(config, players);
    expect(state.phase).toBe("lobby");
    expect(state.players).toHaveLength(3);
    expect(state.currentRound).toBeNull();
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

describe("beginRound", () => {
  it("starts a round with hands dealt", () => {
    const state = createGame(createGameConfig(), createPlayers());
    const next = beginRound(state, seededRng(42));
    expect(next.currentRound).not.toBeNull();
    expect(next.currentRound!.phase).toBe("bidding");
    for (const p of next.currentRound!.players) {
      expect(p.hand).toHaveLength(12);
    }
  });
});

describe("applyAction — selectBidCards", () => {
  function biddingState(): GameState {
    return beginRound(createGame(createGameConfig(), createPlayers()), seededRng(42));
  }

  it("accepts valid bid card selection", () => {
    const state = biddingState();
    const player = state.currentRound!.players[0];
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
    const player = state.currentRound!.players[0];
    const bidCards = player.hand.slice(0, 3) as [Card, Card, Card];
    const result = applyAction(state, {
      type: "selectBidCards",
      playerId: player.playerId,
      cards: bidCards,
    });
    if (result.valid) {
      const updatedPlayer = result.state.currentRound!.players.find(
        (p) => p.playerId === player.playerId,
      )!;
      expect(updatedPlayer.hand).toHaveLength(9);
    }
  });

  it("rejects duplicate bid", () => {
    const state = biddingState();
    const player = state.currentRound!.players[0];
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
    for (const player of state.currentRound!.players) {
      const bidCards = player.hand.slice(0, 3) as [Card, Card, Card];
      const result = applyAction(state, {
        type: "selectBidCards",
        playerId: player.playerId,
        cards: bidCards,
      });
      expect(result.valid).toBe(true);
      if (result.valid) state = result.state;
    }
    expect(state.currentRound!.phase).toBe("premiumBidding");
  });
});

describe("applyAction — makePremiumCall", () => {
  function premiumState(): GameState {
    let state = beginRound(createGame(createGameConfig(), createPlayers()), seededRng(42));
    for (const player of state.currentRound!.players) {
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
    const turnIdx = state.currentRound!.turnIndex;
    const playerId = state.currentRound!.players[turnIdx].playerId;
    const result = applyAction(state, {
      type: "makePremiumCall",
      playerId,
      call: "pass",
    });
    expect(result.valid).toBe(true);
  });

  it("transitions to playing after all pass", () => {
    let state = premiumState();
    const playerCount = state.currentRound!.players.length;
    const dealerIdx = state.currentRound!.dealerIndex;
    for (let offset = 1; offset <= playerCount; offset++) {
      const idx = (dealerIdx + offset) % playerCount;
      const playerId = state.currentRound!.players[idx].playerId;
      const result = applyAction(state, {
        type: "makePremiumCall",
        playerId,
        call: "pass",
      });
      expect(result.valid).toBe(true);
      if (result.valid) state = result.state;
    }
    expect(state.currentRound!.phase).toBe("playing");
  });

  it("accepts declare and records premium bid", () => {
    let state = premiumState();
    const dealerIdx = state.currentRound!.dealerIndex;
    const firstIdx = (dealerIdx + 1) % state.currentRound!.players.length;
    const firstPlayer = state.currentRound!.players[firstIdx].playerId;
    const r1 = applyAction(state, {
      type: "makePremiumCall",
      playerId: firstPlayer,
      call: "declare",
    });
    expect(r1.valid).toBe(true);
    if (r1.valid) {
      expect(r1.state.currentRound!.premiumBid).toEqual({ holder: firstPlayer, type: "declare" });
    }
  });

  it("reveal overcalls a prior declare", () => {
    let state = premiumState();
    const dealerIdx = state.currentRound!.dealerIndex;
    const playerCount = state.currentRound!.players.length;
    const firstIdx = (dealerIdx + 1) % playerCount;
    const secondIdx = (dealerIdx + 2) % playerCount;
    const firstPlayer = state.currentRound!.players[firstIdx].playerId;
    const secondPlayer = state.currentRound!.players[secondIdx].playerId;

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
      expect(r2.state.currentRound!.premiumBid).toEqual({ holder: secondPlayer, type: "reveal" });
    }
  });
});

describe("applyAction — playCard", () => {
  function playingState(): GameState {
    let state = beginRound(createGame(createGameConfig(), createPlayers()), seededRng(42));
    for (const player of state.currentRound!.players) {
      const bidCards = player.hand.slice(0, 3) as [Card, Card, Card];
      const result = applyAction(state, {
        type: "selectBidCards",
        playerId: player.playerId,
        cards: bidCards,
      });
      if (result.valid) state = result.state;
    }
    const playerCount = state.currentRound!.players.length;
    const dealerIdx = state.currentRound!.dealerIndex;
    for (let offset = 1; offset <= playerCount; offset++) {
      const idx = (dealerIdx + offset) % playerCount;
      const playerId = state.currentRound!.players[idx].playerId;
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
    const turnIdx = state.currentRound!.turnIndex;
    const player = state.currentRound!.players[turnIdx];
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
    const turnIdx = state.currentRound!.turnIndex;
    const wrongIdx = (turnIdx + 1) % state.currentRound!.players.length;
    const player = state.currentRound!.players[wrongIdx];
    const result = applyAction(state, {
      type: "playCard",
      playerId: player.playerId,
      card: player.hand[0],
    });
    expect(result.valid).toBe(false);
  });
});

describe("finishRound", () => {
  it("returns state unchanged when no active round", () => {
    const state = createGameState({ phase: "lobby" });
    const result = finishRound(state);
    expect(result).toEqual(state);
  });

  it("returns state unchanged when round is not in scoring phase", () => {
    const state = beginRound(createGame(createGameConfig(), createPlayers()), seededRng(42));
    const result = finishRound(state);
    expect(result.currentRound).not.toBeNull();
    expect(result.roundHistory).toHaveLength(0);
  });
});

describe("checkGameEnd", () => {
  it("continues when no one has reached 100 (firstTo100)", () => {
    const state = createGameState({
      config: createGameConfig({ modeConfig: { mode: "firstTo100" } }),
      cumulativeScores: { p1: 50, p2: 40, p3: 30 },
      roundHistory: [makeRoundResult(1)],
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
      roundHistory: [makeRoundResult(1), makeRoundResult(2)],
    });
    const result = checkGameEnd(state);
    expect(result.phase).toBe("dealing");
  });

  it("round-based: ends after all rounds", () => {
    const state = createGameState({
      config: createGameConfig({ modeConfig: { mode: "roundBased", rounds: 3 } }),
      cumulativeScores: { p1: 50, p2: 40, p3: 30 },
      roundHistory: [makeRoundResult(1), makeRoundResult(2), makeRoundResult(3)],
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
      roundHistory: [makeRoundResult(1), makeRoundResult(2), makeRoundResult(3)],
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

describe("full round integration", () => {
  it("plays through bid → premium → play → scoring → game end check", () => {
    let state = beginRound(createGame(createGameConfig(), createPlayers()), seededRng(100));

    for (const player of state.currentRound!.players) {
      const bidCards = player.hand.slice(0, 3) as [Card, Card, Card];
      const result = applyAction(state, {
        type: "selectBidCards",
        playerId: player.playerId,
        cards: bidCards,
      });
      expect(result.valid).toBe(true);
      if (result.valid) state = result.state;
    }

    expect(state.currentRound!.phase).toBe("premiumBidding");

    const playerCount = state.currentRound!.players.length;
    const dealerIdx = state.currentRound!.dealerIndex;
    for (let offset = 1; offset <= playerCount; offset++) {
      const idx = (dealerIdx + offset) % playerCount;
      const playerId = state.currentRound!.players[idx].playerId;
      const result = applyAction(state, {
        type: "makePremiumCall",
        playerId,
        call: "pass",
      });
      expect(result.valid).toBe(true);
      if (result.valid) state = result.state;
    }

    expect(state.currentRound!.phase).toBe("playing");

    for (let trick = 0; trick < 9; trick++) {
      for (let card = 0; card < 3; card++) {
        const deal = state.currentRound!;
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

    expect(state.currentRound).not.toBeNull();
    expect(state.currentRound!.phase).toBe("scoring");

    state = finishRound(state);
    expect(state.currentRound).toBeNull();
    expect(state.roundHistory).toHaveLength(1);
    const totalTricks = state.roundHistory[0].scores.reduce((s, e) => s + e.tricksWon, 0);
    expect(totalTricks).toBe(9);

    state = checkGameEnd(state);
    expect(state.phase).toBe("dealing");
  });

  it("finishRound stores bid cards for all players", () => {
    let state = beginRound(createGame(createGameConfig(), createPlayers()), seededRng(100));

    for (const player of state.currentRound!.players) {
      const bidCards = player.hand.slice(0, 3) as [Card, Card, Card];
      const result = applyAction(state, {
        type: "selectBidCards",
        playerId: player.playerId,
        cards: bidCards,
      });
      if (result.valid) state = result.state;
    }

    const playerCount = state.currentRound!.players.length;
    const dealerIdx = state.currentRound!.dealerIndex;
    for (let offset = 1; offset <= playerCount; offset++) {
      const idx = (dealerIdx + offset) % playerCount;
      const playerId = state.currentRound!.players[idx].playerId;
      const result = applyAction(state, {
        type: "makePremiumCall",
        playerId,
        call: "pass",
      });
      if (result.valid) state = result.state;
    }

    for (let trick = 0; trick < 9; trick++) {
      for (let card = 0; card < 3; card++) {
        const deal = state.currentRound!;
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

    state = finishRound(state);

    for (const entry of state.roundHistory[0].scores) {
      expect(entry.bidCards).not.toBeNull();
      expect(entry.bid).not.toBeNull();
    }
  });
});

function makeScoreEntry(playerId: string, overrides: Partial<RoundScoreEntry> = {}): RoundScoreEntry {
  return {
    playerId,
    tricksWon: 3,
    contractBonus: 0,
    premiumBonus: 0,
    totalRoundScore: 3,
    succeeded: false,
    bid: null,
    bidCards: null,
    ...overrides,
  };
}

function makeDetailedRoundResult(
  roundNumber: number,
  scores: RoundScoreEntry[],
  overrides: Partial<RoundResult> = {},
): RoundResult {
  return {
    roundNumber,
    scores,
    successCount: 1,
    trump: null,
    premiumBid: { holder: null, type: null },
    tricks: [],
    ...overrides,
  };
}

describe("getPlayerHistory", () => {
  it("returns empty rounds for a game with no history", () => {
    const state = createGameState();
    const history = getPlayerHistory(state, "p1");
    expect(history.playerId).toBe("p1");
    expect(history.cumulativeScore).toBe(0);
    expect(history.rounds).toHaveLength(0);
  });

  it("extracts the correct player's entry from each round", () => {
    const state = createGameState({
      roundHistory: [
        makeDetailedRoundResult(1, [
          makeScoreEntry("p1", { totalRoundScore: 10, tricksWon: 4, succeeded: true }),
          makeScoreEntry("p2", { totalRoundScore: 5 }),
          makeScoreEntry("p3", { totalRoundScore: 3 }),
        ]),
        makeDetailedRoundResult(2, [
          makeScoreEntry("p1", { totalRoundScore: 7, tricksWon: 2 }),
          makeScoreEntry("p2", { totalRoundScore: 12 }),
          makeScoreEntry("p3", { totalRoundScore: 8 }),
        ]),
      ],
      cumulativeScores: { p1: 17, p2: 17, p3: 11 },
    });

    const history = getPlayerHistory(state, "p1");
    expect(history.cumulativeScore).toBe(17);
    expect(history.rounds).toHaveLength(2);
    expect(history.rounds[0].entry.totalRoundScore).toBe(10);
    expect(history.rounds[0].entry.tricksWon).toBe(4);
    expect(history.rounds[0].entry.succeeded).toBe(true);
    expect(history.rounds[1].entry.totalRoundScore).toBe(7);
  });

  it("includes round metadata (trump, premiumBid, roundNumber)", () => {
    const state = createGameState({
      roundHistory: [
        makeDetailedRoundResult(1, [
          makeScoreEntry("p1"),
          makeScoreEntry("p2"),
          makeScoreEntry("p3"),
        ], {
          trump: "hearts",
          premiumBid: { holder: "p2", type: "declare" },
        }),
      ],
      cumulativeScores: { p1: 3, p2: 3, p3: 3 },
    });

    const history = getPlayerHistory(state, "p1");
    expect(history.rounds[0].roundNumber).toBe(1);
    expect(history.rounds[0].trump).toBe("hearts");
    expect(history.rounds[0].premiumBid).toEqual({ holder: "p2", type: "declare" });
  });

  it("throws if player is not found in a round's scores", () => {
    const state = createGameState({
      roundHistory: [
        makeDetailedRoundResult(1, [
          makeScoreEntry("p2"),
          makeScoreEntry("p3"),
        ]),
      ],
    });

    expect(() => getPlayerHistory(state, "p1")).toThrow("Player p1 not found in round 1");
  });

  it("returns 0 cumulative score for unknown player with no history", () => {
    const state = createGameState();
    const history = getPlayerHistory(state, "unknown");
    expect(history.cumulativeScore).toBe(0);
    expect(history.rounds).toHaveLength(0);
  });
});
