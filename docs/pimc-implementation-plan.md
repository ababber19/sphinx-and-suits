# PIMC Card Play — Implementation Outline

Replaces the Poisson-binomial scoring function during **card play only** with Perfect Information Monte Carlo (PIMC). Bidding and premium evaluation stay on the existing Poisson path. The two methods are toggled via config so they can be compared head-to-head in the eval framework.

**Changes in this revision**

- Sampler pool now excludes the bot's own bid cards (§2, `sampler.ts`).
- World weight redefined: the circular `suitDiscardBias(suit, bid)` term is replaced by a bid prior, the rank bias, and an optional bust penalty (§2, `sampler.ts`).
- Per-decision RNG seed is derived from `pimcSeed` plus the decision state (§2, `pimc-scorer.ts`).
- `SolverState` has a single leader field (§2, `types.ts`).
- Heuristic policy no longer wastes a high card on a trick it cannot win (§2, `playout.ts`).
- `PimcScoredMove` logs effective sample size and the predicted trick-count distribution (§2, `types.ts`).
- Eval plan reworked: per-card calibration dropped for PIMC, variance ratio computed from the logged trick distribution, calibration caveat added (§7).
- Open decisions collected in §8.

---

## 1. Config Changes — `packages/bot/src/v2/types.ts`

Add to `BotConfigV2`:

| Field | Type | Default | Purpose |
|---|---|---|---|
| `playMethod` | `"poisson" \| "pimc"` | `"poisson"` | Which scoring method to use for card play |
| `pimcSamples` | `number` | `50` | Number of worlds to sample per decision |
| `pimcSolverStrategy` | `"heuristic" \| "maxn" \| "paranoid"` | `"heuristic"` | How to play out each sampled world |
| `pimcObjective` | `"matchBid" \| "expectedScore"` | `"matchBid"` | What the score measures |
| `pimcSeed` | `number \| null` | `null` | Base RNG seed for reproducible eval runs (null = random) |
| `pimcTimeLimitMs` | `number` | `0` | Time budget per decision (0 = unlimited; for future maxn) |
| `pimcNodeLimit` | `number` | `0` | Node budget per decision (0 = unlimited; for future maxn) |

When `playMethod` is `"poisson"`, all `pimc*` fields are ignored and the existing `scoreMove` path runs unchanged.

Add to the tunable constants (`constants.ts`):

| Constant | Purpose |
|---|---|
| `bidPrior` | Relative likelihood of each bid value 0–9, used in the world weight. Values still to be set (see §8). |
| `bustWeight` | Multiplier applied to a world for each opponent whose implied bid is already impossible. `1` disables the penalty. Value still to be set (see §8). |

---

## 2. New Directory — `packages/bot/src/v2/pimc/`

### `types.ts`

```ts
interface SampledWorld {
  hands: Map<PlayerId, Card[]>;         // each opponent's remaining playing hand
  bidCards: Map<PlayerId, Card[]>;      // each opponent's 3 bid-cards (suits → their bid)
  opponentBids: Map<PlayerId, BidValue>; // derived from bidCards
  weight: number;                        // likelihood weight (see sampler.ts)
}

interface SolverState {
  hands: Map<PlayerId, Card[]>;        // all 3 players' hands (bot + 2 opponents)
  trump: Suit | null;
  bids: Map<PlayerId, BidValue>;       // all 3 players' bids
  tricksWon: Map<PlayerId, number>;    // tricks won so far
  currentTrick: TrickCard[];           // partially played trick (0–2 cards)
  leader: PlayerId;                    // who led (or will lead) the current trick;
                                       // set to the winner when a trick resolves
  tricksRemaining: number;
  playerOrder: PlayerId[];             // turn order (3 players)
}

interface SolverResult {
  tricksWon: Map<PlayerId, number>;    // final trick counts for all 3 players
}

// A playout policy picks a card for the current player.
// It receives the full state but must only use what that player could see
// (own hand, bids, tricks won, cards played) — not the other hands.
type PlayoutPolicy = (state: SolverState, currentPlayer: PlayerId) => Card;

interface PimcConfig {
  samples: number;
  solverStrategy: "heuristic" | "maxn" | "paranoid";
  objective: "matchBid" | "expectedScore";
  seed: number | null;
  timeLimitMs: number;
  nodeLimit: number;
}

interface PimcScoredMove {
  card: Card;
  pMatchBid: number;         // weighted fraction of samples where bid was hit
  expectedScore: number;     // weighted average round score
  trickDist: number[];       // weighted P(bot finishes with k tricks), k = 0..9
  samplesUsed: number;       // number of worlds evaluated
  effectiveSamples: number;  // (Σw)² / Σw² — how many worlds the weights are worth
}
```

### `sampler.ts`

```ts
sampleWorlds(observation, n, rng) → SampledWorld[]
```

Generates N complete opponent-hand assignments.

**Pool of uncertain cards**: the full deck minus
- the bot's hand,
- **the bot's own 3 bid-cards**,
- all cards already played,
- exposed opponent bid-cards (from Declare/Reveal).

**Hard constraints** (every world must satisfy these):
- hand sizes match `cardsRemaining[X]`,
- known voids respected,
- pinned cards (from Reveal) placed correctly,
- each opponent gets exactly 3 bid-cards in total (3 minus any already exposed are sampled).

**Sampling method**: sample uniformly from valid deals, then weight by likelihood (the Kermit approach).
1. For each opponent with a revealed hand, pin those cards.
2. Shuffle the remaining uncertain cards.
3. Walk through the shuffled cards. Assign each to one of: opponent 0's hand, opponent 1's hand, opponent 0's bid pile, opponent 1's bid pile — respecting the slot counts above.
4. Reject any assignment that violates a known void (opponent X can't hold suit S). On rejection, reshuffle and retry.
5. Derive each opponent's bid from their bid-cards via `calculateBidValue`.
6. Compute `weight`.

**Weight definition** (replaces the earlier `suitDiscardBias(suit, bid)` product, which was circular because the bid is computed from the same sampled bid-cards):

```
weight = Π over opponents X of:
           bidPrior[bid_X]                       // how common this bid value is
         × Π over X's sampled bid-cards c of rankDiscardBias[rank(c)]
         × (bustWeight if X's bid is already impossible, else 1)
```

- "Already impossible" means `bid_X < tricksWon_X` or `bid_X > tricksWon_X + tricksRemaining`.
- For an opponent whose bid-cards are all exposed, the bid is known and the bid-prior and rank terms are constant across worlds, so they can be skipped.
- Only sampled (non-exposed) bid-cards contribute rank terms.

The existing `buildScoringContext` / IPF model is **not** used for sampling — it stays in the Poisson path. The sampler uses only the hard constraints and the weight above.

**Reuses from codebase**:
- `DECK` from game-engine for the full card pool
- `cardKey` for identity checks
- `rankDiscardBias` from `constants.ts` for weight computation
- `calculateBidValue` from game-engine to derive opponent bids from their sampled bid-cards

### `playout.ts`

```ts
playoutGame(state: SolverState, policy: PlayoutPolicy) → SolverResult
```

Loop until all tricks are played:
1. Determine the current player from `leader`, `playerOrder` and current trick length.
2. Compute legal moves via `getLegalPlays(hand, currentTrick)`.
3. Call `policy(state, currentPlayer)` to pick a card.
4. Add the card to the current trick, remove from that player's hand.
5. If the trick is complete (3 cards), call `getTrickWinner` to resolve it, update `tricksWon`, set `leader` to the winner, decrement `tricksRemaining`.
6. Repeat until `tricksRemaining === 0`.

Returns final `tricksWon` for all three players.

**Playout policies** (each is a function matching `PlayoutPolicy`):

```ts
heuristicPolicy(state, player) → Card
```
Simple rule-based play. Compute `need = bid - tricksWon` for the current player.

- **`need > 0` (try to win):**
  - Leading: play the highest legal card.
  - Following suit, and holding a card that beats the current winning card: play the highest in suit.
  - Following suit, and unable to beat the current winning card: play the lowest in suit.
  - Void, holding a trump that wins the trick as it stands: play the lowest such trump.
  - Void otherwise: dump the lowest card.
- **`need === 0` (try to lose):** play the lowest legal card. If following suit, lowest in suit. If void, dump the lowest non-trump card.
- **`need < 0` (busted):** play the lowest legal card (minimize further wins).

```ts
// Future — stub/null for now:
maxnSearch(state)     → null
paranoidSearch(state) → null
```

Note: `maxn` and `paranoid` aren't playout policies — they're full search algorithms. When implemented, they replace the `playoutGame` loop with a recursive game-tree search. The `solverStrategy` toggle dispatches to either `playoutGame(state, heuristicPolicy)` or `maxnSearch(state)` / `paranoidSearch(state)`.

The policy is passed in separately from the playout loop so it can be swapped. The existing Poisson `scoreMove` is a candidate future policy (see §8).

**Reuses from game-engine**:
- `getLegalPlays(hand, currentTrick)`
- `getTrickWinner(trick, trump)`

### `pimc-scorer.ts`

```ts
scoreMovesPimc(legalMoves, observation, config, constants)
  → { card: Card; plan: Plan; scoredMoves: ScoredMove[] }
```

**Algorithm**:

1. Extract `PimcConfig` from `BotConfigV2`.
2. Create the RNG:
   - `pimcSeed === null`: random.
   - Otherwise: seed = hash of `pimcSeed` plus the decision state (the bot's hand and the cards played so far). This keeps runs reproducible while giving every decision a different shuffle sequence.
3. **Sample N worlds once** — call `sampleWorlds(observation, N, rng)`. All legal moves are evaluated against these same worlds.
4. For each world:
   a. For each legal move:
      - Construct `SolverState`: bot's hand (minus this card), both opponents' hands from the world, current trick with the candidate card added, bids (bot's known bid + opponents' bids from the world), current trick counts, trump, leader.
      - If the current trick is now complete (bot played third), resolve it immediately.
      - Call `playoutGame(state, heuristicPolicy)` or the appropriate solver based on config.
      - Record the result: the bot's final trick count, whether it hit its bid exactly, and the bot's round score.
   b. Store results per move.
5. For each legal move, compute:
   - `pMatchBid` = Σ(world.weight × hitBid) / Σ weights
   - `expectedScore` = Σ(world.weight × roundScore) / Σ weights
   - `trickDist[k]` = Σ(world.weight × [bot finished with k tricks]) / Σ weights
   - `effectiveSamples` = (Σ weights)² / Σ(weights²)
6. Pick the move with the highest score based on `pimcObjective`.
7. **Tie-breaking**: if two moves have the same PIMC score, fall back to the existing Poisson `scoreMove` value as tiebreaker.
8. Build `Plan` and `ScoredMove[]` matching the existing return types so eval logging works unchanged.

**Round score computation** (for `expectedScore` objective):
- Use the same formula as the game: trick points + contract bonus (if bid matched) + premium bonus (if applicable).
- Import from `packages/game-engine/src/scoring.ts` rather than replicating, so opponents' outcomes are handled exactly as the game does.

**Hopeless contracts**: when every move scores 0 on `matchBid` across all worlds, automatically fall back to `expectedScore` ranking regardless of the config objective. This replaces the unimplemented `deadBidThreshold` fallback in the current bot.

---

## 3. Integration Point — `packages/bot/src/v2/card-selector.ts`

```ts
export function playCardV2(observation, config, legalMoves, resolvedConstants) {
  // Existing early-exit for need=0 highest-loser heuristic
  if (need === 0 && config.useHighestLoserPostBid) {
    return playHighestLoser(...);
  }

  // NEW: PIMC path
  if (config.playMethod === "pimc") {
    return scoreMovesPimc(legalMoves, observation, config, resolvedConstants);
  }

  // Existing Poisson path (unchanged)
  const results = legalMoves.map(card => scoreMove(card, observation, config, resolvedConstants));
  // ...
}
```

Note: with `useHighestLoserPostBid` on, `need === 0` decisions never reach PIMC, so both configs play them identically. Whether to keep that is an open decision (§8).

---

## 4. What Stays Untouched

| Component | Why |
|---|---|
| `bid-selector.ts` / `scoreHand` | Bidding stays on Poisson — PIMC is too expensive for 220 candidates |
| `premium-evaluator.ts` | Still a stub, unrelated to card play scoring |
| `move-scorer.ts:scoreHand` | Used by bidding, unchanged |
| `scoring/context.ts` | Still used by the Poisson path and by bidding |
| `scoring/primitives.ts` | Still used by the Poisson path and by bidding |
| `scoring/card-evaluator.ts` | Still used by the Poisson path and by bidding |
| `scoring/trick-outcome.ts` | Still used by the Poisson path and by bidding |
| `scoring/constants.ts` | Shared — PIMC sampler uses `rankDiscardBias`; gains `bidPrior` and `bustWeight` |
| Eval framework | Works as-is for match rate and win rate; needs the logging additions in §7 for the distribution metrics |

---

## 5. File Summary

```
packages/bot/src/v2/
├── types.ts                    ← add playMethod + pimc* config fields
├── card-selector.ts            ← add if (playMethod === "pimc") branch
├── scoring/constants.ts        ← add bidPrior, bustWeight
├── pimc/
│   ├── types.ts                ← SampledWorld, SolverState, SolverResult, PlayoutPolicy, PimcConfig, PimcScoredMove
│   ├── sampler.ts              ← sampleWorlds()
│   ├── playout.ts              ← playoutGame(), heuristicPolicy()
│   └── pimc-scorer.ts          ← scoreMovesPimc() — the orchestrator
└── (other existing files unchanged)
```

---

## 6. Research Needed

The sampler is the component that needs the most design work:

- **Rejection rate**: if known voids are common (opponent showed out of 2+ suits), naive shuffle-and-reject may waste many attempts. May need a smarter assignment algorithm that respects voids during dealing rather than rejecting after.
- **Weight variance**: if the weights are extreme, a few worlds will dominate the weighted average. `effectiveSamples` is logged per decision so this is visible; increase `pimcSamples` if it is consistently low.
- **Sequential dealing with constraints**: the most robust approach deals cards one at a time, skipping invalid placements, but needs to handle dead-ends (no valid placement exists, requiring backtracking). Literature on constrained card dealing in bridge bots covers this.

The heuristic playout policy is straightforward but its quality directly caps PIMC strength. The policy in §2 is a starting point.

---

## 7. Eval Plan

Run the same eval framework with two configs, on identical deals (same seeds):
- Config A: `playMethod: "poisson"` (current bot)
- Config B: `playMethod: "pimc", pimcSamples: 50, pimcSolverStrategy: "heuristic", pimcObjective: "matchBid"`

**Metrics that compare directly**
- Overall bid match rate
- Win rates

**Metrics that need the new logging**
- **P(match) calibration** — compare `pMatchBid` against actual outcomes, as for the Poisson path.
- **Variance ratio** — compute the predicted variance from the logged `trickDist` of the chosen move and compare it to the empirical variance of tricks won. This is the PIMC equivalent of the independence check.

**Metric that does not apply to PIMC**
- **Per-card calibration** — PIMC produces no per-card win probabilities, so this section is reported for Config A only.

**Reading the results**
- `pMatchBid` estimates "P(match) if everyone plays the heuristic policy from here". When the eval opponents are Poisson bots, they do not play that way, so some miscalibration is expected and is not by itself a sign of a bug.
- With `useHighestLoserPostBid` on, `need === 0` decisions are identical in both configs and dilute any difference (§8).
- Report `effectiveSamples` alongside the results; low values mean the scores are noisier than `pimcSamples` suggests.

---

## 8. Open Decisions

| Decision | Options | Notes |
|---|---|---|
| `bidPrior` values | Uniform; hand-set; measured from self-play bid frequencies | Uniform reduces the weight to the rank bias and bust penalty only |
| `bustWeight` value | `1` (off); a value below 1 | Lower values trust opponents to still be on track for their bids |
| `need === 0` early exit under PIMC | Keep the highest-loser shortcut; let PIMC decide | Keeping it makes those decisions identical across both configs |
| Playout policy for opponents | Heuristic (current plan); Poisson `scoreMove` | `scoreMove` matches the eval opponents but costs far more per playout |