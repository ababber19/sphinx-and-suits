# GAME_NAME — Bot Engine Implementation Guide (Phase 7)

> This document captures research findings and implementation decisions for the bot engine in `packages/bot`. The next chat should use this document alongside `bot-strategy.md`, `rules.md`, and the existing game engine code to implement the bot.

## Research Summary

Research was conducted across open-source trick-taking card game bots (Skat, Bridge, Hearts, Euchre, Doppelkopf, Schafkopf, Manillen), academic papers, and game AI frameworks. Key sources:

**Academic:**
- Furtak & Buro — Kermit Skat bot (IJCAI 2009): table-based evaluation, PIMC with 160 samples, inference-biased sampling
- Solinas et al. 2019 (AAAI): neural-network-improved sampling for Skat
- Long et al. 2010 (IJCAI): expert-level Skat with PIMC variant
- Edelkamp — Skat card selection (arXiv 2104.02997): 122-rule system
- Spades bidding (arXiv 1912.11323): Monte Carlo bid evaluation
- Cazenave et al. 2023: PIMC overview and extensions

**Open-Source Repos:**
- boardgame.io — `MCTSBot` with injectable seed, async `play()` interface
- hamvocke/doppelkopf (TypeScript) — `Behavior` strategy pattern, `Memory` object, `cardToPlay()`/`announcementToMake()` split
- fair-hearts (JS) — 35+ void-constrained determinizations, 3 difficulty tiers
- euchre_sim (Python) — enumerate/sample worlds, average double-dummy scores
- Taschee/schafkopf (Python) — heuristic play with random fallback
- cards-ts — monorepo, per-game handler pattern
- Veerdex/Swick — TypeScript card game framework
- manillen (Rust) — sample + alpha-beta solve per world
- Carleton Hearts AI — 20-rule agent that outperformed MCTS

**Hand Evaluation References:**
- Bridge HCP system: A=4, K=3, Q=2, J=1 (Bergen refined: A=4.5, K=3, Q=1.5, J=0.75, T=0.25)
- Bridge Losing Trick Count: per-suit loser counting
- Bridge distribution points: 5-card suit=+1, 6-card=+2; void=+3, singleton=+2, doubleton=+1

---

## Architecture

### Entry Point

```typescript
async function chooseAction(
  view: PlayerView,
  config: BotConfig,
  rng?: () => number
): Promise<BotDecision>
```

The bot receives a `PlayerView` (not `GameState`) — it should only see what a human player sees. It returns a `BotDecision` containing the chosen action plus optional debug metadata. The function is async to support PIMC's time budget on Hard difficulty.

The main entry dispatches based on the current game phase:
- `"bidding"` → `selectBidCards()`
- `"premiumBid"` → `makePremiumCall()`
- `"playing"` → `playCard()`

### Difficulty as Configuration

One engine, three configs. All three levels use the same code paths — the config determines which subsystems activate and with what parameters.

```typescript
interface BotConfig {
  difficulty: "easy" | "medium" | "hard";

  // Bidding
  discardSampleSize: number;      // easy: ~50, medium/hard: 220 (all)
  useFullEvaluator: boolean;      // easy: false (simplified), medium/hard: true
  pimcBidRefinement: boolean;     // easy/medium: false, hard: true
  pimcBidTopCandidates: number;   // hard: ~20
  pimcBidSamplesPerCandidate: number; // hard: ~50

  // Card play
  usePimc: boolean;               // easy/medium: false, hard: true
  pimcSamples: number;            // hard: 100-200
  pimcEarlyStopThreshold: number; // hard: 0.80 (stop if move wins >80% after 50+ samples)
  pimcEarlyStopMinSamples: number; // hard: 50
  useVoidTracking: boolean;       // easy: false, medium/hard: true
  useOpponentBidAwareness: boolean; // easy: false, medium/hard: true
  useCardCounting: boolean;       // easy: false, medium/hard: true
  randomDowngradeRate: number;    // easy: 0.15, medium/hard: 0.0

  // Premium bids
  premiumBidsEnabled: boolean;    // easy: false, medium/hard: true
  declareThreshold: number;       // medium: heuristic-based, hard: 0.75 (PIMC success rate)
  revealThreshold: number;        // medium: not used, hard: 0.90
}
```

Predefined configs:

```typescript
const EASY_CONFIG: BotConfig = {
  difficulty: "easy",
  discardSampleSize: 50,
  useFullEvaluator: false,
  pimcBidRefinement: false,
  pimcBidTopCandidates: 0,
  pimcBidSamplesPerCandidate: 0,
  usePimc: false,
  pimcSamples: 0,
  pimcEarlyStopThreshold: 0,
  pimcEarlyStopMinSamples: 0,
  useVoidTracking: false,
  useOpponentBidAwareness: false,
  useCardCounting: false,
  randomDowngradeRate: 0.15,
  premiumBidsEnabled: false,
  declareThreshold: Infinity,
  revealThreshold: Infinity,
};

const MEDIUM_CONFIG: BotConfig = {
  difficulty: "medium",
  discardSampleSize: 220,
  useFullEvaluator: true,
  pimcBidRefinement: false,
  pimcBidTopCandidates: 0,
  pimcBidSamplesPerCandidate: 0,
  usePimc: false,
  pimcSamples: 0,
  pimcEarlyStopThreshold: 0,
  pimcEarlyStopMinSamples: 0,
  useVoidTracking: true,
  useOpponentBidAwareness: true,
  useCardCounting: true,
  randomDowngradeRate: 0.0,
  premiumBidsEnabled: true,
  declareThreshold: 0.3,  // estimated tricks within ±0.3 of bid
  revealThreshold: Infinity,  // medium never Reveals
};

const HARD_CONFIG: BotConfig = {
  difficulty: "hard",
  discardSampleSize: 220,
  useFullEvaluator: true,
  pimcBidRefinement: true,
  pimcBidTopCandidates: 20,
  pimcBidSamplesPerCandidate: 50,
  usePimc: true,
  pimcSamples: 150,
  pimcEarlyStopThreshold: 0.80,
  pimcEarlyStopMinSamples: 50,
  useVoidTracking: true,
  useOpponentBidAwareness: true,
  useCardCounting: true,
  randomDowngradeRate: 0.0,
  premiumBidsEnabled: true,
  declareThreshold: 0.75,  // PIMC success rate ≥75%
  revealThreshold: 0.90,   // PIMC success rate ≥90%
};
```

### State Derivation (Not Accumulation)

Research finding: projects split between accumulating a memory object across tricks vs. deriving all needed info from state each decision. Since `PlayerView` already contains `tricks` (all played tricks) and the bot's hand, all tracking info can be derived. This avoids stale-state bugs and reset logic.

Build a `BotObservation` from `PlayerView` at each decision point:

```typescript
interface BotObservation {
  myPlayerId: PlayerId;
  myHand: Card[];
  trump: Trump;
  myBid: BidValue | null;
  myTricksWon: number;
  tricksRemaining: number;

  // Derived from trick history
  knownVoids: Map<PlayerId, Set<Suit>>;   // opponent failed to follow suit
  cardsPlayed: Card[];                     // all cards seen
  cardsRemaining: Map<PlayerId, number>;   // per opponent
  highCardsOut: Map<Suit, Card[]>;         // high cards not yet played and not in hand

  // From premium bid info and game state
  opponentBids: Map<PlayerId, { bid: BidValue; tricksWon: number } | null>;
  opponentRevealedHands: Map<PlayerId, Card[] | null>;
  premiumBid: PremiumBidState;             // current premium bid state
  cumulativeScores: Record<PlayerId, number>; // running game scores
}
```

This is computed fresh from `PlayerView` each time `chooseAction()` is called — a pure derivation, not state mutation.

---

## File Layout

```
packages/bot/src/
├── index.ts              # barrel exports + createBot() factory
├── types.ts              # BotConfig, BotDecision, BotObservation, preset configs
├── bot.ts                # chooseAction(): phase dispatch + random downgrade
├── observation.ts        # buildObservation(view): derives BotObservation from PlayerView
├── hand-evaluator.ts     # estimateTricks(): numeric trick estimate for a 9-card hand
├── bid-selector.ts       # selectBidCards(): evaluate discards, pick best
├── card-player.ts        # playCard(): rule-based card play (lead/follow/discard rules)
├── premium-evaluator.ts  # makePremiumCall(): declare/reveal decision
├── pimc.ts               # runPimc(): sampling, simulation, move selection
├── world-sampler.ts      # sampleWorld(): generate valid card distributions
```

Tests go in a sibling `tests/` directory (matching the game engine convention):

```
packages/bot/tests/
├── hand-evaluator.test.ts
├── bid-selector.test.ts
├── card-player.test.ts
├── premium-evaluator.test.ts
├── pimc.test.ts
├── world-sampler.test.ts
├── observation.test.ts
└── bot.test.ts           # integration: known states → expected decisions
```

---

## Hand Evaluation

### The Problem

Given a 9-card playing hand, a trump suit (or no trump on the first deal), estimate how many tricks (0–9) it will win. This feeds both bid selection and premium bid confidence.

### Approach: Adapted Bridge Heuristics

The research showed two schools: (1) per-card point weights + distribution adjustments (Bridge), and (2) per-suit configuration tables learned from data (Kermit/Skat). We use approach (1) because we have no training data, our card set is simpler (36 cards, 9 ranks), and the weights are interpretable and tunable.

#### High Card Values (Non-Trump)

Adapted from Bridge HCP / Losing Trick Count for a 9-rank deck (6–A) in a 3-player game where 9 cards per suit exist:

| Rank | Base Trick Value | Reasoning |
|------|-----------------|-----------|
| A | 0.9 | Near-certain winner — only lost if trumped |
| K | 0.6 | Wins if Ace is out, in hand, or opponent discarded it |
| Q | 0.3 | Conditional — needs A and K out of the way |
| J | 0.1 | Rarely wins except in long suits |
| 10 and below | 0.0 | Only win via suit length or trumping |

#### Trump Card Bonus

Trump cards get a multiplier on top of their base value, plus low trumps gain value because they can win when opponents are void in the led suit:

| Rank | Trump Trick Value | Reasoning |
|------|------------------|-----------|
| A | 0.95 | Near-certain winner |
| K | 0.80 | Very likely winner |
| Q | 0.55 | Good chance |
| J | 0.35 | Decent with other trumps |
| 10 | 0.20 | Low trump ruff potential |
| 9 | 0.15 | Ruff potential |
| 8 | 0.10 | Marginal ruff |
| 7 | 0.05 | Marginal ruff |
| 6 | 0.03 | Barely useful |

#### Suit Distribution Adjustments

Applied to the 9-card playing hand (after discard):

| Feature | Adjustment | Reasoning |
|---------|-----------|-----------|
| Long suit (4 cards in a non-trump suit) | +0.3 | Can exhaust opponents' cards in that suit |
| Long suit (5+ cards in a non-trump suit) | +0.6 | Strong promotion potential |
| Void in a non-trump suit | +0.5 | Can trump when that suit is led (requires holding trumps) |
| Singleton in a non-trump suit | +0.2 | Can void quickly, then trump |
| Long trump (4+ trumps) | +0.3 per card beyond 3 | Control of trump suit |

#### No-Trump Adjustment (First Deal)

When trump is unknown (first deal — no previous deal to determine trump), all suits are valued equally using only the non-trump high card values. No trump bonuses or void/singleton trumping bonuses apply. The evaluator should weight Aces and Kings more heavily relative to distribution, since without trump, raw high cards are the primary trick-winners.

#### Easy vs Full Evaluator

- **Easy** (simplified): only counts high cards (A, K, Q) and trump cards. No distribution adjustments. Intentionally slightly inaccurate.
- **Medium/Hard** (full): all factors above — high cards, trump values, suit distribution, no-trump mode.

#### Output

`estimateTricks(hand: Card[], trump: Trump, simplified: boolean): number`

Returns a decimal (e.g., 4.7 expected tricks). This is used by bid selection to match hand strength to bid value, and by premium evaluation to assess confidence.

### Tuning Note

These weights are starting values. They should be tuned by playing bots against each other and adjusting. The bot-strategy doc notes self-play tuning as a future upgrade path. For now, manual tuning based on play-testing is the plan.

---

## Bid Selection

### The Pipeline

For each candidate discard (up to 220):

1. **Generate the discard** — 3 cards from the 12-card hand.
2. **Compute the bid value** — from the 3 discarded cards' suits (using `calculateBidValue()` from the game engine).
3. **Evaluate the remaining 9-card hand** — `estimateTricks()` on the 9-card playing hand.
4. **Score the candidate** — `score = -abs(estimatedTricks - bidValue)`. Closer match = better score.
5. **Tiebreak** — when two candidates have the same score (same gap), prefer the one with higher estimated tricks (a stronger hand is more flexible).

### Easy-Level Random Sampling

Easy evaluates ~50 randomly sampled discards instead of all 220. Use the injectable RNG to sample. The intent is not just speed — it's to make Easy occasionally miss the optimal bid, producing natural-feeling suboptimal play.

### Hard-Level PIMC Refinement

After the heuristic evaluator ranks all 220 candidates, the top ~20 are refined:

1. Take the candidate's 9-card playing hand.
2. Distribute the remaining 24 cards between two opponents (12 each — this includes 3 bid-cards per opponent that will be unknown).
3. Simulate 9 tricks using the Medium-level rule-based card player for all three players.
4. Average the trick count across ~50 sampled worlds.
5. Re-score using the PIMC average instead of the heuristic estimate.
6. Select the candidate with the best refined score.

### Implementation

`selectBidCards(view: PlayerView, observation: BotObservation, config: BotConfig, rng: () => number): { bidCards: [Card, Card, Card]; expectedTricks: number }`

Internally:
1. Generate all C(12,3) = 220 combinations (or sample ~50 for Easy).
2. For each, compute bid and hand strength.
3. Sort by score descending.
4. If `config.pimcBidRefinement`, refine top N with PIMC.
5. Return the best.

The combination generation should be a simple nested loop — 220 is trivially small.

---

## Rule-Based Card Play

### Research Consensus

Every surveyed project uses ordered if/else chains (priority cascades) where the first matching rule fires. This is simpler and more debuggable than weighted scoring of all candidate moves. The Carleton Hearts study found that a 20-rule agent outperformed MCTS, confirming that well-chosen heuristics are powerful for trick-taking.

### Rule Structure

The card player receives: the bot's hand, the current trick (cards played so far), the bot observation, and the bot config. It returns a card to play.

Three situations, each with an ordered rule list:

#### Leading a Trick

1. **Lead a guaranteed winner.** If the bot holds a card that is the highest remaining in its suit (accounting for cards already played), lead it. Among multiple guaranteed winners, prefer non-trump (save trump for later).
2. **Lead from longest non-trump suit.** Pick the highest card from the bot's longest non-trump suit. This aims to exhaust opponents' cards in that suit and promote lower cards.
3. **Lead trump to draw.** If the bot holds 3+ trumps and is behind on bid, lead a mid-high trump to strip opponents' trumps.
4. **Lead low from shortest non-trump suit.** Default fallback — minimize risk by leading the lowest card from the shortest suit.

#### Following Suit (Can Follow)

1. **Win cheaply (needs tricks).** If `myTricksWon < myBid`, play the lowest card in the led suit that beats all cards currently in the trick.
2. **Duck (at or above bid).** If `myTricksWon >= myBid`, play the lowest card in the led suit.
3. **Block opponent (medium/hard only).** If an opponent is exactly one trick away from their bid (known via premium bid or tracking), play a higher card to try to win and deny them the trick. Only when `config.useOpponentBidAwareness` is true.

#### Can't Follow Suit

1. **Trump to win (needs tricks).** If `myTricksWon < myBid` and no trump has been played in this trick (or the bot holds a higher trump), play the lowest trump that wins.
2. **Discard lowest from weakest suit.** If the bot doesn't need the trick, play the lowest card from the suit with the fewest cards (thinning).
3. **Avoid overtrumping.** If someone already trumped and the bot doesn't need the trick, discard rather than waste a trump.

#### Trick-Counting Adaptation

The bot adjusts its play style based on `myTricksWon` vs `myBid`:
- **Behind bid** (`myTricksWon < myBid - 1`): aggressive — always try to win tricks.
- **On target** (`abs(myTricksWon - myBid) <= 1`): cautious — win only cheap tricks.
- **Ahead of bid** (`myTricksWon > myBid`): defensive — actively try to lose tricks.

#### Random Downgrade (Easy Only)

When `config.randomDowngradeRate > 0`, after the rule engine selects a card, there's a 15% chance the bot replaces it with a random legal play. This creates natural-feeling suboptimal decisions without special "dumb" logic.

### Implementation

`playCardRuleBased(hand: Card[], currentTrick: Trick | null, observation: BotObservation, config: BotConfig, rng: () => number, legalMoves?: Card[]): Card`

This function is also called by PIMC for its simulations (using Medium config), so it must be fast and stateless. No allocations in hot paths where possible.

---

## Premium Bid Evaluation

### Decision Flow

1. If `!config.premiumBidsEnabled`, return `"pass"`.
2. Compute bid confidence (how likely the bot makes its bid).
3. Consider game state (trailing → more aggressive, leading → more conservative).
4. Decide: Declare, Reveal, or Pass.

### Confidence Computation

**Medium:** Heuristic. `confidence = estimated tricks are within ±config.declareThreshold of bid`. This is a boolean check, not a probability. If the hand evaluator says 4.7 tricks and the bid is 5, the gap is 0.3 — that's within the threshold.

**Hard:** PIMC. Run ~100 simulations. For Declare confidence, simulate normally. For Reveal confidence, simulate with the bot's hand visible to opponents (they play optimally against the known hand). The confidence is the fraction of simulations where the bot makes its bid.

### Game-State Risk Adjustment

- If the bot is trailing by 30+ points, lower the Declare threshold by 0.1 (Medium) or 5 percentage points (Hard).
- If the bot is leading by 30+ points, raise the threshold by 0.1 / 5pp.
- If an opponent already Declared, only Reveal if confidence exceeds the Reveal threshold (the overcall must be very strong).

### Implementation

`makePremiumCall(observation: BotObservation, config: BotConfig, rng: () => number, expectedTricks: number, pimcConfidence?: number): PremiumBidCall`

Takes only `BotObservation` (no `PlayerView`). `expectedTricks` is the value computed during bid selection — avoids redundant recomputation. `pimcConfidence` is supplied by Hard's PIMC pass. Returns `"pass"`, `"declare"`, or `"reveal"`.

---

## PIMC (Perfect Information Monte Carlo)

### Algorithm

At each decision point during trick play:

1. Get legal moves from `getLegalPlays()`.
2. If only one legal move, play it immediately.
3. For each sampled world (up to `config.pimcSamples`):
   a. Generate a valid card distribution using `sampleWorld()`.
   b. For each legal move:
      - Apply the move to the current state.
      - Simulate remaining tricks using `playCardRuleBased()` (Medium config) for all players.
      - Record the bot's final trick count.
   c. Score each move: `moveScore += -abs(finalTricks - bid)`.
4. After sampling, divide each move's score by sample count to get the average.
5. **Early termination:** After `config.pimcEarlyStopMinSamples` (50), if one move's average score exceeds the second-best by a margin equivalent to it winning in >80% of remaining worlds, stop.
6. Return the move with the best average score.

### World Sampling

`sampleWorld()` generates one valid distribution of unseen cards:

1. Collect all unseen cards (36 − cards in bot's hand − cards already played).
2. Shuffle unseen cards using the RNG.
3. Deal them to opponents, respecting:
   - Known voids (opponent has 0 cards in a suit they failed to follow).
   - Correct card counts per opponent (remaining = 9 − tricks already played by them).
   - Revealed hands (if an opponent Revealed, their hand is known exactly).
4. **Rejection sampling:** If the dealt hand violates a void constraint, reshuffle and retry. With a 36-card deck and typically 1–3 known voids, rejection rates are low (usually <20% rejection, converges quickly).

### Simulation

Each simulation plays out the remaining tricks from the current game state:

1. Clone the current trick state (the partial trick in progress).
2. For each remaining card play in the current trick and all subsequent tricks:
   - Use `playCardRuleBased()` with Medium config to select each player's move.
   - Apply the move and update the state.
3. Return the final trick counts.

**Critical performance note:** The simulation must reuse the same `playCardRuleBased()` function that Medium bots use. It needs to be fast — a single PIMC decision with 150 samples × ~5 remaining tricks × 3 players = ~2,250 calls to the card-play function. This is well within JS performance for a function that does a few if/else checks and array lookups.

### PIMC for Premium Bids (Hard)

To evaluate Declare confidence: run ~100 PIMC simulations of the full 9 tricks. The bot makes its bid in X% of simulations. If X ≥ 75%, Declare.

To evaluate Reveal confidence: same, but opponents are given the bot's hand and use it to play optimally against the bot (their simulation policy accounts for knowing which cards the bot holds). If X ≥ 90%, Reveal.

### Web Workers (Future — Not Phase 7)

For Phase 7, PIMC runs synchronously on the main thread. The bot package is a library — the caller (the web client in Phase 8) will decide whether to offload to a Web Worker. The bot's async interface (`Promise<BotDecision>`) already supports this — the client can run the synchronous computation in a Worker and resolve the promise when it completes.

---

## Testing Strategy

### Unit Tests Per Module

| Module | Test Approach |
|--------|--------------|
| `hand-evaluator` | Known hands with known trump → assert estimated tricks within a range. E.g., a hand with A,K,Q of trump + A,K of a side suit should estimate ~5 tricks. |
| `bid-selector` | Known 12-card hands → assert the selected discard produces a reasonable bid/hand combination. Test that Easy samples fewer discards. |
| `card-player` | Known trick states → assert the rule engine picks the expected card. Test each rule in isolation (leading winner, following cheap, trumping in, discarding low). |
| `premium-evaluator` | Known states → assert Declare/Reveal/Pass decisions. Test score-trailing risk adjustment. |
| `pimc` | Seeded RNG → assert deterministic sampling and move selection. Test with a known world where one move clearly dominates. |
| `world-sampler` | Assert generated worlds respect void constraints and card counts. |
| `observation` | Known `PlayerView` → assert correct void detection, card counting, trick counting. |
| `bot` (integration) | Full game state snapshots → assert the bot returns a valid action for each phase. Test all three difficulty configs. |

### Test Fixtures

Reuse the game engine's `c("Ah")` card shorthand and `createTestState()` factory. Add bot-specific helpers:

- `createTestView()` — builds a `PlayerView` from minimal parameters
- `createTestObservation()` — builds a `BotObservation` from known data
- `seededBotConfig(difficulty, seed)` — creates a config with an injectable seeded RNG

### Determinism

All bot decisions must be deterministic when given a seeded RNG. The injectable `rng?: () => number` parameter flows through every random decision: Easy's discard sampling, Easy's random downgrade, PIMC's world sampling, and PIMC's tiebreaking.

---

## Implementation Order

Build bottom-up, testing each module before the next depends on it:

### Step 1: Types & Observation
- `types.ts` — BotConfig, BotDecision, BotObservation, preset configs
- `observation.ts` — `buildObservation()` deriving all tracking info from PlayerView
- Tests for observation

### Step 2: Hand Evaluator
- `hand-evaluator.ts` — `estimateTricks()` with both simplified and full modes
- Tests with known hands and expected trick ranges

### Step 3: Bid Selector
- `bid-selector.ts` — discard enumeration, evaluation, selection
- Tests with known 12-card hands

### Step 4: Rule-Based Card Player
- `card-player.ts` — all leading, following, and discarding rules
- Tests for each rule and each game situation

### Step 5: Premium Evaluator
- `premium-evaluator.ts` — Declare/Reveal/Pass logic (heuristic only first)
- Tests for threshold decisions

### Step 6: World Sampler
- `world-sampler.ts` — `sampleWorld()` with void-constraint rejection sampling
- Tests for constraint satisfaction

### Step 7: PIMC
- `pimc.ts` — sampling loop, simulation, scoring, early termination
- Tests with seeded RNG and known-dominant moves
- Wire PIMC into card player (Hard) and premium evaluator (Hard)
- Wire PIMC bid refinement into bid selector (Hard)

### Step 8: Bot Entry Point & Integration
- `bot.ts` — `chooseAction()` phase dispatch, random downgrade
- `index.ts` — barrel exports, `createBot()` factory
- Integration tests: full game-state snapshots → valid actions for all three difficulties

### Step 9: Validation
- Run `pnpm build`, `pnpm lint`, `pnpm typecheck` across the monorepo
- Play a few simulated games (bot vs bot) to sanity-check behavior

---

## Open Questions for Tuning (Post-Implementation)

These don't need answers before coding — they're tuned by play-testing:

1. **Hand evaluator weights.** The numeric values above are educated starting points adapted from Bridge. They'll need adjustment for Ninety-Nine's specific dynamics (36-card deck, 3 players, 9 tricks).
2. **PIMC sample count.** Starting at 150. May need to increase if Hard feels inconsistent, or decrease if it's too slow in the browser.
3. **Easy random downgrade rate.** 15% from bot-strategy.md. May need adjustment if Easy feels too random or too competent.
4. **Premium bid thresholds.** 75%/90% from bot-strategy.md for Hard. Medium's ±0.3 heuristic threshold is a guess — may need widening.
5. **PIMC early-stop margin.** 80% dominance after 50 samples. May need tuning.
