import type { PremiumBidCall } from "@ninety-nine/types";
import styles from "./PremiumBidPanel.module.css";

export interface PremiumBidPanelProps {
  /** Valid premium calls for the active player (from PlayerView.validPremiumCalls). */
  validCalls: PremiumBidCall[];
  /** Called when the player selects a premium call. */
  onCall: (call: PremiumBidCall) => void;
}

/**
 * Renders buttons for each valid premium bid call (declare, reveal, pass)
 * during the premium bidding phase. The engine pre-computes which calls
 * are legal — this component renders only those options.
 */
export function PremiumBidPanel({ validCalls, onCall }: PremiumBidPanelProps) {
  return (
    <div className={styles.panel}>
      <span className={styles.label}>Premium:</span>
      {validCalls.map((call) => (
        <button
          key={call}
          className={styles.callButton}
          onClick={() => onCall(call)}
        >
          {call}
        </button>
      ))}
    </div>
  );
}
