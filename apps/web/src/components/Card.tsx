import type { Card as CardType, Suit } from "@ninety-nine/types";
import styles from "./Card.module.css";

/** All card SVGs loaded eagerly via Vite glob — resolves to hashed asset URLs at build time. */
const svgModules = import.meta.glob<string>("../assets/cards/*.svg", {
  eager: true,
  import: "default",
});

/** Maps full suit names to the single-character codes used in SVG filenames. */
const SUIT_CODE: Record<Suit, string> = {
  clubs: "C",
  diamonds: "D",
  hearts: "H",
  spades: "S",
};

/**
 * Resolves a card to its Vite-hashed SVG asset URL.
 * Filename convention: `{rank}{suit}.svg` where rank "10" is encoded as "T".
 */
function getSvgUrl(card: CardType): string {
  const rank = card.rank === "10" ? "T" : card.rank;
  const key = `../assets/cards/${rank}${SUIT_CODE[card.suit]}.svg`;
  return svgModules[key];
}

/** Returns the Vite-resolved asset URL for the card back SVG. */
function getBackUrl(): string {
  return svgModules["../assets/cards/1B.svg"];
}

export interface CardProps {
  /** The card to display. Ignored when faceDown is true. */
  card: CardType;
  /** Render the card back instead of the face. */
  faceDown?: boolean;
  /** Visual state: card is part of the current selection (shifted up, gold outline). */
  selected?: boolean;
  /** Visual state: card is not a legal play (faded out, non-interactive). */
  dimmed?: boolean;
  /** Click handler. When absent the card is non-interactive. */
  onClick?: () => void;
}

/** Produces a human-readable label like "Ace of hearts" for screen readers. */
function getAltText(card: CardType, faceDown: boolean): string {
  if (faceDown) return "Card back";
  return `${card.rank} of ${card.suit}`;
}

/**
 * Renders a single playing card as an SVG image.
 * Size is controlled by the parent container's width — the card maintains a 5:7 aspect ratio.
 */
export function Card({ card, faceDown = false, selected = false, dimmed = false, onClick }: CardProps) {
  const src = faceDown ? getBackUrl() : getSvgUrl(card);
  const className = [
    styles.card,
    onClick && styles.clickable,
    selected && styles.selected,
    dimmed && styles.dimmed,
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div className={className} onClick={onClick}>
      <img src={src} alt={getAltText(card, faceDown)} draggable={false} />
    </div>
  );
}
