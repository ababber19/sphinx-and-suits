import { Fragment } from "react";
import { useGameStore } from "../store/gameStore";
import type { BotMode } from "../store/gameStore";
import styles from "./DebugPanel.module.css";

export function DebugPanel() {
  const {
    gameState,
    controlledPlayer,
    actionLog,
    botModes,
    switchPlayer,
    finishRound,
    beginRound,
    setBotMode,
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
        <span className={styles.sectionTitle}>Bot Modes</span>
        {players.map((p) => (
          <div key={p.id} className={styles.botModeRow}>
            <span className={styles.stateLabel}>{p.name}</span>
            <select
              className={styles.botModeSelect}
              value={botModes[p.id] ?? "manual"}
              onChange={(e) => setBotMode(p.id, e.target.value as BotMode)}
            >
              <option value="manual">Manual</option>
              <option value="random">Random</option>
              <option value="easy">Easy</option>
              <option value="medium">Medium</option>
              <option value="hard">Hard</option>
            </select>
          </div>
        ))}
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
