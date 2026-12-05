import type { DealState, PremiumBidCall, PremiumBidState, PlayerId } from "@ninety-nine/types";

export type PremiumCallResult =
  | { valid: true; deal: DealState }
  | { valid: false; reason: string };

export function getNextPremiumBidder(deal: DealState): PlayerId | null {
  const playerCount = deal.players.length;
  const startIndex = (deal.dealerIndex + 1) % playerCount;

  for (let offset = 0; offset < playerCount; offset++) {
    const idx = (startIndex + offset) % playerCount;
    if (deal.players[idx].premiumCall === null) {
      return deal.players[idx].playerId;
    }
  }
  return null;
}

export function processPremiumCall(
  deal: DealState,
  playerId: PlayerId,
  call: PremiumBidCall,
): PremiumCallResult {
  if (deal.phase !== "premiumBidding") {
    return { valid: false, reason: "Not in premium bidding phase" };
  }

  const playerIndex = deal.players.findIndex((p) => p.playerId === playerId);
  if (playerIndex === -1) {
    return { valid: false, reason: "Player not found" };
  }

  const expectedBidder = getNextPremiumBidder(deal);
  if (expectedBidder !== playerId) {
    return { valid: false, reason: "Not this player's turn to make a premium call" };
  }

  if (deal.players[playerIndex].premiumCall !== null) {
    return { valid: false, reason: "Player has already made a premium call" };
  }

  let premiumBid: PremiumBidState = deal.premiumBid;

  if (call === "reveal") {
    if (premiumBid.type !== "reveal") {
      premiumBid = { holder: playerId, type: "reveal" };
    }
  } else if (call === "declare") {
    if (premiumBid.holder === null) {
      premiumBid = { holder: playerId, type: "declare" };
    }
  }

  const updatedPlayers = deal.players.map((p, i) =>
    i === playerIndex ? { ...p, premiumCall: call } : p,
  );

  const allCalled = updatedPlayers.every((p) => p.premiumCall !== null);

  return {
    valid: true,
    deal: {
      ...deal,
      players: updatedPlayers,
      premiumBid,
      turnIndex: allCalled
        ? (deal.dealerIndex + 1) % deal.players.length
        : deal.turnIndex,
      phase: allCalled ? "playing" : "premiumBidding",
    },
  };
}
