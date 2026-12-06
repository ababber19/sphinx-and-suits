import type {
  GameState,
  PlayerView,
  OpponentView,
  PlayerId,
  Card,
  BidValue,
} from "@ninety-nine/types";
import { getLegalPlays } from "./trick.js";
import { getValidPremiumCalls, getNextPremiumBidder } from "./premium.js";

/** Builds a hidden-info-removed projection of the game state for one player. Pre-computes legalMoves and validPremiumCalls so the client doesn't need engine logic. */
export function toPlayerView(state: GameState, playerId: PlayerId): PlayerView {
  const round = state.currentRound;
  const playerInfo = state.players.find((p) => p.id === playerId);
  if (!playerInfo) {
    throw new Error(`Player ${playerId} not found`);
  }

  if (!round) {
    return {
      playerId,
      name: playerInfo.name,
      hand: [],
      bidCards: null,
      bid: null,
      premiumCall: null,
      opponents: state.players
        .filter((p) => p.id !== playerId)
        .map((p) => ({
          playerId: p.id,
          name: p.name,
          isBot: p.isBot,
          cardCount: 0,
          bidCards: null,
          bid: null,
          hand: null,
          premiumCall: null,
          tricksWon: 0,
        })),
      currentTrick: null,
      completedTricks: [],
      trump: null,
      phase: state.phase,
      roundNumber: 0,
      dealerIndex: 0,
      turnIndex: 0,
      isMyTurn: false,
      legalMoves: null,
      validPremiumCalls: null,
      premiumBid: { holder: null, type: null },
      cumulativeScores: state.cumulativeScores,
      roundHistory: state.roundHistory,
      config: state.config,
      winnerId: state.winnerId,
      isTiebreaker: state.isTiebreaker,
    };
  }

  const me = round.players.find((p) => p.playerId === playerId)!;
  const myIndex = round.players.findIndex((p) => p.playerId === playerId);
  const isMyTurn = myIndex === round.turnIndex;

  const legalMoves = isMyTurn && round.phase === "playing"
    ? getLegalPlays(me.hand, round.currentTrick)
    : null;

  const validPremiumCalls = round.phase === "premiumBidding" && getNextPremiumBidder(round) === playerId
    ? getValidPremiumCalls(round)
    : null;

  const roundIsOver = round.phase === "scoring";
  const premiumHolder = round.premiumBid.holder;
  const premiumType = round.premiumBid.type;

  const opponents: OpponentView[] = round.players
    .filter((p) => p.playerId !== playerId)
    .map((p) => {
      let visibleBidCards: [Card, Card, Card] | null = null;
      let visibleBid: BidValue | null = null;
      let visibleHand: Card[] | null = null;

      if (roundIsOver && p.bid !== null && p.tricksWon === p.bid) {
        visibleBidCards = p.bidCards;
        visibleBid = p.bid;
      }

      if (premiumHolder === p.playerId && premiumType !== null && round.phase !== "premiumBidding") {
        visibleBidCards = p.bidCards;
        visibleBid = p.bid;

        if (premiumType === "reveal") {
          visibleHand = p.hand;
        }
      }

      return {
        playerId: p.playerId,
        name: state.players.find((pi) => pi.id === p.playerId)?.name ?? "",
        isBot: state.players.find((pi) => pi.id === p.playerId)?.isBot ?? false,
        cardCount: p.hand.length,
        bidCards: visibleBidCards,
        bid: visibleBid,
        hand: visibleHand,
        premiumCall: p.premiumCall,
        tricksWon: p.tricksWon,
      };
    });

  return {
    playerId,
    name: playerInfo.name,
    hand: me.hand,
    bidCards: me.bidCards,
    bid: me.bid,
    premiumCall: me.premiumCall,
    opponents,
    currentTrick: round.currentTrick,
    completedTricks: round.completedTricks,
    trump: round.trump,
    phase: round.phase,
    roundNumber: round.roundNumber,
    dealerIndex: round.dealerIndex,
    turnIndex: round.turnIndex,
    isMyTurn,
    legalMoves,
    validPremiumCalls,
    premiumBid: round.premiumBid,
    cumulativeScores: state.cumulativeScores,
    roundHistory: state.roundHistory,
    config: state.config,
    winnerId: state.winnerId,
    isTiebreaker: state.isTiebreaker,
  };
}
