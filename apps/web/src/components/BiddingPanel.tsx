import type { Card as CardType } from "@ninety-nine/types";
import { SUIT_BID_VALUES, BID_CARD_COUNT } from "@ninety-nine/types";
import styles from "./BiddingPanel.module.css";

export interface BiddingPanelProps {
  /** Cards currently selected for the bid. */
  selectedCards: CardType[];
  /** Called when the player confirms their 3-card bid selection. */
  onConfirm: () => void;
}

/**
 * Displays bid selection status during the bidding phase.
 * Shows the count of selected cards, the running bid value (sum of suit values),
 * and a confirm button that enables when exactly 3 cards are selected.
 */
export function BiddingPanel({ selectedCards, onConfirm }: BiddingPanelProps) {
  const count = selectedCards.length;
  const partialBid = selectedCards.reduce(
    (sum, c) => sum + SUIT_BID_VALUES[c.suit],
    0,
  );
  const isReady = count === BID_CARD_COUNT;

  return (
    <div className={styles.panel}>
      <div className={styles.info}>
        <span className={styles.count}>
          {count} of {BID_CARD_COUNT} selected
        </span>
        {count > 0 && (
          <span className={styles.bidValue}>Bid: {partialBid}</span>
        )}
      </div>
      <button
        className={styles.confirmButton}
        disabled={!isReady}
        onClick={onConfirm}
      >
        Confirm Bid
      </button>
    </div>
  );
}
