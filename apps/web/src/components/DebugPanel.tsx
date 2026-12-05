import { Fragment } from "react";
import { useGameStore } from "../store/gameStore";
import styles from "./DebugPanel.module.css";

/**
 * Sidebar panel for debug mode: player switcher, game state readout, action log,
 * and manual phase advancement. Visible only when debug mode is active.
 */
export function DebugPanel() {
  const {
    gameState,
    controlledPlayer,
    actionLog,
    autoBots,
    switchPlayer,
    finishRound,
    beginRound,
    toggleAutoBots,
  } = useGameStore();

  const round = gameState?.currentRound ?? null;
  const phase = gameState?.phase ?? "lobby";
  const players = gameState?.players ?? [];
  const scores = gameState?.cumulativeScores ?? {};

  return (
    <aside className={styles.panel}>
      <div className={styles.section}>
        <span className={styles.sectionTitle}>Control</span>
        <div className={styles.playerButtons}>
          {players.map((p) => {
            const isActive = p.id === controlledPlayer;
            const className = [
              styles.playerButton,
              isActive && styles.playerButtonActive,
            ]
              .filter(Boolean)
              .join(" ");
            return (
              <button
                key={p.id}
                className={className}
                onClick={() => switchPlayer(p.id)}
              >
                {p.name}
              </button>
            );
          })}
        </div>
      </div>

      <div className={styles.section}>
        <div className={styles.toggleRow}>
          <span className={styles.sectionTitle}>Auto Bots</span>
          <button
            className={[styles.toggle, autoBots && styles.playerButtonActive].filter(Boolean).join(" ")}
            onClick={toggleAutoBots}
          >
            {autoBots ? "On" : "Off"}
          </button>
        </div>
      </div>

      <div className={styles.section}>
        <span className={styles.sectionTitle}>State</span>
        <div className={styles.stateGrid}>
          <span className={styles.stateLabel}>Phase</span>
          <span className={styles.stateValue}>{phase}</span>

          <span className={styles.stateLabel}>Round</span>
          <span className={styles.stateValue}>
            {round ? round.roundNumber : "—"}
          </span>

          <span className={styles.stateLabel}>Turn</span>
          <span className={styles.stateValue}>
            {round ? round.turnIndex : "—"}
          </span>

          <span className={styles.stateLabel}>Trump</span>
          <span className={styles.stateValue}>
            {round?.trump ?? "none"}
          </span>

          <span className={styles.stateLabel}>Premium</span>
          <span className={styles.stateValue}>
            {round?.premiumBid.holder
              ? `${round.premiumBid.holder} (${round.premiumBid.type})`
              : "none"}
          </span>

          {players.map((p) => (
            <Fragment key={p.id}>
              <span className={styles.stateLabel}>{p.name}</span>
              <span className={styles.stateValue}>{scores[p.id] ?? 0} pts</span>
            </Fragment>
          ))}
        </div>
      </div>

      {phase === "scoring" && (
        <button className={styles.continueButton} onClick={finishRound}>
          Finish Round
        </button>
      )}

      {phase === "gameOver" && gameState && !gameState.winnerId && (
        <button className={styles.continueButton} onClick={beginRound}>
          Tiebreaker Round
        </button>
      )}

      <div className={styles.section}>
        <span className={styles.sectionTitle}>Action Log</span>
        <div className={styles.log}>
          {actionLog.length === 0 ? (
            <span className={styles.empty}>No actions yet</span>
          ) : (
            actionLog.map((entry) => (
              <span key={entry.timestamp} className={styles.logEntry}>
                {entry.message}
              </span>
            ))
          )}
        </div>
      </div>
    </aside>
  );
}
