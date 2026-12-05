import type {
  GameState,
  PlayerView,
  OpponentView,
  PlayerId,
  Card,
  BidValue,
} from "@ninety-nine/types";
import { getLegalPlays } from "./trick.js";

export function toPlayerView(state: GameState, playerId: PlayerId): PlayerView {
  const deal = state.currentDeal;
  const playerInfo = state.players.find((p) => p.id === playerId);
  if (!playerInfo) {
    throw new Error(`Player ${playerId} not found`);
  }

  if (!deal) {
    return {
      playerId,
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
      dealNumber: 0,
      dealerIndex: 0,
      turnIndex: 0,
      isMyTurn: false,
      legalMoves: null,
      premiumBid: { holder: null, type: null },
      cumulativeScores: state.cumulativeScores,
      dealHistory: state.dealHistory,
      config: state.config,
      winnerId: state.winnerId,
      isTiebreaker: state.isTiebreaker,
    };
  }

  const me = deal.players.find((p) => p.playerId === playerId)!;
  const myIndex = deal.players.findIndex((p) => p.playerId === playerId);
  const isMyTurn = myIndex === deal.turnIndex;

  const legalMoves = isMyTurn && deal.phase === "playing"
    ? getLegalPlays(me.hand, deal.currentTrick)
    : null;

  const dealIsOver = deal.phase === "scoring";
  const premiumHolder = deal.premiumBid.holder;
  const premiumType = deal.premiumBid.type;

  const opponents: OpponentView[] = deal.players
    .filter((p) => p.playerId !== playerId)
    .map((p) => {
      let visibleBidCards: [Card, Card, Card] | null = null;
      let visibleBid: BidValue | null = null;
      let visibleHand: Card[] | null = null;

      if (dealIsOver && p.bid !== null && p.tricksWon === p.bid) {
        visibleBidCards = p.bidCards;
        visibleBid = p.bid;
      }

      if (premiumHolder === p.playerId && premiumType !== null) {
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
    hand: me.hand,
    bidCards: me.bidCards,
    bid: me.bid,
    premiumCall: me.premiumCall,
    opponents,
    currentTrick: deal.currentTrick,
    completedTricks: deal.completedTricks,
    trump: deal.trump,
    phase: deal.phase,
    dealNumber: deal.dealNumber,
    dealerIndex: deal.dealerIndex,
    turnIndex: deal.turnIndex,
    isMyTurn,
    legalMoves,
    premiumBid: deal.premiumBid,
    cumulativeScores: state.cumulativeScores,
    dealHistory: state.dealHistory,
    config: state.config,
    winnerId: state.winnerId,
    isTiebreaker: state.isTiebreaker,
  };
}
