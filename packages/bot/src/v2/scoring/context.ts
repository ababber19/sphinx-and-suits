/**
 * Card-location probability model for the scoring system.
 *
 * Builds a {@link ScoringContext} that maps every unseen card to a probability
 * distribution across opponents' hands and face-down bid-cards. This is the
 * foundation every scoring function reads from.
 *
 * @module
 */
import type { Card, Suit, PlayerId } from "@ninety-nine/types";
import { SUIT_BID_VALUES } from "@ninety-nine/types";
import { DECK, cardKey } from "@ninety-nine/game-engine";
import type { BotObservation } from "../../types.js";
import type { ScoringContext, ScoringConstants } from "./types.js";

/**
 * Precomputed suit discard bias table, indexed by bid total (0–9) then suit
 * value (D=0, S=1, H=2, C=3).
 *
 * Each entry is a multiplier (average across suits = 1.0) representing how
 * much more or less likely a card of that suit is to be a bid-card given the
 * opponent's bid total. Computed from the combinatorics of ordered 3-card
 * suit-value triples that produce each bid total.
 *
 * This is a structural property of the bidding system, independent of any
 * specific hand. Hand-specific adjustments (e.g. the bot holds all 9 diamonds)
 * are applied later in {@link buildScoringContext} via zeroing and normalization.
 */
const SUIT_BIAS_TABLE = buildSuitBiasTable();

/**
 * Builds the suit discard bias table by enumerating all 4^3 = 64 ordered
 * suit-value triples.
 *
 * For each bid total b, counts how many times each suit value (0–3) appears
 * across all positions of all triples summing to b. Normalizes so the average
 * bias across the 4 suits equals 1.0.
 *
 * Example for bid=3 (10 triples, 30 total suit slots):
 *   D appears 12 times → bias 1.6
 *   S appears 9 times  → bias 1.2
 *   H appears 6 times  → bias 0.8
 *   C appears 3 times  → bias 0.4
 */
function buildSuitBiasTable(): number[][] {
  const table: number[][] = [];
  for (let b = 0; b <= 9; b++) {
    const counts = [0, 0, 0, 0];
    let numTriples = 0;
    for (let v1 = 0; v1 <= 3; v1++) {
      for (let v2 = 0; v2 <= 3; v2++) {
        for (let v3 = 0; v3 <= 3; v3++) {
          if (v1 + v2 + v3 === b) {
            counts[v1]++;
            counts[v2]++;
            counts[v3]++;
            numTriples++;
          }
        }
      }
    }
    const avgPerSuit = (3 * numTriples) / 4;
    table.push(counts.map((c) => (avgPerSuit > 0 ? c / avgPerSuit : 1.0)));
  }
  return table;
}

/**
 * Returns the suit discard bias for a given suit and opponent bid.
 *
 * For an integer bid, looks up the precomputed bias directly. For a fractional
 * bid (e.g. priorBid = 2.5 when the opponent's bid is unknown), linearly
 * interpolates between floor and ceil.
 *
 * During bidding with unknown opponent bids, the caller passes
 * `priorBid = (9 - candidateBid) / 2`. During play, `(9 - myBid) / 2`.
 * With a known opponent bid (Declared/Revealed), the actual bid is passed.
 *
 * @param suit - The suit to get the bias for
 * @param priorBid - The known or estimated opponent bid total (0–9)
 * @returns Multiplier where 1.0 = average likelihood, >1 = more likely to be a bid-card
 */
export function suitDiscardBias(suit: Suit, priorBid: number): number {
  const sv = SUIT_BID_VALUES[suit];
  const lo = Math.max(0, Math.min(9, Math.floor(priorBid)));
  const hi = Math.max(0, Math.min(9, Math.ceil(priorBid)));
  if (lo === hi) return SUIT_BIAS_TABLE[lo][sv];
  const frac = priorBid - Math.floor(priorBid);
  return (1 - frac) * SUIT_BIAS_TABLE[lo][sv] + frac * SUIT_BIAS_TABLE[hi][sv];
}

/**
 * Builds the card-location probability model from the bot's observation.
 *
 * For every unseen card, computes the probability it resides in each opponent's
 * hand or is a face-down bid-card. Accounts for:
 * - Cards removed from the pool (own hand, own bid-cards, cards played, exposed bid-cards)
 * - Known opponent hands from Reveal (pinned to p=1, excluded from fitting)
 * - Known voids (opponent can't hold cards of that suit)
 * - Suit and rank discard bias (some cards are more likely to be bid-cards)
 * - Hand-size constraints via iterative proportional fitting
 *
 * Also computes opponent trick desire q[X] — how much each opponent wants
 * the next trick, based on their known or estimated bid and progress.
 *
 * @param observation - The bot's current view of the game state
 * @returns A {@link ScoringContext} used by all downstream scoring functions
 */
export function buildScoringContext(observation: BotObservation, constants: ScoringConstants): ScoringContext {
  const { myPlayerId, myHand, myBidCards, trump, cardsPlayed, cardsRemaining,
    knownVoids, opponentBids, opponentRevealedHands, opponentBidCards,
    myTricksWon, tricksRemaining } = observation;

  const opps = [...cardsRemaining.keys()] as [PlayerId, PlayerId];

  // --- Determine known cards out of play ---
  const removedKeys = new Set<string>();
  for (const c of myHand) removedKeys.add(cardKey(c));
  for (const c of cardsPlayed) removedKeys.add(cardKey(c));
  if (myBidCards) {
    for (const c of myBidCards) removedKeys.add(cardKey(c));
  }

  // Exposed opponent bid-cards (from Declare/Reveal) are known to be out of play
  let exposedBidCardCount = 0;
  for (const [, cards] of opponentBidCards) {
    if (cards) {
      for (const c of cards) removedKeys.add(cardKey(c));
      exposedBidCardCount += cards.length;
    }
  }

  // Face-down bid-cards with unknown identity: 9 total minus our 3 minus exposed
  const nDead = 6 - exposedBidCardCount;

  // --- Build known hands (from Reveal) minus cards already played ---
  const playedKeys = new Set(cardsPlayed.map(cardKey));
  const knownHands = new Map<PlayerId, Card[]>();
  for (const [pid, hand] of opponentRevealedHands) {
    if (hand) {
      knownHands.set(pid, hand.filter((c) => !playedKeys.has(cardKey(c))));
    }
  }

  // --- Build 'out': every card that might be in an opponent's hand or face-down ---
  // Revealed hand cards remain in 'out' with pinned probabilities (p=1).
  // Only cards in our hand, played, own bid-cards, and exposed bid-cards are removed.
  const out: Card[] = DECK.filter((c) => !removedKeys.has(cardKey(c)));

  // 'free' cards: those in 'out' whose location is uncertain (not in a known hand)
  const knownHandKeys = new Set<string>();
  for (const [, hand] of knownHands) {
    for (const c of hand) knownHandKeys.add(cardKey(c));
  }

  // --- Compute eligible cards per opponent without a known hand ---
  // E[X] = free cards whose suit is not in X's known voids
  const eligible = new Map<PlayerId, Set<string>>();
  for (const X of opps) {
    if (knownHands.has(X)) continue;
    const voids = knownVoids.get(X) ?? new Set();
    const e = new Set<string>();
    for (const u of out) {
      if (knownHandKeys.has(cardKey(u))) continue;
      if (!voids.has(u.suit)) e.add(cardKey(u));
    }
    eligible.set(X, e);
  }

  // --- Prior bid for suit discard bias ---
  const myBid = observation.myBid ?? 3;
  const priorBid = (9 - myBid) / 2;

  // --- Compute initial probability weights for each card in 'out' ---
  // First compute G: sum of bias over all free cards (for dead-card normalization)
  let biasSum = 0;
  for (const u of out) {
    if (knownHandKeys.has(cardKey(u))) continue;
    biasSum += suitDiscardBias(u.suit, priorBid) * constants.rankDiscardBias[u.rank];
  }

  const p = new Map<PlayerId, Map<string, number>>();
  for (const X of opps) p.set(X, new Map());
  const pDead = new Map<string, number>();

  for (const u of out) {
    const key = cardKey(u);

    // Cards in a revealed hand: pinned probabilities
    let pinned = false;
    for (const [X, hand] of knownHands) {
      if (hand.some((c) => cardKey(c) === key)) {
        p.get(X)!.set(key, 1);
        const other = opps.find((o) => o !== X)!;
        p.get(other)!.set(key, 0);
        pDead.set(key, 0);
        pinned = true;
        break;
      }
    }
    if (pinned) continue;

    // Uncertain cards: compute weights
    const nCards = new Map<PlayerId, number>();
    for (const X of opps) nCards.set(X, cardsRemaining.get(X) ?? 0);

    const w = new Map<PlayerId, number>();
    for (const X of opps) {
      if (knownHands.has(X)) {
        w.set(X, 0);
      } else {
        const e = eligible.get(X)!;
        w.set(X, e.has(key) ? (nCards.get(X)! / e.size) : 0);
      }
    }

    const bias = suitDiscardBias(u.suit, priorBid) * constants.rankDiscardBias[u.rank];
    const wD = biasSum > 0 ? (nDead * bias) / biasSum : 0;

    const tot = (w.get(opps[0])!) + (w.get(opps[1])!) + wD;
    if (tot === 0) {
      for (const X of opps) p.get(X)!.set(key, 0);
      pDead.set(key, 1);
    } else {
      for (const X of opps) p.get(X)!.set(key, w.get(X)! / tot);
      pDead.set(key, wD / tot);
    }
  }

  // --- Iterative proportional fitting ---
  // Scale columns (opponent hands and dead pile) to match known sizes, then
  // renormalize rows, until hand-size constraints are satisfied within tolerance.
  const IPF_TOLERANCE = 0.01;
  const IPF_MAX_ITERATIONS = 100;

  const uncertainKeys: string[] = out
    .map(cardKey)
    .filter((k) => !knownHandKeys.has(k));

  for (let iter = 0; iter < IPF_MAX_ITERATIONS; iter++) {
    // Scale each opponent column to match their known card count
    for (const X of opps) {
      if (knownHands.has(X)) continue;
      const target = cardsRemaining.get(X)!;
      let colSum = 0;
      for (const k of uncertainKeys) colSum += p.get(X)!.get(k)!;
      if (colSum > 0) {
        const scale = target / colSum;
        for (const k of uncertainKeys) p.get(X)!.set(k, p.get(X)!.get(k)! * scale);
      }
    }

    // Scale dead column to match nDead
    if (nDead > 0) {
      let deadSum = 0;
      for (const k of uncertainKeys) deadSum += pDead.get(k)!;
      if (deadSum > 0) {
        const scale = nDead / deadSum;
        for (const k of uncertainKeys) pDead.set(k, pDead.get(k)! * scale);
      }
    }

    // Renormalize each row so probabilities sum to 1
    for (const k of uncertainKeys) {
      const rowSum = p.get(opps[0])!.get(k)! + p.get(opps[1])!.get(k)! + pDead.get(k)!;
      if (rowSum > 0) {
        for (const X of opps) p.get(X)!.set(k, p.get(X)!.get(k)! / rowSum);
        pDead.set(k, pDead.get(k)! / rowSum);
      }
    }

    // Check convergence
    let maxError = 0;
    for (const X of opps) {
      if (knownHands.has(X)) continue;
      let colSum = 0;
      for (const k of uncertainKeys) colSum += p.get(X)!.get(k)!;
      maxError = Math.max(maxError, Math.abs(colSum - cardsRemaining.get(X)!));
    }
    if (nDead > 0) {
      let deadSum = 0;
      for (const k of uncertainKeys) deadSum += pDead.get(k)!;
      maxError = Math.max(maxError, Math.abs(deadSum - nDead));
    }
    if (maxError < IPF_TOLERANCE) break;
  }

  // --- Compute opponent trick desire q[X] ---
  const q = computeTrickDesire(opps, observation, constants);

  return { hand: myHand, opps, trump, out, p, pDead, q };
}

/**
 * Computes how much each opponent wants the next trick.
 *
 * Known bid: q = need / tricksRemaining, clamped to [Q_MIN, Q_MAX].
 * If the opponent's contract is already busted (need < 0 or need > remaining),
 * q = Q_BUST (they still score 1 per trick with nothing to protect).
 *
 * Unknown bid: uses prior estimate (9 - myBid) / 2, clamped to a narrower
 * range [Q_UNKNOWN_MIN, Q_UNKNOWN_MAX] reflecting higher uncertainty.
 *
 * @param opps - The two opponent player IDs
 * @param observation - The bot's current observation
 * @returns Map from opponent ID to their trick desire (0–1)
 */
function computeTrickDesire(
  opps: [PlayerId, PlayerId],
  observation: BotObservation,
  constants: ScoringConstants,
): Map<PlayerId, number> {
  const { opponentBids, tricksRemaining, tricksWonBy, myTricksWon } = observation;
  const myBid = observation.myBid ?? 3;
  const priorBid = (9 - myBid) / 2;
  const R = tricksRemaining;

  const q = new Map<PlayerId, number>();

  for (const X of opps) {
    const info = opponentBids.get(X) ?? null;

    if (info !== null) {
      const need = info.bid - info.tricksWon;
      if (need < 0 || need > R) {
        q.set(X, constants.qBust);
      } else {
        q.set(X, Math.min(constants.qMax, Math.max(constants.qMin, need / R)));
      }
    } else {
      const won = tricksWonBy.get(X) ?? (9 - R - myTricksWon) / 2;
      const desire = R > 0 ? (priorBid - won) / R : 0;
      q.set(X, Math.min(constants.qUnknownMax, Math.max(constants.qUnknownMin, desire)));
    }
  }

  return q;
}
