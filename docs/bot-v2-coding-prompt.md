# Phase 1 Implementation Prompt: Scoring Function Internals

You are implementing the scoring functions for a trick-taking card game bot (Ninety-Nine). The design and algorithms are fully specified — your job is to translate them into working TypeScript code with tests, following the plan exactly.

## Documents to Read (in order)

Read these documents **before writing any code**:

1. **`docs/scoring-implementation-plan.md`** — The primary guide. Follow it step by step, in order. It tells you what to build, where to put it, what to test, and what to skip.
2. **`docs/scoring-function-internals.md`** — The algorithm source of truth. Contains the step-by-step math for every function. **Where the implementation plan diverges from this doc (sections B.1, B.2, and 9), the plan takes precedence.**
3. **`docs/rules.md`** — The game rules. Read this to understand what the bot is playing.

## Existing Code to Read

Read these files to understand the existing codebase you're modifying:

**Files you will modify:**
- `packages/bot/src/v2/move-scorer.ts` — The two stubs you're filling (`scoreHand`, `scoreMove`)
- `packages/bot/src/v2/types.ts` — `PlanCard` needs `pTry`/`pForced`; `BotConfigV2` needs two new flags
- `packages/bot/src/types.ts` — `BotObservation` needs 5 new fields
- `packages/bot/src/observation.ts` — `buildObservation` needs to populate the new fields
- `packages/bot/src/v2/bid-selector.ts` — Needs to pass `myBidCards` in hypothetical observation

**Files you need to understand but NOT modify:**
- `packages/bot/src/v2/bot.ts` — The dispatcher; understand how it calls your functions
- `packages/bot/src/v2/card-selector.ts` — Calls `scoreMove` for each legal move
- `packages/bot/src/v2/premium-evaluator.ts` — Currently stubbed, stays stubbed for now
- `packages/types/src/card.ts` — Card, Suit, Rank, SUIT_BID_VALUES, deck constants
- `packages/types/src/view.ts` — PlayerView type (source for populating BotObservation fields)
- `packages/types/src/play.ts` — Trick types
- `packages/types/src/index.ts` — All exports from the types package

**Test patterns to follow:**
- `packages/bot/tests/*.test.ts` — Read any one to see the vitest patterns, card helper function `c()`, and assertion style used in this project

## What You're Building

The scoring system has these new files (all under `packages/bot/src/v2/scoring/`):

```
scoring/
├── types.ts          — ScoringContext, Profile, Assignment
├── constants.ts      — All tunable constants + DEAD_BID_THRESHOLD
├── context.ts        — buildScoringContext (card-location probability model)
├── primitives.ts     — poissonBinomialDP, pWin, stay, voidThen, hasTrump, want, etc.
├── card-evaluator.ts — computePTry, computePForced, assignWinnersLosers
└── trick-outcome.ts  — estimateTrickOutcome, beatBy
```

Plus modifications to the existing files listed above.

## Implementation Order

Follow the plan's steps **sequentially**. Each step lists its tests — write them before moving to the next step. The steps are:

1. **Step 1** — Types and observation changes (foundation)
2. **Step 2** — Card-location model (`buildScoringContext`)
3. **Step 3** — Shared primitives (`poissonBinomialDP`, `pWin`, `stay`, `voidThen`, etc.)
4. **Step 4** — Per-card evaluation (`computePTry`, `computePForced`, `assignWinnersLosers`)
5. **Step 5** — `scoreHand` + calibration logger
6. **Step 6** — `estimateTrickOutcome` + `scoreMove`

**Steps 7 and 8 are deferred.** The plan has notes on each — read them to understand what's skipped:
- Step 7 (disruption): `scoreMove` sets `pDisruptPremium = null` and `score = pMatchBid`
- Step 8 (premium evaluator): stays as the existing stub (always returns Pass)

Step 9 (integration/self-play) is a validation step, not a coding step.

## Key Rules

- **The plan is the primary guide.** When it and the internals doc disagree, follow the plan.
- **The internals doc has the full algorithms.** The plan summarizes them but says "implement from the internals doc section X, not this summary" in several places. Read the referenced section.
- **The combinatorial suit bias replaces fixed constants.** The plan's Step 2 describes this. The internals doc's `SUIT_DISCARD_BIAS` table (D:1.40, S:1.10, H:0.85, C:0.65) is removed. Implement `suitDiscardBias(suit, priorBid)` as a computed function based on how often each suit appears in 3-card bid combinations that produce each bid total. The bid is the sum of suit values (D=0, S=1, H=2, C=3). For each bid total 0–9, enumerate the ordered suit-triples, count how often each suit appears, and normalize. Weight across possible opponent bids using the prior distribution.
- **Two A/B config flags exist.** `useDualProbability` (toggles pTry/pForced vs pTry-only) and `useProfileSwitch` (toggles profile switching in scoreMove). Both are referenced in the plan's pseudocode — make sure the implementation respects them.
- **Tests use tolerances, not exact values** — these are heuristic functions, not deterministic math. The plan specifies expected ranges.
- **All constants go in `constants.ts`** and are exported. No magic numbers in function bodies.
- **Do not implement disruption or premium evaluation.** These are explicitly deferred.
- **Existing tests must keep passing.** Run the full test suite after each step.

## Testing

- Framework: vitest
- Test location: `packages/bot/tests/` for existing files, create `packages/bot/tests/v2/scoring/` for new scoring tests
- Run tests with: `npx vitest run` from the `packages/bot` directory
- Each step in the plan specifies what to test. Follow those specifications.

## What "Done" Looks Like

- Steps 1–6 implemented and passing tests
- `scoreHand` evaluates 220 discard candidates and returns scores in a sensible range
- `scoreMove` evaluates legal moves and picks reasonable cards
- The bot runs end-to-end through `chooseActionV2` without crashing
- All existing tests still pass
- Premium evaluator stays as stub (always Pass)
- Disruption returns null
