import { useState, useEffect, useMemo } from "react";
import type { Card as CardType } from "@ninety-nine/types";
import { SUITS, RANKS, BID_CARD_COUNT, SUIT_BID_VALUES } from "@ninety-nine/types";
import { scoreRound } from "@ninety-nine/game-engine";
import { useGameStore } from "../store/gameStore";
import { PlayerZone } from "./PlayerZone";
import { BiddingPanel } from "./BiddingPanel";
import { PremiumBidPanel } from "./PremiumBidPanel";
import { TrickArea } from "./TrickArea";
import { ScoringOverlay } from "./ScoringOverlay";
import { DebugPanel } from "./DebugPanel";
import styles from "./GameTable.module.css";

/**
 * Creates placeholder Card objects for face-down rendering.
 * Values are arbitrary — only the array length matters since cards render as backs.
 * Cycles through suits and ranks to ensure unique keys in the Hand component.
 */
function placeholderCards(count: number): CardType[] {
  return Array.from({ length: count }, (_, i) => ({
    suit: SUITS[i % SUITS.length],
    rank: RANKS[i % RANKS.length],
  }));
}

/** Sorts cards by suit (diamonds → spades → hearts → clubs) then by rank (A high → 6 low) within each suit. */
function sortHand(cards: CardType[]): CardType[] {
  return [...cards].sort((a, b) => {
    const suitDiff = SUIT_BID_VALUES[a.suit] - SUIT_BID_VALUES[b.suit];
    if (suitDiff !== 0) return suitDiff;
    return RANKS.indexOf(a.rank) - RANKS.indexOf(b.rank);
  });
}

/**
 * Main game layout. Uses CSS Grid with named areas for three player zones
 * and a center trick area. Reads all state from the Zustand store.
 *
 * In debug mode, all hands are rendered face-up from the full game state.
 * In normal mode, opponents are face-down (or face-up if revealed via premium bid).
 */
export function GameTable() {
  const {
    gameState,
    playerView,
    debugMode,
    controlledPlayer,
    botModes,
    dispatch,
    finishRound,
    beginRound,
    startGame,
    toggleDebugMode,
    advanceFromDealing,
  } = useGameStore();
  const [selectedCards, setSelectedCards] = useState<CardType[]>([]);

  const phase = gameState?.phase ?? "lobby";
  useEffect(() => {
    setSelectedCards([]);
  }, [controlledPlayer, phase]);

  const scoringResult = useMemo(() => {
    if (phase === "scoring" && gameState?.currentRound) {
      return scoreRound(gameState.currentRound);
    }
    if (phase === "gameOver" && gameState?.roundHistory.length) {
      return gameState.roundHistory[gameState.roundHistory.length - 1];
    }
    return null;
  }, [phase, gameState?.currentRound, gameState?.roundHistory]);

  if (!gameState || !playerView) return null;

  const round = gameState.currentRound;
  const allPlayers = gameState.players;
  const scores = gameState.cumulativeScores;
  const dealerId = round ? allPlayers[round.dealerIndex]?.id : null;

  const isPlayerActive = (pid: string): boolean => {
    if (!round) return false;
    if (phase === "bidding") {
      const p = round.players.find((rp) => rp.playerId === pid);
      return p?.bidCards === null;
    }
    if (phase === "premiumBidding") {
      const start = (round.dealerIndex + 1) % round.players.length;
      for (let off = 0; off < round.players.length; off++) {
        const idx = (start + off) % round.players.length;
        if (round.players[idx].premiumCall === null) {
          return round.players[idx].playerId === pid;
        }
      }
      return false;
    }
    if (phase === "playing") {
      return round.players[round.turnIndex]?.playerId === pid;
    }
    return false;
  };

  const controlledIdx = allPlayers.findIndex((p) => p.id === controlledPlayer);
  const leftIdx = (controlledIdx + 1) % 3;
  const rightIdx = (controlledIdx + 2) % 3;

  const controlledHandState = round?.players.find(
    (p) => p.playerId === controlledPlayer,
  );

  const controlledIsManual = !botModes[controlledPlayer] || botModes[controlledPlayer] === "manual";
  const isBidding = phase === "bidding" && playerView.bidCards === null && controlledIsManual;
  const isPlaying = phase === "playing" && playerView.isMyTurn && controlledIsManual;
  const isPremiumBidding =
    phase === "premiumBidding" &&
    playerView.validPremiumCalls != null &&
    playerView.validPremiumCalls.length > 0 &&
    controlledIsManual;

  /** During bidding: toggles bid card selection. During playing: dispatches playCard. */
  function handleCardClick(card: CardType) {
    if (isBidding) {
      setSelectedCards((prev) => {
        const idx = prev.findIndex(
          (c) => c.suit === card.suit && c.rank === card.rank,
        );
        if (idx >= 0) return prev.filter((_, i) => i !== idx);
        if (prev.length >= BID_CARD_COUNT) return prev;
        return [...prev, card];
      });
    } else if (isPlaying) {
      dispatch({ type: "playCard", playerId: controlledPlayer, card });
    }
  }

  /** Dispatches the selectBidCards action and clears the selection. */
  function handleConfirmBid() {
    if (selectedCards.length !== BID_CARD_COUNT) return;
    dispatch({
      type: "selectBidCards",
      playerId: controlledPlayer,
      cards: selectedCards as [CardType, CardType, CardType],
    });
    setSelectedCards([]);
  }

  const controlledProps = {
    playerId: controlledPlayer,
    name: playerView.name,
    cards: sortHand(playerView.hand),
    score: scores[controlledPlayer] ?? 0,
    isActive: isPlayerActive(controlledPlayer),
    isDealer: controlledPlayer === dealerId,
    tricksWon: controlledHandState?.tricksWon ?? 0,
    bid: playerView.bid,
    premiumCall: playerView.premiumCall,
    premiumBid: playerView.premiumBid,
    phase,
    faceDown: false,
    legalCards: playerView.legalMoves,
    selectedCards: isBidding ? selectedCards : undefined,
    maxSelected: isBidding ? BID_CARD_COUNT : undefined,
    onCardClick: isBidding || isPlaying ? handleCardClick : undefined,
    bidCards: playerView.bidCards,
    bidCardsFaceDown: false,
    wonTricks: round?.completedTricks.filter((t) => t.winnerId === controlledPlayer) ?? [],
  };

  /** Builds PlayerZone props for an opponent by index into allPlayers. */
  function buildOpponentProps(playerIdx: number) {
    const player = allPlayers[playerIdx];
    const handState = round?.players.find((p) => p.playerId === player.id);
    const opponentView = playerView!.opponents.find(
      (o) => o.playerId === player.id,
    );

    if (debugMode && handState) {
      return {
        playerId: player.id,
        name: player.name,
        cards: sortHand(handState.hand),
        score: scores[player.id] ?? 0,
        isActive: isPlayerActive(player.id),
        isDealer: player.id === dealerId,
        tricksWon: handState.tricksWon,
        bid: handState.bid,
        premiumCall: handState.premiumCall,
        premiumBid: round?.premiumBid ?? { holder: null, type: null },
        phase,
        faceDown: false,
        bidCards: handState.bidCards,
        bidCardsFaceDown: false,
        wonTricks: round?.completedTricks.filter((t) => t.winnerId === player.id) ?? [],
      };
    }

    const hasVisibleHand = opponentView?.hand != null;
    const hasVisibleBid = opponentView?.bidCards != null;
    const hasBid = handState?.bidCards != null;
    return {
      playerId: player.id,
      name: opponentView?.name ?? player.name,
      cards: hasVisibleHand
        ? sortHand(opponentView!.hand!)
        : placeholderCards(opponentView?.cardCount ?? 0),
      score: scores[player.id] ?? 0,
      isActive: isPlayerActive(player.id),
      isDealer: player.id === dealerId,
      tricksWon: opponentView?.tricksWon ?? 0,
      bid: opponentView?.bid ?? null,
      premiumCall: opponentView?.premiumCall ?? null,
      premiumBid: playerView!.premiumBid,
      phase,
      faceDown: !hasVisibleHand,
      bidCards: hasVisibleBid
        ? opponentView!.bidCards
        : hasBid ? placeholderCards(3) : null,
      bidCardsFaceDown: !hasVisibleBid,
      wonTricks: round?.completedTricks.filter((t) => t.winnerId === player.id) ?? [],
    };
  }

  const leftProps = buildOpponentProps(leftIdx);
  const rightProps = buildOpponentProps(rightIdx);

  return (
    <div className={styles.container}>
      <div className={`${styles.table} ${debugMode ? styles.debugOpen : ""}`}>
        <div className={styles.opponentLeft}>
          <PlayerZone {...leftProps} />
        </div>
        <div className={styles.opponentRight}>
          <PlayerZone {...rightProps} />
        </div>
        <div className={styles.trickArea}>
          {round && phase !== "dealing" && (
            <div className={styles.trumpIndicator}>
              {round.trump ? (
                <>
                  <span className={styles.trumpSuit}>
                    {{ diamonds: "♦", spades: "♠", hearts: "♥", clubs: "♣" }[round.trump]}
                  </span>
                  {round.trump[0].toUpperCase() + round.trump.slice(1)}
                </>
              ) : (
                "No Trump"
              )}
            </div>
          )}
          <TrickArea
            trick={
              round?.currentTrick ??
              (phase === "playing"
                ? (round?.completedTricks[round.completedTricks.length - 1] ??
                  null)
                : null)
            }
            positions={{
              bottom: controlledPlayer,
              left: allPlayers[leftIdx].id,
              right: allPlayers[rightIdx].id,
            }}
            playerNames={Object.fromEntries(
              allPlayers.map((p) => [p.id, p.name]),
            )}
          />
          {phase === "dealing" && (
            <button
              className={styles.dealingContinue}
              onClick={advanceFromDealing}
            >
              Start Bidding
            </button>
          )}
        </div>
        <div className={styles.player}>
          <PlayerZone {...controlledProps} />
          {isBidding && (
            <BiddingPanel
              selectedCards={selectedCards}
              onConfirm={handleConfirmBid}
            />
          )}
          {isPremiumBidding && (
            <PremiumBidPanel
              validCalls={playerView.validPremiumCalls!}
              onCall={(call) => {
                dispatch({
                  type: "makePremiumCall",
                  playerId: controlledPlayer,
                  call,
                });
              }}
            />
          )}
        </div>
      </div>
      <button className={styles.debugToggle} onClick={toggleDebugMode}>
        Debug: {debugMode ? "On" : "Off"}
      </button>
      {debugMode && <DebugPanel />}
      {scoringResult && (
        <ScoringOverlay
          roundResult={scoringResult}
          cumulativeScores={scores}
          playerNames={Object.fromEntries(
            allPlayers.map((p) => [p.id, p.name]),
          )}
          isGameOver={phase === "gameOver"}
          winnerId={gameState.winnerId}
          onContinue={() => {
            finishRound();
            beginRound();
          }}
          onNewGame={() =>
            startGame({
              modeConfig: { mode: "roundBased", rounds: 3 },
              variants: {},
              playerCount: 3,
            })
          }
        />
      )}
    </div>
  );
}
