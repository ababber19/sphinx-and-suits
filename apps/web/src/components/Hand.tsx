import type { Card as CardType } from "@ninety-nine/types";
import { Card } from "./Card";
import styles from "./Hand.module.css";

export interface HandProps {
  /** Cards to render, in display order (already sorted by the engine). */
  cards: CardType[];
  /** Cards currently selected by the player (e.g. bid card picks). Compared by suit+rank. */
  selectedCards?: CardType[];
  /** Max cards that can be selected. When reached, unselected cards lose hover/click. */
  maxSelected?: number;
  /** Cards that are legal to play this turn. When non-null, cards outside this set are dimmed. */
  legalCards?: CardType[] | null;
  /** Render all cards face-down (opponent hands in non-debug mode). */
  faceDown?: boolean;
  /** Called when a card is clicked. Not passed when the hand is non-interactive. */
  onCardClick?: (card: CardType) => void;
}

/** Returns true if two cards match by suit and rank. */
function cardMatch(a: CardType, b: CardType): boolean {
  return a.suit === b.suit && a.rank === b.rank;
}

/**
 * Renders a row of overlapping cards.
 * Handles selection highlighting (shifted up + gold border) and legal-move dimming.
 * When faceDown, cards are shown as backs in a tighter row with no interaction.
 */
export function Hand({ cards, selectedCards = [], maxSelected, legalCards, faceDown = false, onCardClick }: HandProps) {
  const className = [styles.hand, faceDown && styles.faceDown].filter(Boolean).join(" ");
  const selectionFull = maxSelected != null && selectedCards.length >= maxSelected;

  return (
    <div className={className}>
      {cards.map((card) => {
        const isSelected = selectedCards.some((s) => cardMatch(s, card));
        const isDimmed = legalCards != null && !legalCards.some((l) => cardMatch(l, card));
        const isClickable = !faceDown && onCardClick && !isDimmed && (!selectionFull || isSelected);

        return (
          <Card
            key={`${card.suit}-${card.rank}`}
            card={card}
            faceDown={faceDown}
            selected={isSelected}
            dimmed={isDimmed}
            onClick={isClickable ? () => onCardClick(card) : undefined}
          />
        );
      })}
    </div>
  );
}
