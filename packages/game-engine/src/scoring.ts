import type {
  DealState,
  DealResult,
  DealScoreEntry,
  SuccessCount,
} from "@ninety-nine/types";
import { CONTRACT_BONUSES, PREMIUM_BONUSES } from "@ninety-nine/types";

export function scoreDeal(deal: DealState): DealResult {
  const scores: DealScoreEntry[] = [];
  const succeededPlayers: string[] = [];

  for (const player of deal.players) {
    if (player.bid !== null && player.tricksWon === player.bid) {
      succeededPlayers.push(player.playerId);
    }
  }

  const successCount = Math.min(3, succeededPlayers.length) as SuccessCount;
  const contractBonus = CONTRACT_BONUSES[successCount];

  for (const player of deal.players) {
    const succeeded = succeededPlayers.includes(player.playerId);
    const trickPoints = player.tricksWon;
    const playerContractBonus = succeeded ? contractBonus : 0;
    let premiumBonus = 0;

    if (deal.premiumBid.holder !== null) {
      const premiumType = deal.premiumBid.type;
      const bonusAmount = PREMIUM_BONUSES[premiumType];
      const premiumHolderSucceeded = succeededPlayers.includes(deal.premiumBid.holder);

      if (player.playerId === deal.premiumBid.holder) {
        premiumBonus = premiumHolderSucceeded ? bonusAmount : 0;
      } else {
        premiumBonus = premiumHolderSucceeded ? 0 : bonusAmount;
      }
    }

    scores.push({
      playerId: player.playerId,
      tricksWon: player.tricksWon,
      trickPoints,
      contractBonus: playerContractBonus,
      premiumBonus,
      totalDealScore: trickPoints + playerContractBonus + premiumBonus,
      succeeded,
      bid: player.bid,
      bidCards: succeeded ? player.bidCards : null,
    });
  }

  return {
    dealNumber: deal.dealNumber,
    scores,
    successCount,
    trump: deal.trump,
    premiumBid: deal.premiumBid,
  };
}
