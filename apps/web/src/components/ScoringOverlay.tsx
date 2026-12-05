import type { PlayerId, RoundResult } from "@ninety-nine/types";
import styles from "./ScoringOverlay.module.css";

export interface ScoringOverlayProps {
  roundResult: RoundResult;
  cumulativeScores: Record<PlayerId, number>;
  playerNames: Record<PlayerId, string>;
  isGameOver: boolean;
  winnerId: PlayerId | null;
  onContinue: () => void;
  onNewGame: () => void;
}

export function ScoringOverlay({
  roundResult,
  cumulativeScores,
  playerNames,
  isGameOver,
  winnerId,
  onContinue,
  onNewGame,
}: ScoringOverlayProps) {
  return (
    <div className={styles.overlay}>
      <div className={styles.panel}>
        {isGameOver ? (
          <h2 className={styles.gameOverTitle}>Game Over</h2>
        ) : (
          <h2 className={styles.title}>
            Round {roundResult.roundNumber} Results
          </h2>
        )}

        <div className={styles.playerCards}>
          {roundResult.scores.map((entry) => {
            const rowClass = [
              styles.playerCard,
              entry.succeeded ? styles.succeeded : styles.failed,
            ].join(" ");

            return (
              <div key={entry.playerId} className={rowClass}>
                <div className={styles.playerHeader}>
                  <span className={styles.playerName}>
                    {playerNames[entry.playerId]}
                  </span>
                  <span className={styles.resultBadge}>
                    {entry.succeeded ? "Contract Made" : "Contract Failed"}
                  </span>
                </div>

                <div className={styles.statRow}>
                  <span className={styles.statLabel}>Bid</span>
                  <span className={styles.statValue}>{entry.bid ?? "—"}</span>
                </div>
                <div className={styles.statRow}>
                  <span className={styles.statLabel}>Tricks Won</span>
                  <span className={styles.statValue}>{entry.tricksWon}</span>
                </div>
                {entry.contractBonus > 0 && (
                  <div className={styles.statRow}>
                    <span className={styles.statLabel}>Contract Bonus</span>
                    <span className={styles.bonusValue}>+{entry.contractBonus}</span>
                  </div>
                )}
                {entry.premiumBonus > 0 && (
                  <div className={styles.statRow}>
                    <span className={styles.statLabel}>Premium Bonus</span>
                    <span className={styles.bonusValue}>+{entry.premiumBonus}</span>
                  </div>
                )}
                <div className={styles.totalRow}>
                  <span className={styles.statLabel}>Round Score</span>
                  <span className={styles.totalValue}>{entry.totalRoundScore}</span>
                </div>
                <div className={styles.cumulativeRow}>
                  <span className={styles.statLabel}>Total</span>
                  <span className={styles.cumulativeValue}>
                    {cumulativeScores[entry.playerId] ?? 0}
                  </span>
                </div>
              </div>
            );
          })}
        </div>

        {isGameOver && winnerId && (
          <p className={styles.winnerText}>
            {playerNames[winnerId]} wins!
          </p>
        )}
        {isGameOver && !winnerId && (
          <p className={styles.winnerText}>Draw!</p>
        )}

        <div className={styles.actions}>
          {isGameOver ? (
            <button className={styles.continueButton} onClick={onNewGame}>
              New Game
            </button>
          ) : (
            <button className={styles.continueButton} onClick={onContinue}>
              Continue
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
