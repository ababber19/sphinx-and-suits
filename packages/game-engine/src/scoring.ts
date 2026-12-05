import type {
  RoundState,
  RoundResult,
  RoundScoreEntry,
  SuccessCount,
} from "@ninety-nine/types";
import { CONTRACT_BONUSES, PREMIUM_BONUSES } from "@ninety-nine/types";

/** Scores a completed round: trick points, contract bonuses, and premium bonuses. Stores the full record — the view layer handles bid visibility for failed players. */
export function scoreRound(round: RoundState): RoundResult {
  const scores: RoundScoreEntry[] = [];
  const succeededPlayers: string[] = [];

  for (const player of round.players) {
    if (player.bid !== null && player.tricksWon === player.bid) {
      succeededPlayers.push(player.playerId);
    }
  }

  const successCount = Math.min(3, succeededPlayers.length) as SuccessCount;
  const contractBonus = CONTRACT_BONUSES[successCount];

  for (const player of round.players) {
    const succeeded = succeededPlayers.includes(player.playerId);
    const playerContractBonus = succeeded ? contractBonus : 0;
    let premiumBonus = 0;

    if (round.premiumBid.holder !== null) {
      const premiumType = round.premiumBid.type;
      const bonusAmount = PREMIUM_BONUSES[premiumType];
      const premiumHolderSucceeded = succeededPlayers.includes(round.premiumBid.holder);

      if (player.playerId === round.premiumBid.holder) {
        premiumBonus = premiumHolderSucceeded ? bonusAmount : 0;
      } else {
        premiumBonus = premiumHolderSucceeded ? 0 : bonusAmount;
      }
    }

    scores.push({
      playerId: player.playerId,
      tricksWon: player.tricksWon,
      contractBonus: playerContractBonus,
      premiumBonus,
      totalRoundScore: player.tricksWon + playerContractBonus + premiumBonus,
      succeeded,
      bid: player.bid,
      bidCards: player.bidCards,
    });
  }

  return {
    roundNumber: round.roundNumber,
    scores,
    successCount,
    trump: round.trump,
    premiumBid: round.premiumBid,
    tricks: round.completedTricks
  };
}
