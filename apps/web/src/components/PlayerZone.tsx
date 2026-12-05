import type { Card as CardType, PlayerId, BidValue, PremiumBidCall, Trick } from "@ninety-nine/types";
import { Card } from "./Card";
import { Hand } from "./Hand";
import styles from "./PlayerZone.module.css";

export interface PlayerZoneProps {
  playerId: PlayerId;
  name: string;
  cards: CardType[];
  score: number;
  isActive: boolean;
  isDealer: boolean;
  tricksWon: number;
  bid?: BidValue | null;
  premiumCall?: PremiumBidCall | null;
  faceDown?: boolean;
  selectedCards?: CardType[];
  maxSelected?: number;
  legalCards?: CardType[] | null;
  onCardClick?: (card: CardType) => void;
  bidCards?: CardType[] | null;
  bidCardsFaceDown?: boolean;
  wonTricks?: Trick[];
}

/**
 * Renders one player's area on the table: info bar (name, score, role badges) and their hand.
 * Used for both the controlled player (interactive, face-up) and opponents (view-only or face-down).
 */
export function PlayerZone({
  name,
  cards,
  score,
  isActive,
  isDealer,
  tricksWon,
  bid,
  premiumCall,
  faceDown = false,
  selectedCards,
  maxSelected,
  legalCards,
  onCardClick,
  bidCards,
  bidCardsFaceDown = false,
  wonTricks = [],
}: PlayerZoneProps) {
  const zoneClass = [styles.zone, isActive && styles.active].filter(Boolean).join(" ");

  return (
    <div className={zoneClass}>
      <div className={styles.info}>
        <span className={styles.name}>{name}</span>
        <span className={styles.score}>{score} pts</span>
        {isDealer && <span className={styles.dealer}>Dealer</span>}
        {bid != null && <span className={styles.bid}>Bid: {bid}</span>}
        {premiumCall && premiumCall !== "pass" && (
          <span className={styles.bid}>{premiumCall}</span>
        )}
        <span className={styles.tricks}>Tricks: {tricksWon}</span>
      </div>
      <div className={styles.handRow}>
        <Hand
          cards={cards}
          faceDown={faceDown}
          selectedCards={selectedCards}
          maxSelected={maxSelected}
          legalCards={legalCards}
          onCardClick={onCardClick}
        />
        {wonTricks.length > 0 && (
          <div className={styles.wonTricks}>
            {wonTricks.map((trick) => (
              <div key={trick.trickNumber} className={styles.trickPile}>
                {trick.cards.map((tc) => (
                  <Card key={`${tc.card.suit}-${tc.card.rank}`} card={tc.card} faceDown />
                ))}
              </div>
            ))}
          </div>
        )}
      </div>
      {bidCards && bidCards.length > 0 && (
        <div className={styles.bidCards}>
          <Hand cards={bidCards} faceDown={bidCardsFaceDown} />
        </div>
      )}
    </div>
  );
}
