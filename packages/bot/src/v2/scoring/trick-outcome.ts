/**
 * Trick-outcome estimation for the current trick.
 *
 * {@link estimateTrickOutcome} answers "if I play this card right now, what is
 * the probability I win this trick?" It handles three cases: leading (0 cards
 * on the table), second to play (1 card), and third to play (2 cards,
 * deterministic).
 *
 * {@link beatBy} is the core helper: P(opponent X can beat the current winning
 * card), accounting for higher cards in the led suit, the ruff chance when
 * void, and opponent willingness to play (via {@link want}).
 *
 * Implements section 6 of the internals doc.
 *
 * @module
 */
import type { Card, Suit, PlayerId, TrickCard } from "@ninety-nine/types";
import { cardKey, rankIndex, getTrickWinner } from "@ninety-nine/game-engine";
import type { ScoringContext, ScoringConstants } from "./types.js";
import { suitOut, pWin as pWinPrimitive, want, voidThen, hasTrump } from "./primitives.js";

/**
 * Returns true if card `b` beats card `a` given the led suit and trump.
 *
 * A card beats the current winner if:
 * - Same suit as the winner and higher rank, OR
 * - Trump suit when the winner is not trump (a ruff)
 * - Higher trump when both are trump
 */
function cardBeats(a: Card, b: Card, ledSuit: Suit, trump: Suit | null): boolean {
  const aIsTrump = trump !== null && a.suit === trump;
  const bIsTrump = trump !== null && b.suit === trump;

  if (bIsTrump && !aIsTrump) return true;
  if (bIsTrump && aIsTrump) return rankIndex(b.rank) < rankIndex(a.rank);
  if (!bIsTrump && !aIsTrump) {
    if (b.suit === ledSuit && a.suit === ledSuit) {
      return rankIndex(b.rank) < rankIndex(a.rank);
    }
    if (b.suit === ledSuit && a.suit !== ledSuit) return true;
  }
  return false;
}

/**
 * P(opponent X beats the current winning card `cur` in a trick led with `ledSuit`).
 *
 * When `cur` follows the led suit, the opponent can beat it by playing a higher
 * card of that suit (weighted by willingness {@link want} and whether they have
 * nothing lower to duck with), or by ruffing if void in the led suit and
 * holding trump.
 *
 * When `cur` is a trump played on a side-suit lead, the opponent can only beat
 * it by overruffing — being void in the led suit AND holding a higher trump.
 *
 * Implements the `beatBy` helper from section 6 of the internals doc.
 *
 * @param ctx - The scoring context (card-location model)
 * @param X - The opponent who might beat the current winner
 * @param cur - The card currently winning the trick
 * @param ledSuit - The suit that was led
 * @param q - X's trick desire
 * @param cache - Mutable cache for stay/voidThen
 * @param knownVoids - Known opponent voids
 */
export function beatBy(
  ctx: ScoringContext,
  X: PlayerId,
  cur: Card,
  ledSuit: Suit,
  q: number,
  cache: Map<string, number>,
  knownVoids: Map<PlayerId, Set<Suit>>,
  constants: ScoringConstants,
): number {
  if (cur.suit === ledSuit) {
    const hi = suitOut(ctx, ledSuit).filter((c) => rankIndex(c.rank) < rankIndex(cur.rank));
    const lo = suitOut(ctx, ledSuit).filter((c) => rankIndex(c.rank) > rankIndex(cur.rank));

    let noLow = 1;
    for (const l of lo) {
      noLow *= 1 - (ctx.p.get(X)!.get(cardKey(l)) ?? 0);
    }

    let notRank = 1;
    for (const u of hi) {
      const w = want(ctx, X, u, q, constants);
      const play = w + (1 - w) * noLow;
      notRank *= 1 - (ctx.p.get(X)!.get(cardKey(u)) ?? 0) * play;
    }

    let ruff = 0;
    if (ctx.trump !== null && ledSuit !== ctx.trump) {
      ruff = voidThen(ctx, X, ledSuit, 0, cache, knownVoids)
        * hasTrump(ctx, X) * q;
    }

    return 1 - notRank * (1 - ruff);
  } else {
    // cur is a trump played on a side-suit lead — only an overruff beats it
    const trumpAbove = suitOut(ctx, ctx.trump!).filter(
      (c) => rankIndex(c.rank) < rankIndex(cur.rank),
    );
    let notOver = 1;
    for (const u of trumpAbove) {
      notOver *= 1 - (ctx.p.get(X)!.get(cardKey(u)) ?? 0) * want(ctx, X, u, q, constants);
    }
    return voidThen(ctx, X, ledSuit, 0, cache, knownVoids) * (1 - notOver);
  }
}

/** Result of {@link estimateTrickOutcome}. */
export interface TrickOutcomeResult {
  /** P(the bot wins this trick by playing this card). */
  pWin: number;
}

/**
 * Estimates P(the bot wins this trick) if it plays the given card.
 *
 * Three cases by trick position:
 * - **Third to play** (2 cards down): deterministic — builds a full 3-card
 *   trick and calls `getTrickWinner`.
 * - **Second to play** (1 card down): if our card beats the lead, P(win) =
 *   1 - P(third player beats us). If not, P(win) = 0.
 * - **Leading** (0 cards): uses the pWin primitive at timing 0.
 *
 * @param card - The card the bot is considering playing
 * @param currentTrick - Cards already played this trick
 * @param myPlayerId - The bot's player ID
 * @param ctx - The scoring context
 * @param qv - Per-opponent trick desire
 * @param cache - Mutable cache for primitives
 * @param knownVoids - Known opponent voids
 */
export function estimateTrickOutcome(
  card: Card,
  currentTrick: TrickCard[],
  myPlayerId: PlayerId,
  ctx: ScoringContext,
  qv: Map<PlayerId, number>,
  cache: Map<string, number>,
  knownVoids: Map<PlayerId, Set<Suit>>,
  constants: ScoringConstants,
): TrickOutcomeResult {
  if (currentTrick.length === 2) {
    // Third to play: deterministic
    const trick = {
      cards: [...currentTrick, { playerId: myPlayerId, card }],
      leadPlayerId: currentTrick[0].playerId,
      winnerId: null,
      trickNumber: 0,
    };
    const winner = getTrickWinner(trick, ctx.trump);
    return { pWin: winner === myPlayerId ? 1 : 0 };
  }

  if (currentTrick.length === 1) {
    // Second to play: one card on table
    const lead = currentTrick[0];
    const ledSuit = lead.card.suit;
    const thirdPlayer = ctx.opps.find((o) => o !== lead.playerId)!;

    if (cardBeats(lead.card, card, ledSuit, ctx.trump)) {
      const b = beatBy(ctx, thirdPlayer, card, ledSuit, qv.get(thirdPlayer)!, cache, knownVoids, constants);
      return { pWin: 1 - b };
    } else {
      return { pWin: 0 };
    }
  }

  // Leading: 0 cards on table
  const result = pWinPrimitive(ctx, card, 0, qv, cache, knownVoids, constants);
  return { pWin: result.win };
}
