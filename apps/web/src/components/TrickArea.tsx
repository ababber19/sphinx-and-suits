import type { PlayerId, Trick } from "@ninety-nine/types";
import { Card } from "./Card";
import styles from "./TrickArea.module.css";

export interface TrickAreaProps {
  /** The trick to display (in-progress or completed). Null when no trick is active. */
  trick: Trick | null;
  /** Maps table positions to player IDs, relative to the controlled player. */
  positions: { bottom: PlayerId; left: PlayerId; right: PlayerId };
  /** Player display names keyed by ID. */
  playerNames: Record<PlayerId, string>;
}

/** Position keys in render order. */
const SLOTS = ["left", "right", "bottom"] as const;

/**
 * Displays the cards played to the current trick, arranged to match
 * player positions around the table. Highlights the winning card
 * when the trick is complete.
 */
export function TrickArea({ trick, positions, playerNames }: TrickAreaProps) {
  if (!trick) return <div className={styles.area} />;

  const trickComplete = trick.winnerId != null && trick.cards.length === 3;

  return (
    <div className={styles.area}>
      {SLOTS.map((slot) => {
        const playerId = positions[slot];
        const trickCard = trick.cards.find((tc) => tc.playerId === playerId);
        const isWinner = trick.winnerId === playerId;
        const isLoser = trickComplete && !isWinner && trickCard != null;
        const slotClass = [
          styles.slot,
          styles[slot],
          isWinner && styles.winner,
          isLoser && styles.loser,
        ]
          .filter(Boolean)
          .join(" ");

        return (
          <div key={slot} className={slotClass}>
            {trickCard ? (
              <>
                <div className={styles.cardWrapper}>
                  <Card card={trickCard.card} />
                </div>
                <span className={styles.playerLabel}>
                  {playerNames[playerId]}
                </span>
              </>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}
