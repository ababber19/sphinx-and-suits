# Code Review Handoff Prompt

## What We're Doing

We're reviewing every file in this project — a web app for a 3-player trick-taking card game called Ninety-Nine. The user built this with AI assistance and wants to verify correctness. For each file:

1. Read and explain what it does
2. Flag anything worrying or incorrect
3. Add JSDoc comments per function (not file-level unless it adds value the functions don't cover)
4. Update `docs/code-review-notes.md` after each file

## Start Here

Read these files for context (don't review them — already done):
- `docs/code-review-notes.md` — tracks progress, reviewed files, and open notes
- `docs/rules.md` — authoritative game rules, source of truth for correctness
- `docs/bot-implementation.md` — bot architecture and algorithm details
- `docs/PROJECT_PLAN.md` — overall project plan and completed phases

## What's Done

- **`packages/types/`** — fully reviewed and complete
- **`packages/game-engine/src/card-utils.ts`** — reviewed, JSDoc added
- **`packages/game-engine/src/deck.ts`** — reviewed, JSDoc added
- **`packages/game-engine/src/bid.ts`** — reviewed, JSDoc added
- **`packages/game-engine/src/deal.ts`** — reviewed, JSDoc added, renamed startDeal → startRound

## What's Left

### Game engine (review in this order):
1. `packages/game-engine/src/premium.ts`
2. `packages/game-engine/src/trick.ts`
3. `packages/game-engine/src/scoring.ts`
4. `packages/game-engine/src/view.ts`
5. `packages/game-engine/src/game.ts`
6. `packages/game-engine/src/index.ts` (barrel — fix exports)
7. `packages/game-engine/src/test-helpers.ts`

### Bot package (review in this order):
1. `packages/bot/src/types.ts`
2. `packages/bot/src/observation.ts`
3. `packages/bot/src/hand-evaluator.ts`
4. `packages/bot/src/bid-selector.ts`
5. `packages/bot/src/card-player.ts`
6. `packages/bot/src/premium-evaluator.ts`
7. `packages/bot/src/world-sampler.ts`

## Rename Propagation (In Progress)

We renamed Deal → Round across the types package. As you review each game-engine and bot file, fix stale imports and references:
- `DealState` → `RoundState`
- `DealResult` → `RoundResult`
- `DealScoreEntry` → `RoundScoreEntry`
- `startDeal` → `startRound`
- `dealHistory` → `roundHistory`
- `dealNumber` → `roundNumber`
- `currentDeal` → `currentRound`
- `dealerIndex` stays — it refers to the dealer (the person), not a "deal"

The types barrel (`packages/types/src/index.ts`) now exports the new names directly with no aliases.

## Open Notes (from code-review-notes.md)

- **Per-player history:** Add a `getPlayerHistory(state, playerId)` helper in the game engine. Derive it, don't store it.
- **Trick history:** `finishDeal()`/`scoreDeal()` must populate the new `RoundResult.tricks` field from `RoundState.completedTricks`.
- **startDeal → startRound:** Will break callers in game.ts and the barrel export — fix when you reach those files.

## User Preferences

- JSDoc per function. File-level comments only when they add context the function-level docs don't cover.
- Don't over-explain obvious things — the user rejected a comment on RANKS as overkill.
- Explain what a function does and flag concerns BEFORE making changes. Don't just silently edit.
- Ask the user questions when things are unclear or when there's a design decision to make.
- When something is correct, say so briefly and move on. Don't pad.
- Use the terminology: trick (3 cards played), round (bid → play 9 tricks → score), game (multiple rounds).
- Update `docs/code-review-notes.md` after reviewing each file. The user checks this.
- When fixing stale imports from the rename, also fix local variable names (e.g., `const deal:` → `const round:`).
