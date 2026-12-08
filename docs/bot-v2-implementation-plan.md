# Bot v2 Implementation Plan — Plan-Based Card Play

> Implementation plan for the v2 bot engine. Replaces the v1 if-then priority cascade with a unified plan-based model using per-card win probabilities and a single scoring function. All v1 code stays untouched — v2 is entirely additive.

## Design Decisions

- **Plan persistence:** Plan is rebuilt fresh each bot call from current game state. No plan is passed between calls — `buildPlan` reconstructs from the hand, cards played, and known voids. The bot is stateless. Plan persistence for the eval framework can be added later without changing the bot itself.
- **Difficulty:** None for now. One implementation — the full heuristic plan-based model. Difficulty tiers come later based on performance.
- **Old code:** Untouched. All v2 code lives in new files with v2 suffixes. Old bots remain fully functional.
- **No simulation:** Everything is heuristic. PIMC is a future addition for Hard mode.

---

## 1. New Types and Interfaces

**File: `packages/bot/src/types-v2.ts`**

### `CardClassification`

```
"guaranteed_win" | "planned_win" | "planned_loss" | "guaranteed_loss"
```

Label for a card based on its pWin value. Drives plan construction and adaptation. Used by `PlanCard`, `plan-builder.ts`, and debug output.

### `PlanCard`

```
{ card: Card, pWin: number, classification: CardClassification }
```

A card in the bot's hand annotated with its win probability and classification. `pWin` is the probability of this card *winning* a trick (0.0 to 1.0) — not confidence in the plan for this card. For planned losses, confidence in the plan is `(1 - pWin)`. Used by `Plan`, `move-scorer.ts`, `plan-builder.ts`.

### `Plan`

```
{ bid: BidValue, cards: PlanCard[], expectedTricks: number, variance: number, trickNumber: number }
```

The bot's strategy for the current deal — which cards to win with and which to lose with. `expectedTricks` is the sum of all cards' pWin values (the hand's projected trick count from remaining cards, not counting tricks already won). `variance` is the sum of `pWin × (1 - pWin)` for all cards (measures plan uncertainty — low when cards are mostly guaranteed wins/losses, high when many cards are borderline). Both are recomputed whenever the plan is built or adapted. Built during bid selection, adapted after each trick. Passed between bot calls via `BotDecisionV2`. Used by every v2 module.

### `ScoredMove`

```
{ card: Card, score: number, pMatchBid: number, pDisruptPremium: number | null }
```

A per-trick evaluation of one legal move. Unlike `PlanCard` (which describes a card's general trick-winning potential for the whole deal), `ScoredMove` evaluates what playing that card *right now in this specific trick* does to the bot's chances of matching its bid. Includes sub-scores for transparency. Computed fresh each trick by `move-scorer.ts`, returned in `BotDecisionV2.debug` for evaluation/tuning.

### `BotDecisionV2`

```
{ action: PlayerAction, plan: Plan, debug?: { allScoredMoves?, candidatesEvaluated?, pWinBreakdown? } }
```

What the v2 bot returns — the chosen action, the plan that was built for this decision, and optional debug data. Returned by `chooseActionV2` in `bot-v2.ts`. The plan is included for debug/eval visibility — the caller doesn't need to pass it back.

### `BotConfigV2`

```
{
  declareW2: number,                // default 0.5 — blocking weight when opponent declared
  revealW2: number,                 // default 1.0 — blocking weight when opponent revealed
  discardSampleSize: number,        // default 220 (all C(12,3) combinations)
  declareConfidenceThreshold: number,  // default 0.75
  revealConfidenceThreshold: number,   // default 0.90
}
```

Tunable parameters that affect decisions. Classification thresholds (guaranteed_win at 0.9, planned_win at 0.5, etc.) are internal constants in `plan-builder.ts` — they only affect label assignment, not gameplay. Used by every v2 module. A `DEFAULT_V2_CONFIG` constant provides starting values.

---

## 2. New Functions

### A. Probability Engine

**File: `packages/bot/src/probability.ts`**

#### `computePWin(card, hand, trump, cardsPlayed, knownVoids, opponentCardCounts): number`

Computes the probability (0–1) that a single card will win a trick over the course of the game. This is the core of the v2 system — everything downstream depends on it. Called by `plan-builder.ts` and `bid-selector-v2.ts`.

Factors considered:
- Rank position in suit (how many higher cards are still unaccounted for)
- Trump vs non-trump status
- Suit length in hand (more cards held → fewer for opponents → higher chance an opponent is void → higher cut risk for non-trump cards in that suit)
- Cover cards (lower cards that protect mid-rank cards by being spent first)
- Trump stripping potential (enough high trumps to clear opponents' trump)
- Void suits (cutting opportunity for low trumps when that suit is led)
- No-trump simplification (no cutting possible, Aces approach 1.0)

#### `getRemainingInSuit(suit, cardsPlayed, myHand): Card[]`

Returns all cards in a given suit that haven't been played and aren't in the bot's hand — the cards that might be in opponents' hands. Used by `computePWin` and `countHigherRemaining`.

#### `countHigherRemaining(card, cardsPlayed, myHand): number`

Counts how many cards in the same suit outrank this card and are still unaccounted for. Zero means this card is the highest remaining in its suit. Used by `computePWin` as the primary rank-position factor.

#### `countCoverCards(card, hand): number`

Counts cards in the bot's hand that are in the same suit but lower rank than the given card. These can be "spent" under opponents' higher cards, eventually promoting the given card to highest remaining. Used by `computePWin` for the cover card bonus.

#### `estimateCutRisk(suit, hand, trump, knownVoids, opponentCardCounts): number`

Estimates the probability (0–1) that an opponent is void in a given suit and could cut a non-trump card led in that suit. The more cards the bot holds in a suit, the fewer remain for opponents, making it *more* likely one of them is void and can cut with trump. Known voids from trick history increase the estimate further. Used by `computePWin` to penalize non-trump cards in suits where the bot holds many cards.

#### `estimateStripViability(hand, trump, cardsPlayed): number`

Estimates how likely (0–1) the bot can strip all opponent trumps by leading high trumps. Based on how many high trumps the bot holds vs how many are unaccounted for. Used by `computePWin` to boost non-trump high cards when stripping is viable (opponents can't cut after being stripped).

---

### B. Plan Builder

**File: `packages/bot/src/plan-builder.ts`**

#### `buildPlan(hand, bid, trump, cardsPlayed, knownVoids, opponentCardCounts, config): Plan`

Constructs a Plan from a hand by computing pWin for each card and classifying it. Called during bid selection (from the chosen 9-card hand) and again each trick during play (rebuilt fresh with current game state — no separate adaptation step). Used by `bid-selector-v2.ts` and `bot-v2.ts`.

---

### C. Scoring Function

**File: `packages/bot/src/move-scorer.ts`**

#### `scoreMoves(legalMoves, plan, observation, config): ScoredMove[]`

The single decision function for all card play — leading, following suit, can't follow suit. Evaluates every legal move by computing `P(match bid | move)` and optionally `P(premium bidder misses | move)`, combines them with blocking weights, returns scored moves sorted best-first. Called by `card-player-v2.ts`.

Scoring formula:
```
score = 1.0 × pMatchBid + W2 × pDisruptPremium
```
Where W2 = 0 (no premium), config.declareW2, or config.revealW2.

#### `computePMatchBid(move, plan, observation): number`

Computes `P(I exactly match my bid | I play this move)` using a Gaussian approximation. Estimates the expected final trick count and variance of remaining outcomes, then evaluates the normal PDF at the bid value. Higher when expected tricks are close to bid AND variance is low. Called by `scoreMoves`.

Steps:
1. `pWinThisTrick` = estimate whether we win the current trick with this move
2. Expected final tricks `E` = weighted average of win/lose outcomes
3. Variance `V` = sum of `pWin × (1-pWin)` for remaining cards (independent Bernoulli approximation)
4. `P(match) = gaussianPdf(bid, E, sqrt(V))`

#### `estimateTrickOutcome(move, currentTrick, observation, plan): number`

Estimates the probability (0–1) that playing a specific card wins the current trick. Handles all situations: leading (use card's pWin as proxy), following suit and beating current winner (estimate if remaining player can beat us), following suit and losing (≈0), trumping in (estimate overtrump risk), discarding (0). Called by `computePMatchBid`.

#### `computePDisruptPremium(move, observation, plan): number`

Estimates the probability (0–1) that playing this move increases the chance the premium bidder misses their bid. Based on the immediate trick impact — does our move take a trick the premium bidder needs, or give them one they don't want? Called by `scoreMoves` only when a premium bid is active.

#### `gaussianPdf(x, mean, stddev): number`

Standard normal PDF evaluation. Utility math function. Called by `computePMatchBid` and `bid-selector-v2.ts`.

---

### D. Bid Selector

**File: `packages/bot/src/bid-selector-v2.ts`**

#### `selectBidCardsV2(hand, trump, config): { bidCards: [Card,Card,Card]; plan: Plan }`

Evaluates all 220 possible 3-card discards and picks the one whose bid value best matches the remaining hand's expected tricks. Ties are broken deterministically (first candidate wins). Returns the chosen bid cards AND the Plan for the resulting 9-card hand. The Plan carries into the play phase. Called by `bot-v2.ts` during the bidding phase.

Key improvement over v1: scores using `gaussianPdf(bidValue, expectedTricks, σ)` instead of `-abs(estimatedTricks - bidValue)`. This correctly prefers lower-variance hands — a hand with expectedTricks=5.0±0.5 scores higher for bid 5 than one with 5.0±2.0.

---

### E. Card Player

**File: `packages/bot/src/card-player-v2.ts`**

#### `playCardV2(plan, observation, config, legalMoves): { card: Card; scoredMoves: ScoredMove[] }`

Selects a card to play by running all legal moves through the scoring function and picking the highest-scoring one. Thin wrapper around `scoreMoves`. Returns the chosen card and all scored moves for debug/eval. Called by `bot-v2.ts` during the playing phase.

---

### F. Premium Evaluator

**File: `packages/bot/src/premium-evaluator-v2.ts`**

#### `makePremiumCallV2(plan, observation, config): PremiumBidCall`

Decides whether to pass, declare, or reveal by estimating `confidence_exposed` — how likely the bot matches its bid if opponents know its bid (declare) or bid + hand (reveal). Plans with mostly guaranteed wins/losses (few borderline cards) are hard to disrupt → high confidence_exposed → safe to declare/reveal. Called by `bot-v2.ts` during the premium bidding phase.

Decision flow:
1. Compute `confidence` = `gaussianPdf(bid, expectedTricks, σ)` from the plan
2. `borderlineRatio` = fraction of cards with pWin in the uncertain range (0.3–0.7)
3. `confidence_exposed(declare)` = confidence × (1 − borderlineRatio × 0.3)
4. `confidence_exposed(reveal)` = confidence × (1 − borderlineRatio × 0.6)
5. Compare against thresholds → reveal / declare / pass

---

### G. Bot Entry Point

**File: `packages/bot/src/bot-v2.ts`**

#### `chooseActionV2(view, config): BotDecisionV2`

Top-level dispatcher. Takes a PlayerView (what the bot can see) and config. Dispatches to the appropriate v2 function based on game phase and returns the action + plan. Called by the frontend's `generateSmartActionV2`.

Phase routing:
- **bidding** → `selectBidCardsV2` → creates new Plan
- **premiumBidding** → `makePremiumCallV2` → Plan unchanged
- **playing** → `buildPlan` (fresh from current game state) → `playCardV2` → returns Plan

---

### H. Shared Utilities

**File: `packages/bot/src/card-analysis-v2.ts`**

#### `beatsCard(a, b, ledSuit, trump): boolean`

Returns true if card `a` beats card `b` given the led suit and trump. Trump beats non-trump; higher rank beats lower within the same category. Reimplemented from the v1 private function to avoid modifying v1 code. Used by `move-scorer.ts` (trick outcome estimation) and `probability.ts`.

#### `currentWinningCard(trick, trump): Card | null`

Returns the card currently winning an in-progress trick. Used by `estimateTrickOutcome` in `move-scorer.ts`.

#### `groupBySuit(cards): Map<Suit, Card[]>`

Groups cards by suit. General utility used across multiple v2 modules.

---

## 3. Existing Functions to Modify

**No v1 bot files are modified.** All v1 code stays as-is.

Changes to existing files:

| File | Change |
|---|---|
| `packages/bot/src/index.ts` | Add v2 barrel exports (new types, new functions) |
| `apps/web/src/store/gameStore.ts` | Add `generateSmartActionV2` and "v2" bot mode option (no plan state needed — bot is stateless) |

---

## 4. Game Engine Dependencies

### Used from game-engine (no changes needed):

| Function | Location | Used for |
|---|---|---|
| `calculateBidValue` | bid.ts | Computing bid value from 3 discarded cards' suits |
| `cardEquals` | card-utils.ts | Value equality for Card objects (suit + rank match) |
| `rankIndex` | card-utils.ts | Rank ordering (A=0 … 6=8) for comparisons |
| `getLegalPlays` | trick.ts | Determining which cards the bot can legally play |
| `getTrickWinner` | trick.ts | Resolving completed tricks during scoring estimation |
| `compareByRank` | card-utils.ts | Sorting cards by rank |
| `SUITS`, `RANKS` | @ninety-nine/types | Enumerating all cards for "remaining cards" computation |

### Needed but not in game-engine — implemented bot-side:

| Function | Why not in game-engine | Where implemented |
|---|---|---|
| `beatsCard` | Private in v1 card-player.ts; touching v1 is out of scope | `card-analysis-v2.ts` |
| `getRemainingInSuit` | New analysis need; not a game rule | `probability.ts` |
| `countHigherRemaining` | New analysis need; not a game rule | `probability.ts` |

**No game-engine changes required.**

---

## 5. Heuristic vs Simulation Boundaries

Everything in v2 is heuristic. This table shows the current approach and where simulation would slot in for a future Hard mode:

| Computation | v2 (heuristic) | Future Hard (PIMC) |
|---|---|---|
| pWin per card | Formula: rank position, trump, suit length, cover cards, voids, stripping | Same heuristic as initial estimate, refined by simulation |
| P(match bid \| move) | Gaussian approximation over remaining pWin values | Sample 150 worlds, simulate remaining tricks, count exact matches |
| P(win this trick) | Heuristic: card strength relative to current trick state | Falls out of PIMC simulation directly |
| P(premium bidder misses) | Heuristic: immediate trick impact on their needed tricks | PIMC simulates both players' full outcomes |
| Bid evaluation | Sum pWin + Gaussian P(exact match) | Top 20 candidates refined with PIMC |
| confidence_exposed | Borderline card ratio heuristic | PIMC with informed opponent simulation policy |

The scoring function signature is the same regardless of whether probabilities come from heuristics or simulation. Swapping in PIMC later means changing the probability computation, not the decision logic.

---

## 6. Implementation Order

Each phase is independently testable before the next depends on it. Phases 4 and 5 can run in parallel.

```
Phase 1: Types + utilities
    types-v2.ts, card-analysis-v2.ts
    Tests: compile-time only
         │
         ▼
Phase 2: Probability engine
    probability.ts — computePWin + all helpers
    Tests: known hands → expected pWin ranges
         │
         ▼
Phase 3: Plan builder
    plan-builder.ts — buildPlan
    Tests: classification correctness, rebuild-with-new-info behavior
         │
         ├──────────────────────────────┐
         ▼                              ▼
Phase 4: Bid selector          Phase 5: Scoring function
    bid-selector-v2.ts             move-scorer.ts
    Tests: bid/hand combos         Tests: move rankings
         │                              │
         └──────────────┬───────────────┘
                        ▼
Phase 6: Card player
    card-player-v2.ts
    Tests: full scenario → expected card
                        │
                        ▼
Phase 7: Premium evaluator
    premium-evaluator-v2.ts
    Tests: declare/reveal/pass decisions
                        │
                        ▼
Phase 8: Bot entry point
    bot-v2.ts — chooseActionV2 dispatcher + plan threading
    index.ts — add v2 exports
    Tests: integration across phases
                        │
                        ▼
Phase 9: Frontend integration
    gameStore.ts — v2 bot mode, Plan storage in zustand
    Tests: manual playtesting
                        │
                        ▼
Phase 10: Validation
    Build/lint/typecheck across monorepo
    Bot-vs-bot simulated games
    Plan debug output inspection
```

---

## 7. Potential Issues

### A. Gaussian independence assumption is wrong

The scoring function treats each remaining card's trick outcome as an independent Bernoulli(pWin) trial. In reality, trick outcomes are correlated — winning trick 3 determines who leads trick 4, which affects everything. The variance estimate will be inaccurate.

**Why it's probably OK:** We use P(match bid) for relative ranking of moves, not as a true probability. If the error affects all moves similarly, the ranking is preserved. The Gaussian form also correctly captures that lower-variance positions are better for exact-match goals.

**If it's not OK:** The bot will make choices that look wrong in hindsight. The eval framework will surface this. Fix: adjust the variance formula, use a different distribution, or add a correlation correction term.

### B. pWin is the hardest function to validate

There's no ground truth for "correct pWin of the Queen of hearts given this game state." The initial formula is an educated guess. Getting it right is iterative.

**Mitigation:** Structure pWin as clearly separated factors so each can be tuned independently. Include pWinBreakdown in debug output. Write tests for extreme cases where pWin IS knowable (Ace of trump with nothing higher remaining → ~0.95+). Use bot-vs-bot games to measure aggregate bid-match rate and tune from there.

### C. Leading trick outcome estimation is imprecise

When leading, we don't know what opponents will play. `estimateTrickOutcome` for a lead is a guess based on card strength. High cards are reliably estimated; mid-cards are uncertain.

**Mitigation:** Use the card's plan pWin as a proxy for P(win when leading). This is imperfect (pWin represents "wins a trick at some point" not "wins when led specifically") but reasonable. If this proves problematic, add a lead-specific adjustment.

### D. Blocking heuristic is a rough model

Computing P(premium bidder misses | my move) accurately would require simulating the rest of the game. The heuristic version only reasons about the current trick's immediate impact.

**Mitigation:** Start simple — does our move take or give a trick that affects the premium bidder's count? Don't try to model downstream effects. The W2 weights can be tuned to compensate for the heuristic's crudeness.

### E. Gaussian pdf produces near-zero scores when off-plan

If expected tricks drifts far from bid (game went badly), the Gaussian pdf value approaches zero for all moves. All moves score ~0, making the choice arbitrary.

**Mitigation:** When the best score across all moves is below a floor (e.g., 1e-6), fall back to minimizing `abs(expectedFinal - bid)` — the v1-style gap scoring. This handles the degenerate case without overcomplicating the normal path.

### F. Card identity across calls requires value comparison

The Plan carries Card objects between calls. These must match cards in PlayerView.hand by value (suit + rank), not by reference, since they're different object instances. Using `===` would silently fail.

**Mitigation:** Use `cardEquals` consistently in `adaptPlan` when removing played cards and matching plan cards to hand cards. Add a test for this case.

### G. Frontend integration is minimal

The v2 bot is stateless — no plan needs to be stored between calls. The frontend just calls `chooseActionV2(view, config)` and dispatches the returned action. Simpler than v1, which stores `botExpectedTricks` between phases. Debug plan data can optionally be logged or displayed.

---

## New File Layout

All files are additive — no existing files are modified except `index.ts` (exports) and `gameStore.ts` (frontend integration).

```
packages/bot/src/
├── index.ts                  # updated: add v2 exports
├── types.ts                  # unchanged (v1)
├── observation.ts            # unchanged (v1)
├── hand-evaluator.ts         # unchanged (v1)
├── bid-selector.ts           # unchanged (v1)
├── card-player.ts            # unchanged (v1)
├── premium-evaluator.ts      # unchanged (v1)
├── world-sampler.ts          # unchanged (v1)
│
├── types-v2.ts               # NEW: Plan, PlanCard, ScoredMove, BotConfigV2, BotDecisionV2
├── card-analysis-v2.ts       # NEW: beatsCard, currentWinningCard, groupBySuit
├── probability.ts            # NEW: computePWin + all helpers
├── plan-builder.ts           # NEW: buildPlan, adaptPlan
├── bid-selector-v2.ts        # NEW: selectBidCardsV2
├── move-scorer.ts            # NEW: scoreMoves, computePMatchBid, estimateTrickOutcome
├── card-player-v2.ts         # NEW: playCardV2
├── premium-evaluator-v2.ts   # NEW: makePremiumCallV2
└── bot-v2.ts                 # NEW: chooseActionV2

packages/bot/tests/
├── ... (all existing v1 tests unchanged)
├── probability.test.ts       # NEW
├── plan-builder.test.ts      # NEW
├── bid-selector-v2.test.ts   # NEW
├── move-scorer.test.ts       # NEW
├── card-player-v2.test.ts    # NEW
├── premium-evaluator-v2.test.ts  # NEW
└── bot-v2.test.ts            # NEW
```

---

## Addendum: Revised Scoring Architecture

> Added after implementation began. The sections above describe the original plan including the Gaussian scoring approach. This addendum supersedes the scoring-related sections (§2C, §2D, §5, and parts of §7) with a unified scoring model. The original sections are preserved above as "Alternative A" — a valid implementation to benchmark against.

### Core Change: One Scoring Function

The original plan had separate modules for different concerns: `plan-builder.ts` computed pWin per card independently, `move-scorer.ts` used a Gaussian approximation to rank moves, and each phase called these in a specific sequence. The revised architecture replaces this with a **single scoring function** that is the sole decision-maker across all phases.

The scoring function:
- Takes a card to play + full game state (hand, cards played by everyone, tricks won, bid, trump, opponent info, etc.)
- Returns a score
- Handles all internal logic: evaluating the resulting state after playing that card, recomputing remaining card strengths, estimating trick outcomes — whatever it needs
- Returns a `Plan` object as a byproduct for eval/debug visibility

Every phase uses it the same way: **enumerate legal options, score each, pick the highest.**

### How Each Phase Uses It

**Bidding:** For each of the 220 possible 3-card discards:
1. Compute the bid value from the discard's suits
2. Call the scoring function on the resulting 9-card hand to evaluate the hand's strength relative to that bid
3. The scoring function internally evaluates which card would be played first, then which card next, etc. — recursively if needed
4. Pick the discard with the highest score

**Premium bidding:** Decide declare/reveal/pass using information from the scoring function. The bot is stateless, so the scoring function recalculates from the current 9-card hand, bid, and any additional context (opponent bids, game scores). The exact premium decision logic is TBD — it may use the same score, or a confidence metric derived from it.

**Playing:** For each legal move:
1. Call the scoring function with that card + current game state
2. The scoring function evaluates the resulting state: estimates trick outcome, recomputes pWin for remaining cards in the new state, scores how likely we are to match the bid from there
3. If a premium bid is active, also factors in disruption (W2 weighting)
4. Pick the legal move with the highest score

### What Changes from the Original Plan

| Original | Revised |
|---|---|
| `buildPlan` called explicitly by dispatcher before play/premium | Scoring function builds the plan internally and returns it |
| `plan-builder.ts` as a separate module called by `bot.ts` | Plan construction is internal to the scoring function |
| pWin computed once per card, reused as-is by scorer | pWin recomputed per hypothetical move in the resulting state |
| Gaussian approximation for P(match bid) | Scoring formula TBD — Gaussian is one option to benchmark |
| `move-scorer.ts` uses pre-built plan as input | Scoring function is self-contained; produces plan as output |
| Separate `computePMatchBid`, `estimateTrickOutcome`, `gaussianPdf` | Internal to scorer — may exist as helpers but not part of public interface |

### What Stays the Same

- **File layout:** `v2/` directory structure, same file names. `move-scorer.ts` becomes the home of the unified scoring function instead of Gaussian-specific logic.
- **Types:** `Plan`, `PlanCard`, `ScoredMove`, `BotDecisionV2`, `BotConfigV2` — may evolve in details but the shapes are right.
- **Bot entry point (`bot.ts`):** Still a dispatcher that routes by phase. Simpler now — no explicit `buildPlan` calls.
- **Shared utilities (`card-analysis.ts`):** `beatsCard`, `currentWinningCard`, `groupBySuit` — still needed.
- **Probability helpers (`probability.ts`):** `computePWin`, `getRemainingInSuit`, `countHigherRemaining`, etc. — still needed. Called by the scoring function internally rather than by a separate plan builder.
- **Game engine dependencies:** No changes.
- **v1 code:** Untouched.
- **Stateless bot:** Plan rebuilt fresh each call. This means `scoreHand` is called twice for the same hand — once during bidding (to evaluate the winning discard) and again during premium bidding (to re-derive the plan). A stateful bot could carry the bidding result forward and skip the premium recalculation. Optimization opportunity for later.

### Scoring Function Interface

The exact internal implementation is TBD. What's fixed is the contract:

```
scoreMove(card, gameState) → { score: number, plan: Plan }
```

Where `gameState` includes everything the scorer needs: hand, bid, trump, cards played, tricks won, known voids, opponent card counts, opponent bids, premium bid state, config.

The scorer is a black box. Different implementations can be swapped in and benchmarked via the eval framework. This directly enables:
- **Difficulty tiers:** Different scoring implementations = different bot difficulties. Run each through bot-vs-bot eval, measure bid-match rate and win rate, assign difficulty labels based on results.
- **A/B testing:** Compare Gaussian vs recursive vs any other approach on the same game states.

### Implementation Notes

**Scoring during bidding is expensive.** Evaluating all 9 cards recursively (which plays first, then which of the remaining 8, etc.) is 9! = 362,880 paths per discard. With 220 discards, that's ~80M paths. Will need bounded depth, pruning, or a simpler heuristic for bid evaluation vs play evaluation. This is internal to the scorer and doesn't affect the outline.

**Premium bidding details are TBD.** The scoring function provides enough information to make a premium decision, but the exact mechanism (confidence threshold, borderline card ratio, or something else) will be figured out during implementation.

### Revised Implementation Order

The top-down order from the coding prompt still applies. What changes is that `plan-builder.ts` is no longer a separate phase — its logic lives inside the scoring function.

```
1. v2/types.ts          — All v2 types (done)
2. v2/bot.ts            — Entry point dispatcher (done, may simplify further)
3. v2/bid-selector.ts   — Bid selection (calls scoring function internally)
4. v2/premium-evaluator.ts — Premium decision (details TBD)
5. v2/card-player.ts    — Card play selection (calls scoring function)
6. v2/move-scorer.ts    — THE scoring function (internals TBD)
7. v2/probability.ts    — pWin computation (called by scorer internally)
8. v2/card-analysis.ts  — Shared utilities: beatsCard, currentWinningCard, groupBySuit
```

`plan-builder.ts` may still exist as a helper inside the scorer, or its logic may be inlined. That's an implementation detail for when we build `move-scorer.ts`.
