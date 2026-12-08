# Scoring Function Implementation Plan

Three phases: heuristic scoring (this plan), PIMC, and per-suit evaluation. Only Phase 1 is detailed. Phase 2 (PIMC) comes before Phase 3 (per-suit) because PIMC is a proven architecture and serves as the measuring stick for whether Phase 1's heuristic errors justify Phase 3's complexity.

The algorithm source of truth is `docs/scoring-function-internals.md`. This plan covers how to implement it, in what order, and what changes to existing code are needed. Where this plan diverges from the internals doc (sections B.1, B.2, and 9), this plan takes precedence — the internals doc should be updated to match.

---

## Phase 1: Heuristic pTry/pForced Scoring

Implement the scoring function internals as designed, with these fixes from review:

1. **Premium evaluation uses expected points** with per-opponent penalties, not probability thresholds
2. **Hand-size normalization** via iterative proportional fitting in the card-location model (converge to tolerance, not fixed iterations)
3. **Opponent prior bid** = `(9 - candidateBid) / 2` during bidding, `(9 - myBid) / 2` during play. No fallback to a fixed constant.
4. **Seat order** added to observation for lead modeling (Phase 1 stores it; full use in Phase 2)
5. **Profile switch** in `scoreMove` — bot evaluates its own hand as DECLARED/REVEALED when it holds a premium bid
6. **Dead-bid fallback** — when max pMatchBid across all moves < 1e-6, score by expected trick points instead

### Step 1: Foundation — Types and Observation Changes

#### 1a. Update `PlanCard` in `packages/bot/src/v2/types.ts`

Add `pTry` and `pForced` fields. `pWin` becomes derived: `pTry` if the card is a designated winner, `pForced` otherwise.

```ts
interface PlanCard {
  card: Card;
  pTry: number;
  pForced: number;
  pWin: number;          // pTry if winner, pForced if loser
  classification: CardClassification;
}
```

#### 1a-ii. Add `useDualProbability` to `BotConfigV2` in `packages/bot/src/v2/types.ts`

```ts
// In BotConfigV2:
useDualProbability: boolean;   // true = pTry/pForced assignment search; false = pTry-only baseline
useProfileSwitch: boolean;     // true = switch to DECLARED/REVEALED profile when bot holds premium; false = always NEUTRAL
// In DEFAULT_V2_CONFIG:
useDualProbability: true,
useProfileSwitch: true,
```

`useDualProbability`: when false, `assignWinnersLosers` skips the 512-subset search and runs the Poisson-binomial once with pTry for all cards. Enables A/B comparison between the novel dual-value approach and a conventional single-value baseline.

`useProfileSwitch`: when false, `scoreMove` always uses the NEUTRAL profile regardless of whether the bot holds a premium bid. Enables A/B comparison of the novel profile-switching mechanism — does modeling opponents' increased aggression against a known premium actually improve play?

#### 1b. Add scoring-specific types in `packages/bot/src/v2/scoring/types.ts`

```ts
// The card-location model — P(card u is in location L) for every unseen card
interface ScoringContext {
  hand: Card[];
  opps: [PlayerId, PlayerId];
  trump: Suit | null;
  out: Card[];                              // unseen cards not in hand, played, or known bid-cards
  p: Map<PlayerId, Map<string, number>>;    // p[X][cardKey] = P(card in X's hand)
  pDead: Map<string, number>;               // P(card is a face-down bid-card)
  q: Map<PlayerId, number>;                 // opponent trick desire
}

// Adversary profile — how opponents behave toward the evaluated seat
interface Profile {
  qTry: number | null;    // null = use ctx.q[X]
  qLose: number | null;
  endplay: number;
  underplayRate: number;
}

// Winner/loser assignment result
interface Assignment {
  pMatch: number;
  winners: Set<string>;   // card keys in the winner set
  pmf: number[];          // P[exactly k tricks] for k = 0..n
}
```

#### 1c. Add constants in `packages/bot/src/v2/scoring/constants.ts`

All tunable constants from section D of the internals doc. Each has a starting value and is exported for tuning.

**Exception: `SUIT_DISCARD_BIAS` is replaced** by a computed function `suitDiscardBias(suit, bidTotal)` — see Step 2. The internals doc's fixed constants (D:1.40, S:1.10, H:0.85, C:0.65) are removed. `RANK_DISCARD_BIAS` remains as simple starting constants (A,K:0.70; Q:1.00; J,10,9:1.25; 8:1.00; 7,6:0.90), to be replaced later by self-model tables once scoreHand is working (see Step 9 future refinements).

#### 1d. Update `BotObservation` in `packages/bot/src/types.ts`

Add five fields:

| Field | Type | Source from PlayerView |
|---|---|---|
| `myBidCards` | `Card[] \| null` | `view.bidCards` during play; `null` during bidding (caller supplies hypothetical) |
| `currentTrick` | `TrickCard[]` | `view.currentTrick?.cards ?? []` |
| `tricksWonBy` | `Map<PlayerId, number>` | From `view.opponents[].tricksWon` + own `myTricksWon` |
| `opponentBidCards` | `Map<PlayerId, Card[] \| null>` | From `view.opponents[].bidCards` (visible only if declared/revealed) |
| `seatOrder` | `PlayerId[]` | Play order starting from leader of first trick (left of dealer). Derivable from `view.dealerIndex` and player list. Phase 2 needs this; storing it now avoids a later observation change. |

#### 1e. Update `buildObservation` in `packages/bot/src/observation.ts`

Populate the five new fields from PlayerView. `myBidCards` is `view.bidCards ?? null`. `currentTrick` is `view.currentTrick?.cards ?? []`. `tricksWonBy` aggregates from opponents' `tricksWon` plus the bot's own. `opponentBidCards` from opponents' exposed bid-cards. `seatOrder` derived from `dealerIndex` — the player to the dealer's left leads first.

#### 1f. Update `bid-selector.ts`

When constructing the hypothetical observation for each discard candidate, set `myBidCards` to the 3 discarded cards (the caller knows them). Currently it only sets `myHand` and `myBid`.

**Tests:** Type-check only. Confirm existing tests still pass.

---

### Step 2: Card-Location Model — `packages/bot/src/v2/scoring/context.ts`

Implement `buildScoringContext` (section B.1 of internals).

**Inputs:** BotObservation fields + optional hand/bidCards/knownHands overrides (for evaluating from another seat in the disruption calculation — the bot's own hand is passed as a known hand for the opponent's context).

**Key logic:**
- Enumerate all 36 cards, subtract hand, cardsPlayed, `myBidCards`, and any exposed opponent bid-cards to get `out`. Count `nDead = 6 - |knownBidCards|` (total 9 bid-cards minus 3 own minus any exposed opponent bid-cards)
- For each card in `out`, compute probability weights: `w[X]` (in opponent X's hand) and `wD` (is a face-down bid-card), based on `cardsRemaining`, `knownVoids`, discard bias (see below)
- **Suit discard bias — computed, not constant.** Replace the internals doc's fixed `SUIT_DISCARD_BIAS` table with a function `suitDiscardBias(suit, priorBid)` derived from combinatorics. The bid is the sum of 3 discarded cards' suit values (D=0, S=1, H=2, C=3). For each possible bid total, the number of ordered suit-triples producing it and the frequency of each suit within those triples is deterministically calculable (analogous to dice-roll distributions). For example, bid=3 has 10 ordered triples, of which diamonds appear in 9 — so a diamond is 2.25× more likely to be a bid-card than average for a bid-3 opponent. During bidding, `priorBid = (9 - candidateBid) / 2`; during play with unknown opponent bid, same prior. With a known opponent bid, use that bid directly. Weight across all possible opponent bids using the prior distribution to get a single suit bias per card. This replaces four arbitrary constants with a principled calculation that needs no tuning.
- **Rank discard bias — heuristic constants for now.** `RANK_DISCARD_BIAS` (A,K:0.70; Q:1.00; J,10,9:1.25; 8:1.00; 7,6:0.90) remains as a Phase 1 starting point. These will be replaced by self-model tables (see Step 9 future refinements) once scoreHand is functional, following the Kermit/GIB/Quackle pattern of using the bot's own evaluator as the opponent model.
- Apply hand-size normalization via iterative proportional fitting: alternate between scaling opponent columns to match `nCards[X]`, scaling `pDead` column to match `nDead`, and renormalizing rows. Loop until `max |Σ_u p[X][u] - nCards[X]|` < 0.01, not a fixed iteration count. Exclude cards in a revealed hand from the fitting (they have p = 1 and are already exact).

**Also compute** opponent trick desire `q[X]` (section B.2):
- Known bid: `clamp(need / tricksRemaining, Q_MIN, Q_MAX)`. Bust case (need < 0 or need > remaining): `Q_BUST`
- Unknown bid: `clamp((priorBid - won) / tricksRemaining, Q_UNKNOWN_MIN, Q_UNKNOWN_MAX)`
- **Fix #3 (opponent prior):** `priorBid = (9 - candidateBid) / 2` during bidding (the candidate bid is known for each discard), `(9 - myBid) / 2` during play. No fallback to a fixed constant. This avoids circularity since the candidate bid is an input, not derived from expected tricks.

**Tests:**
- With no voids or reveals and bid-cards subtracted: `out` has 24 cards, opponent card probabilities ≈ 9/24 each, bid-card probability ≈ 6/24 (adjusted by bias)
- With one opponent void in a suit: cards of that suit have `p[X][u] = 0`, redistributed to other opponent and bid-cards
- With one opponent revealed: their cards have `p[X][u] = 1`, all uncertainty shifts to other opponent. Revealed cards excluded from fitting loop.
- Hand-size constraint: `Σ p[X][u]` for each X equals their known card count (within 0.01)
- Fitting converges (doesn't loop forever) with multiple voids

---

### Step 3: Shared Primitives — `packages/bot/src/v2/scoring/primitives.ts`

Implement sections B.4 and B.5 of the internals.

**Functions:**

`suitOut(ctx, suit)` — cards in `ctx.out` of the given suit.

`poissonBinomialDP(probs)` — section 4. Standalone, no dependencies. Returns `P[k]` for k = 0..n. Used everywhere.

`heldCountPmf(ctx, X, cards)` — runs `poissonBinomialDP` on `[ctx.p[X][u] for u in cards]`. Returns the probability distribution of how many of those cards opponent X holds.

`stay(ctx, X, card, t)` — P(X still holds this card after t more rounds of its suit). Uses `heldCountPmf`. Cache per `(X, suit, t)`.

`voidThen(ctx, X, suit, t)` — P(X has no cards of this suit after t more rounds). Uses `heldCountPmf`. Cache per `(X, suit, t)`.

`hasTrump(ctx, X)` — P(X holds at least one trump). `1 - Π(1 - p[X][u])` over trump cards in `out`.

`want(ctx, X, card, q)` — P(X plays this card to beat ours). `min(WANT_MAX, q * (1 + HONOUR_BOOST / (1 + k)))` where k = number of same-suit cards above this one in `out`.

`pWin(ctx, card, t, qv)` — P(card wins a trick led at timing t). The core primitive (section B.5). Returns `{ win, dry }`. Combines `notOutranked` (product over higher cards) and `notRuffed` (product over opponents' void + trump probability).

**Tests:**
- `poissonBinomialDP([0.5, 0.5, 0.5])` → `[0.125, 0.375, 0.375, 0.125]`
- `poissonBinomialDP([1.0, 0.0])` → `[0.0, 1.0, 0.0]`
- `pWin` for Ace of trump with nothing higher → ≈ 1.0
- `pWin` for 6 of a non-trump suit → near 0
- `stay` returns 1 when t = 0
- `voidThen` returns 1 when suit is in knownVoids

---

### Step 4: Per-Card Evaluation — `packages/bot/src/v2/scoring/card-evaluator.ts`

Implement sections 1 and 2 of the internals.

**Functions:**

`computePTry(hand, ctx, profile)` — returns `Map<string, number>` keyed by card. Two-pass algorithm:
- Pass 1: quick winners via `pWin(ctx, c, a, qt)` for each card at its natural timing
- Ruff chances `E` from short side suits (trump deals only)
- Pass 2: for each card, find best timing `t` (max over `a..a+b` of `pWin * ENTRY^cost`), add ruff route for trumps

`computePForced(hand, ctx, profile, pTry)` — returns `Map<string, number>`. For each card:
- `forcedAt(t)` = `(w.win - w.dry) + w.dry * endplay` — note: `endplay = 1` for the trump suit (trump cards can't be discarded on another suit). Implement from the internals doc section 2, not this summary.
- Take min over timing range
- `noDuck` = chance no higher card is live for me to play under
- `pForced = min(pTry, noDuck * base)`

`assignWinnersLosers(cards, need, pTry, pForced, useDualProbability)` — section 3. When `useDualProbability` is true (default): search all 2^n subsets (n ≤ 9, so ≤ 512), substitute pTry for winners and pForced for losers, run `poissonBinomialDP`, keep the subset that maximizes `P[need]`. When false: skip the search, run `poissonBinomialDP` once with pTry for all cards, return `P[need]` directly (all cards designated as winners). This flag enables A/B comparison between the novel dual-value approach and a conventional single-value baseline.

**Tests** (pin q values explicitly in each test; use tolerances, not exact matches — these are regression tests against the prototype, not ground truth):
- Bare King at q=1/3: pTry ≈ 0.4 ± 0.1, pForced ≈ 0.3 ± 0.1 (unreliable both ways)
- A-K of a suit at q=1/3 (no trump): both pTry > 0.9
- Low cards (6, 7) at q=1/3: pTry < 0.1, pForced < 0.1 (controllable losers)
- Ace of trump at q=1/3: pTry > 0.9, pForced > 0.8 (hard to avoid winning)
- Assignment for bid 3 with 3 clear winners: winners = those 3 cards

---

### Step 5: `scoreHand` and Calibration Logger — `packages/bot/src/v2/move-scorer.ts`

Fill the existing stub. Implements section 5 of the internals.

```
1. bid = observation.myBid ?? calculateBidValue(myBidCards)
2. need = bid - myTricksWon
3. ctx = buildScoringContext(observation)
4. pTry, pForced for every card in hand
5. { pMatch, winners } = assignWinnersLosers(hand, need, pTry, pForced, config.useDualProbability)
6. score = pMatch
7. Build and return Plan
```

The optional `profile` parameter (default `NEUTRAL`) is needed for the premium evaluator (Step 8).

**Calibration logger (build alongside, not as an afterthought):** Log three well-defined pairs from self-play:
- `scoreHand` at bidding → did the bot match its bid at end of deal?
- `pMatchBid` of the chosen move each trick → did the bot match its bid at end of deal?
- `pNow` (trick outcome estimate) each trick → did the bot actually win that trick?

Do not log `pTry` against "did this card win" — `pTry` is a deal-long probability under a plan that changes every trick, making it hard to interpret. The three pairs above have clear ground truth.

**Tests:**
- Hand with clear winners/losers for its bid: score in range 0.6–0.95 (not "near 1.0" — prototype showed best hands at 0.66–0.95)
- Mismatched hand (bid 7 but only 3 high cards): score near 0
- 220-discard evaluation: best discard should keep extremes, discard middles (validate against Parlett's heuristic)

---

### Step 6: Trick Outcome and `scoreMove` — `packages/bot/src/v2/move-scorer.ts` + `packages/bot/src/v2/scoring/trick-outcome.ts`

**`estimateTrickOutcome(card, currentTrick, ctx, qv)`** — section 6.

Three cases:
- **3rd to play (2 cards on table):** deterministic — use `getTrickWinner`
- **2nd to play (1 card on table):** if our card beats the led card, `pWin = 1 - beatBy(ctx, thirdPlayer, ourCard, ...)`; otherwise `pWin = 0`
- **Leading (0 cards):** `pWin = pWin(ctx, card, 0, qv).win`

Helper `beatBy(ctx, X, currentWinner, ledSuit, q)` computes P(opponent X can beat the current winning card), accounting for higher cards in suit, void + ruff chance.

**`scoreMove(card, observation, config)`** — section 7.

```
1.  need = myBid - myTricksWon
2.  profile = NEUTRAL
    if config.useProfileSwitch && premiumBid.holder == myPlayerId:
        profile = (premiumBid.type == "declare") ? DECLARED : REVEALED
3.  ctxNow = buildScoringContext(observation)       // card still in hand
4.  ctxNext = buildScoringContext(observation')      // card removed, added to cardsPlayed
5.  pTry, pForced for remaining cards from ctxNext and profile
6.  Vwin = assignWinnersLosers(rest, need-1, ..., config.useDualProbability).pMatch
7.  Vlose = assignWinnersLosers(rest, need, ..., config.useDualProbability).pMatch
8.  qv = ctxNow.q
    if profile != NEUTRAL:
        qv = (Vwin >= Vlose) ? { X: profile.qTry } : { X: profile.qLose }
9.  pNow = estimateTrickOutcome(card, currentTrick, ctxNow, qv)
10. pMatchBid = pNow * Vwin + (1 - pNow) * Vlose
11. Dead-bid fallback: if this is the last candidate and max pMatchBid across
    all candidates < DEAD_BID_THRESHOLD (1e-6, in constants.ts),
    re-score all moves by expected trick points instead
12. if premiumBid.holder is an opponent AND Step 7 (disruption) is implemented:
        pDisruptPremium = computePDisruptPremium(card, observation)   // Step 7
        w2 = (premiumBid.type == "declare") ? config.declareW2 : config.revealW2
        score = pMatchBid + w2 * pDisruptPremium
    else:
        pDisruptPremium = null
        score = pMatchBid
13. Return { scoredMove, plan }
```

**Tests:**
- Last trick, need 1 more win, card that wins: score ≈ 1.0
- Last trick, need 0 more wins, card that wins: score ≈ 0.0 (must LOSE to match bid)
- 3rd to play: pNow is 0 or 1, score is exactly Vlose or Vwin
- With 2+ legal moves: highest-scoring move should be the intuitive choice for simple hands
- Bot holding a Declare: profile switches to DECLARED, opponents contest harder

---

### Step 7: Premium Disruption — `packages/bot/src/v2/scoring/disruption.ts`

**NOTE: This step needs a design review before implementation.** Like the premium evaluator (Step 8), disruption is a smaller element of gameplay and can be skipped initially — `scoreMove` sets `pDisruptPremium = null` and `score = pMatchBid` when disruption is not implemented. Revisit once Steps 1–6 are working.

Implement section 8 of the internals. This was not run in the prototype and is the most expensive piece — budget for surprises.

**Against a Reveal (opponent hand known):** build a context from the opponent's perspective with the bot's own hand passed as a known hand (not just hand and bid-cards — the `knownHands` override). Compute their P(match) in the resulting state after our move. `pDisrupt = 1 - P(opponent matches)`. If the opponent plays after us, iterate their legal replies and assume they pick their best.

**Against a Declare (only bid known):** sample 20 opponent hands from `ctx.p[H][u]`, use equal weights in Phase 1 (the internals doc's `holderMatch`-based weighting can be added later once we have play-history data). Run the Reveal procedure on each sample, take the average. Use the same samples for every candidate card in one decision. Seed the RNG from the observation for reproducibility.

**Tests:**
- Against a Reveal with opponent needing 0 more wins and only safe low cards remaining: disruption low (they'll duck successfully)
- Against a Reveal with opponent needing 0 more wins but their remaining card must win the suit we lead: disruption HIGH (they overshoot). This is the opposite of "disruption ≈ 0" — exact-bid means overshooting is failure too.
- Against a Reveal where our card takes a trick they need: disruption should be high
- Declare samples should produce consistent results across runs (seeded RNG)

---

### Step 8: Premium Evaluator — `packages/bot/src/v2/premium-evaluator.ts`

**NOTE: This step needs a design review before implementation.** The expected-points approach below is the current plan, but should be revisited with fresh eyes once Steps 1–5 are working and the core scoring pipeline is validated. Premium bidding is a smaller element of gameplay and can ship as the existing stub (always Pass) initially.

Replace the current stub. **Uses expected points with per-opponent penalties** (not summed, not probability thresholds).

```
pPass    = scoreHand(obs, config, NEUTRAL).score
pDeclare = scoreHand(obs, config, DECLARED).score
pReveal  = scoreHand(obs, config, REVEALED).score

contractBonus = 20                             // assume ~1 opponent succeeds on average; tunable

E(Pass)    = pPass * contractBonus
E(Declare) = pDeclare * (contractBonus + 30) - (1 - pDeclare) * 30
E(Reveal)  = pReveal * (contractBonus + 60) - (1 - pReveal) * 60

Pick the action with the highest expected value (E(Pass) is never negative, so no "Pass if all negative" check needed).
```

Per-opponent penalties mean: failure of a Declare costs the bot 30 points relative to each opponent (each opponent gains 30, bot gains 0). Not 60 (the summed reading). This means Reveal beats Declare when both have the same P(match) — which is correct, since the payoff scales proportionally.

Must respect overcall rules:
- If another player already Revealed: return Pass (can't overcall a Reveal)
- If another player Declared: can only Reveal to overcall, not Declare
- Evaluate only the options available via `view.validPremiumCalls`

**Tests:**
- Hand with P(match) ≈ 1.0 under all profiles: should Reveal (highest payoff)
- Hand with P(match) dropping sharply under REVEALED: should Declare or Pass
- Hand where Declare and Reveal have equal P(match): should Reveal (2x payoff, 2x penalty, same ratio — Reveal wins whenever Declare does)
- Overcall: if opponent Declared, bot can only Pass or Reveal

---

### Step 9: Integration and Self-Play

- Run the full v2 bot through `chooseActionV2` for all three phases
- Play bot-vs-bot games (v2 vs v1, v2 vs v2)
- Monitor calibration logs: bid-match rates, pNow accuracy, pMatchBid tracking
- Tune constants from the calibration data. Priority constants to tune first (from internals doc F.2): `HONOUR_BOOST`, `ENDPLAY`, `UNDERPLAY_RATE`, and `RANK_DISCARD_BIAS` (the last of which can be measured directly from bid-cards revealed at end of each deal)
- Note: tuning against self-play measures self-consistency, not absolute correctness. Phase 2 (PIMC) provides the reference for absolute accuracy.

**Future refinements (post Phase 1, pre Phase 2):**
- **Self-model discard tables.** Once scoreHand works, run it on sampled random 12-card hands, observe which 3 cards it discards for each bid, and tally discard frequency by suit, rank, and trump status. This builds empirical bias tables that replace both `RANK_DISCARD_BIAS` and supplement the combinatorial `suitDiscardBias` — following the established pattern from Kermit (Skat), GIB (Bridge), and Quackle (Scrabble), all of which used the program's own evaluator as the opponent model. The tables should be tallied by suit/rank/trump only, not conditioned on the bot's own holding — own cards are applied at runtime by zeroing impossible cards and renormalizing, which the location model already does.
- **PIMC limitation for hand evaluation.** Kermit's research found PIMC estimated win rates poorly for the lose-every-trick game (58% estimated vs 75% actual) — the closest analogue to low exact bids. Phase 2 should NOT replace the static evaluator for scoreHand/bidding. PIMC augments card play (scoreMove) while the heuristic evaluator remains for hand evaluation.

---

### File Layout (Phase 1)

```
packages/bot/src/
├── types.ts                        # MODIFIED: BotObservation + 5 fields
├── observation.ts                  # MODIFIED: populate new fields
├── v2/
│   ├── types.ts                    # MODIFIED: PlanCard + pTry/pForced
│   ├── bot.ts                      # unchanged
│   ├── bid-selector.ts             # MODIFIED: pass myBidCards in hypothetical observation
│   ├── card-selector.ts            # unchanged
│   ├── premium-evaluator.ts        # DEFERRED: stays as stub (always Pass) until Steps 1-6 are validated
│   ├── move-scorer.ts              # REWRITTEN: scoreHand + scoreMove
│   └── scoring/
│       ├── types.ts                # NEW: ScoringContext, Profile, Assignment
│       ├── constants.ts            # NEW: all tunable constants (including DEAD_BID_THRESHOLD)
│       ├── context.ts              # NEW: buildScoringContext
│       ├── primitives.ts           # NEW: pWin, stay, voidThen, poissonBinomialDP, etc.
│       ├── card-evaluator.ts       # NEW: computePTry, computePForced, assignWinnersLosers
│       ├── trick-outcome.ts        # NEW: estimateTrickOutcome, beatBy
│       └── disruption.ts           # DEFERRED: skipped until Steps 1-6 are validated
```

---

## Phase 2: PIMC

Replace the heuristic leaf evaluator with determinized search for card play. Sample 50-100 opponent hand distributions consistent with the card-location model and inference from Phase 1, solve each sampled world perfectly with a max^n solver (the game is 9 tricks, 27 cards — small enough for full-depth search), and average the results per candidate move. Each sampled world must include the opponents' bid-cards, since the solver needs every player's target. A shared sample cache keyed on the observation ensures the same deals are reused across candidate cards in one decision.

The scoring function interface (`scoreHand`, `scoreMove`) stays the same — PIMC replaces the heuristic internals for card play only. For bidding, `scoreHand` keeps the Phase 1 heuristic evaluator — both for performance (220 discards × 100 samples × full-depth solve is too expensive) and accuracy (Kermit's research found PIMC estimated win rates poorly for exact-bid scenarios, e.g. 58% estimated vs 75% actual for the lose-every-trick game). The heuristic evaluator may shortlist the top N candidates for PIMC refinement, but remains the primary bidding evaluator. `discardSampleSize` already provides the hook.

Turn order is needed: `seatOrder` from the observation tells the solver who plays next. The `plan` output has no natural PIMC equivalent (PIMC produces no per-card pTry/pForced), so the heuristic plan is kept for display purposes alongside the PIMC score.

Difficulty tiers emerge naturally: Phase 1 heuristics for easy/medium, PIMC for hard. The eval framework compares Phase 1 against Phase 2 on identical game states to quantify the heuristic's accuracy and identify which constants to tune.

---

## Phase 3: Per-Suit Evaluation (Conditional)

Whether to build this depends on what Phase 2 reveals. If PIMC shows that Phase 1's per-card independence errors significantly hurt bidding accuracy, per-suit evaluation replaces the pTry/pForced internals of `scoreHand` for more accurate bid selection.

For each suit independently, enumerate where the outstanding cards are (up to 3^8 ≈ 6,561 layouts per suit for 8 outstanding cards, weighted by the card-location model). For each layout, play out the suit optimally (want vs avoid tricks) to get a distribution of tricks won from that suit. Convolve the four suit distributions to get `P(total tricks = k)` for k = 0..9. This handles within-suit correlation exactly (A-K-Q together is better than their individual pTry values multiplied) while remaining fast enough for 220 discard evaluations. Cross-suit effects (ruffing, lead) are still approximate. "Play out the suit optimally" is the undesigned part — it is a small solver in its own right.
