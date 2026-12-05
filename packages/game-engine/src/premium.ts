import type { RoundState, RoundActionResult, PremiumBidCall, PremiumBidState, PlayerId } from "@ninety-nine/types";

/** Returns the valid premium calls for the next bidder given the current premium bid state. */
export function getValidPremiumCalls(round: RoundState): PremiumBidCall[] {
  if (round.premiumBid.type === "reveal") return [];
  if (round.premiumBid.type === "declare") return ["pass", "reveal"];
  return ["pass", "declare", "reveal"];
}

/** Finds the next player who hasn't made a premium call, starting left of the dealer. */
export function getNextPremiumBidder(round: RoundState): PlayerId | null {
  const playerCount = round.players.length;
  const startIndex = (round.dealerIndex + 1) % playerCount;

  for (let offset = 0; offset < playerCount; offset++) {
    const idx = (startIndex + offset) % playerCount;
    if (round.players[idx].premiumCall === null) {
      return round.players[idx].playerId;
    }
  }
  return null;
}

/** Validates and processes a premium call, applying priority rules and transitioning to playing when complete. */
export function processPremiumCall(
  round: RoundState,
  playerId: PlayerId,
  call: PremiumBidCall,
): RoundActionResult {
  if (round.phase !== "premiumBidding") {
    return { valid: false, reason: "Not in premium bidding phase" };
  }

  const playerIndex = round.players.findIndex((p) => p.playerId === playerId);
  if (playerIndex === -1) {
    return { valid: false, reason: "Player not found" };
  }

  const expectedBidder = getNextPremiumBidder(round);
  if (expectedBidder !== playerId) {
    return { valid: false, reason: "Not this player's turn to make a premium call" };
  }

  if (round.players[playerIndex].premiumCall !== null) {
    return { valid: false, reason: "Player has already made a premium call" };
  }

  const validCalls = getValidPremiumCalls(round);
  if (!validCalls.includes(call)) {
    return { valid: false, reason: `Invalid call: ${call} is not allowed when a ${round.premiumBid.type} is already held` };
  }

  let premiumBid: PremiumBidState = round.premiumBid;

  if (call === "reveal") {
    premiumBid = { holder: playerId, type: "reveal" };
  } else if (call === "declare") {
    premiumBid = { holder: playerId, type: "declare" };
  }

  let updatedPlayers = round.players.map((p, i) =>
    i === playerIndex ? { ...p, premiumCall: call } : p,
  );

  if (call === "reveal") {
    updatedPlayers = updatedPlayers.map((p) =>
      p.premiumCall === null ? { ...p, premiumCall: "pass" as PremiumBidCall } : p,
    );
  }

  const allCalled = updatedPlayers.every((p) => p.premiumCall !== null);

  return {
    valid: true,
    round: {
      ...round,
      players: updatedPlayers,
      premiumBid,
      turnIndex: allCalled
        ? (round.dealerIndex + 1) % round.players.length
        : round.turnIndex,
      phase: allCalled ? "playing" : "premiumBidding",
    },
  };
}
