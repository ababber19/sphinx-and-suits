/**
 * Shared mathematical primitives for the scoring system.
 *
 * Every scoring function ultimately depends on {@link pWin} — the probability
 * a card wins a trick at a given timing. pWin is built from sub-primitives
 * that model opponent card holdings ({@link stay}, {@link voidThen},
 * {@link hasTrump}) and opponent behavior ({@link want}).
 *
 * {@link poissonBinomialDP} underpins all of these: it computes the probability
 * distribution over how many independent events (each with its own probability)
 * succeed.
 *
 * @module
 */
import type { Card, Suit, PlayerId } from "@ninety-nine/types";
import { cardKey, rankIndex } from "@ninety-nine/game-engine";
import type { ScoringContext, ScoringConstants } from "./types.js";

/**
 * Computes P[exactly k successes] for k = 0..n, given n independent events
 * each with its own success probability.
 *
 * Uses a standard DP recurrence: for each new event with probability p,
 * extend the distribution by one slot, adding the "success" and "failure"
 * contributions.
 *
 * @param probs - Array of success probabilities, one per independent event
 * @returns Array of length n+1 where result[k] = P(exactly k successes)
 */
export function poissonBinomialDP(probs: number[]): number[] {
  let dist = [1];
  for (const p of probs) {
    const next = new Array(dist.length + 1).fill(0);
    for (let k = 0; k < dist.length; k++) {
      next[k] += dist[k] * (1 - p);
      next[k + 1] += dist[k] * p;
    }
    dist = next;
  }
  return dist;
}

/**
 * Returns all cards in `ctx.out` of the given suit.
 *
 * @param ctx - The scoring context
 * @param suit - The suit to filter by
 */
export function suitOut(ctx: ScoringContext, suit: Suit): Card[] {
  return ctx.out.filter((c) => c.suit === suit);
}

/**
 * Returns the probability distribution of how many of the given cards
 * opponent X holds.
 *
 * Runs {@link poissonBinomialDP} on `ctx.p[X][u]` for each card u in the
 * provided set.
 *
 * @param ctx - The scoring context
 * @param X - The opponent player ID
 * @param cards - The set of cards to check
 * @returns Array where result[k] = P(X holds exactly k of these cards)
 */
export function heldCountPmf(ctx: ScoringContext, X: PlayerId, cards: Card[]): number[] {
  const probs = cards.map((c) => ctx.p.get(X)!.get(cardKey(c)) ?? 0);
  return poissonBinomialDP(probs);
}

/**
 * P(opponent X still holds card u after t more rounds of its suit have been
 * played, given X holds u now).
 *
 * Models suit depletion: if X holds k+1 cards of the suit and t rounds pass
 * (each shedding one card), a specific card survives with probability
 * max(0, k+1-t) / (k+1). Weights this across the distribution of k (how
 * many other cards of the suit X might hold).
 *
 * Returns 1 when t = 0 (no rounds have passed, card is definitely still held).
 *
 * Results are cached per (X, suit, t) on the provided cache map.
 *
 * @param ctx - The scoring context
 * @param X - The opponent player ID
 * @param card - The card in question
 * @param t - Number of further rounds of this suit before the card is played
 * @param cache - Mutable cache map, keyed by "X|suit|t"
 */
export function stay(
  ctx: ScoringContext,
  X: PlayerId,
  card: Card,
  t: number,
  cache: Map<string, number>,
): number {
  if (t === 0) return 1;

  const cacheKey = `${X}|${card.suit}|${t}`;
  const cached = cache.get(cacheKey);
  if (cached !== undefined) return cached;

  // Other cards of the same suit in 'out', excluding the card itself
  const others = suitOut(ctx, card.suit).filter((c) => cardKey(c) !== cardKey(card));
  const pmf = heldCountPmf(ctx, X, others);

  // k = how many OTHER cards of the suit X holds (excluding card u)
  // X holds k+1 total of the suit (the k others plus card u)
  // After t rounds, card u survives with probability max(0, k+1-t) / (k+1)
  let result = 0;
  for (let k = 0; k < pmf.length; k++) {
    result += pmf[k] * Math.max(0, k + 1 - t) / (k + 1);
  }

  cache.set(cacheKey, result);
  return result;
}

/**
 * P(opponent X has no cards of the given suit after t more rounds).
 *
 * If X holds k cards of the suit and t rounds pass, X is void iff k ≤ t.
 * Sums the held-count PMF over k = 0..t.
 *
 * Returns 1 immediately if the suit is in X's known voids.
 *
 * Results are cached per (X, suit, t) on the provided cache map.
 *
 * @param ctx - The scoring context
 * @param X - The opponent player ID
 * @param suit - The suit to check
 * @param t - Number of further rounds of this suit before the check
 * @param cache - Mutable cache map, keyed by "X|suit|t"
 * @param knownVoids - Known voids from observation, for the early-out check
 */
export function voidThen(
  ctx: ScoringContext,
  X: PlayerId,
  suit: Suit,
  t: number,
  cache: Map<string, number>,
  knownVoids: Map<PlayerId, Set<Suit>>,
): number {
  if (knownVoids.get(X)?.has(suit)) return 1;

  const cacheKey = `${X}|${suit}|${t}`;
  const cached = cache.get(cacheKey);
  if (cached !== undefined) return cached;

  const cards = suitOut(ctx, suit);
  const pmf = heldCountPmf(ctx, X, cards);

  let result = 0;
  for (let k = 0; k <= Math.min(t, pmf.length - 1); k++) {
    result += pmf[k];
  }

  cache.set(cacheKey, result);
  return result;
}

/**
 * P(opponent X holds at least one trump card).
 *
 * Computed as 1 - P(X holds none of the trump cards in out).
 * Returns 0 if there is no trump suit.
 *
 * @param ctx - The scoring context
 * @param X - The opponent player ID
 */
export function hasTrump(ctx: ScoringContext, X: PlayerId): number {
  if (ctx.trump === null) return 0;
  const trumpCards = suitOut(ctx, ctx.trump);
  let pNone = 1;
  for (const u of trumpCards) {
    pNone *= 1 - (ctx.p.get(X)!.get(cardKey(u)) ?? 0);
  }
  return 1 - pNone;
}

/**
 * P(opponent X plays card u to beat ours).
 *
 * Higher for the top outstanding cards in a suit — the HONOUR_BOOST makes X
 * more willing to play their best available card. The boost decays with k,
 * the number of cards in `out` of the same suit ranked above u.
 *
 * Capped at WANT_MAX to avoid certainty.
 *
 * @param ctx - The scoring context
 * @param X - The opponent player ID
 * @param card - The card X might play
 * @param q - X's trick desire (probability they want to win)
 */
export function want(ctx: ScoringContext, X: PlayerId, card: Card, q: number, constants: ScoringConstants): number {
  const higher = suitOut(ctx, card.suit).filter((c) => {
    return rankAbove(c, card);
  });
  const k = higher.length;
  return Math.min(constants.wantMax, q * (1 + constants.honourBoost / (1 + k)));
}

/** Result of {@link pWin}: probability the card wins, and the "dry" portion. */
export interface PWinResult {
  /** P(card wins a trick in which its suit is led, at timing t). */
  win: number;
  /** The portion of `win` where both opponents are void in the suit. */
  dry: number;
}

/**
 * P(card c wins a trick led at timing t).
 *
 * The core primitive. Combines two factors:
 * 1. **notOutranked**: product over each higher card in the suit of the
 *    probability no opponent plays it (by choice or because forced).
 * 2. **notRuffed**: for side suits in a trump deal, the probability no
 *    opponent is void and ruffs with a trump.
 *
 * Also returns `dry` — the portion of `win` where both opponents are out of
 * the suit entirely. This is needed by `computePForced` to separate the
 * "stuck on lead" case from the "someone can follow suit" case.
 *
 * @param ctx - The scoring context
 * @param card - The card being evaluated
 * @param t - Number of further rounds of this suit played before this card
 * @param qv - Per-opponent trick desire, keyed by player ID
 * @param cache - Mutable cache map for stay/voidThen
 * @param knownVoids - Known voids from observation
 */
export function pWin(
  ctx: ScoringContext,
  card: Card,
  t: number,
  qv: Map<PlayerId, number>,
  cache: Map<string, number>,
  knownVoids: Map<PlayerId, Set<Suit>>,
  constants: ScoringConstants,
): PWinResult {
  const s = card.suit;
  const cardsInSuit = suitOut(ctx, s);
  const higher = cardsInSuit.filter((c) => rankAbove(c, card));
  const lower = cardsInSuit.filter((c) => rankAbove(card, c));

  // For each opponent, precompute P(X cannot duck under our card)
  const noLower = new Map<PlayerId, number>();
  for (const X of ctx.opps) {
    let prod = 1;
    for (const l of lower) {
      prod *= 1 - (ctx.p.get(X)!.get(cardKey(l)) ?? 0) * stay(ctx, X, l, t, cache);
    }
    noLower.set(X, prod);
  }

  // P(no higher card is played against us)
  let notOutranked = 1;
  for (const u of higher) {
    let beta = 0;
    for (const X of ctx.opps) {
      const w = want(ctx, X, u, qv.get(X)!, constants);
      const play = w + (1 - w) * noLower.get(X)!;
      beta += (ctx.p.get(X)!.get(cardKey(u)) ?? 0) * stay(ctx, X, u, t, cache) * play;
    }
    notOutranked *= 1 - Math.min(1, beta);
  }

  // Ruff and void calculations (only relevant for side suits in trump deals)
  const side = ctx.trump !== null && s !== ctx.trump;
  let notRuffed = 1;
  let ruffFree = 1;
  let exhausted = 1;

  for (const X of ctx.opps) {
    const v = voidThen(ctx, X, s, t, cache, knownVoids);
    exhausted *= v;
    if (side) {
      const ht = hasTrump(ctx, X);
      notRuffed *= 1 - v * ht * qv.get(X)!;
      ruffFree *= 1 - ht * qv.get(X)!;
    }
  }

  const win = notOutranked * notRuffed;
  const dry = Math.min(win, exhausted * ruffFree);

  return { win, dry };
}

/**
 * Returns true if card `a` outranks card `b` within the same suit.
 * Both cards must be the same suit for this to be meaningful.
 * Uses the RANKS ordering where index 0 (Ace) is highest.
 */
function rankAbove(a: Card, b: Card): boolean {
  return rankIndex(a.rank) < rankIndex(b.rank);
}
