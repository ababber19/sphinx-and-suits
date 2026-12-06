# Code Review Notes

Tracking file-by-file review progress and open action items.

## Reviewed Files

### packages/types/src/card.ts
- Clean. All constants match rules. Added file-level JSDoc.

### packages/types/src/player.ts
- Clean. BotPlayerInfo narrows isBot correctly. Added file-level JSDoc.

### packages/types/src/game.ts
- Clean. Phases, modes, variants, trump mapping all correct. Added file-level JSDoc.
- Discussed: "lobby" is appropriate as a phase; initial dealer determination doesn't need its own phase; animations don't require dedicated phases — client handles timing.

### packages/types/src/play.ts
- Clean. PremiumBidState discriminated union prevents impossible states. Added file-level JSDoc.

### packages/types/src/scoring.ts
- Renamed Deal → Round throughout (DealScoreEntry → RoundScoreEntry, DealResult → RoundResult, totalDealScore → totalRoundScore, dealNumber → roundNumber).
- Removed trickPoints — redundant with tricksWon since rules are 1 point per trick and no variant changes this.
- Fixed import grouping (SuccessCount import was separated from the rest).
- Added per-interface JSDoc.
- Added `tricks: Trick[]` to RoundResult to preserve trick-by-trick play history after a round ends.

### packages/types/src/state.ts
- Renamed Deal → Round (DealState → RoundState, currentDeal → currentRound, dealHistory → roundHistory, dealNumber → roundNumber). dealerIndex kept — refers to the dealer, not a "deal."
- Added per-interface JSDoc.
- Dual `phase` (GameState.phase and RoundState.phase) is intentional but must stay in sync — watch for bugs in game engine.

### packages/types/src/view.ts
- Renamed dealNumber → roundNumber, dealHistory → roundHistory.
- Added `name` to PlayerView for consistency with OpponentView.
- Added per-interface JSDoc.

### packages/types/src/action.ts
- Clean. Three actions map to the three interactive phases. Discriminated union enables exhaustive switch. No comments needed — fully self-documenting.

### packages/types/src/index.ts
- Barrel re-exports. Removed backwards-compat aliases (DealScoreEntry, DealResult, DealState) — now exports the new Round names directly.

### ✅ packages/types — complete

---

### packages/game-engine/src/card-utils.ts
- Clean. All five functions correct and pure.
- `compareByRank` is dead code outside this file — every consumer uses `rankIndex` directly. Kept for now.
- `compareCards` / `sortHand` unused so far — will be needed by web client (Phase 8) for hand display.
- `SUIT_ORDER` is for display sorting only, not gameplay strength. Clarified in JSDoc.
- Added per-function JSDoc.

### packages/game-engine/src/deck.ts
- Clean. Fisher-Yates shuffle with injectable RNG. Added per-function JSDoc.

### packages/game-engine/src/bid.ts
- Clean. Bid value arithmetic correct (0–9 range guaranteed by suit values). Validation covers duplicates, hand membership, correct counts. Added per-function JSDoc.

### packages/game-engine/src/deal.ts
- Renamed stale imports (DealState → RoundState, DealResult → RoundResult).
- Renamed function startDeal → startRound, local variables deal → round, dealNumber → roundNumber.
- Renamed parameter dealHistory → roundHistory in determineTrump.
- Added per-function JSDoc. Noted the dual-phase mismatch (RoundState starts at "bidding", GameState set to "dealing") in JSDoc — client advances after dealing animation.
- **Dealing style:** Decided to keep the current approach (slice 12 cards per player) rather than deal one-at-a-time. The randomness comes from the shuffle, not the deal order, so the result is statistically identical. One-at-a-time dealing is a visual/animation concern — the client will animate it in Phase 8 without engine changes.

### packages/game-engine/src/premium.ts
- Renamed deal → round across parameters, variables, and the result field.
- Replaced `PremiumCallResult` with shared `RoundActionResult` (added to types/state.ts, exported from barrel).
- Added `getValidPremiumCalls(round)` — returns the legal calls given the current premium bid state (all three if no bid, pass/reveal if someone declared, none if someone revealed). Used by `processPremiumCall` for validation; also available for the view layer to populate the UI.
- `processPremiumCall` now rejects calls not in the valid set (e.g., declare when someone already holds the bid).
- On reveal, remaining players are auto-passed — no point continuing since nothing overcalls a reveal. This naturally triggers the phase transition to "playing".
- Added per-function JSDoc.

### packages/game-engine/src/trick.ts
- Renames already applied by user (DealState → RoundState, TRICKS_PER_DEAL → TRICKS_PER_ROUND, deal → round).
- `playCard` return type changed from inline union to shared `RoundActionResult`.
- All three functions correct — `getLegalPlays` enforces suit-following, `getTrickWinner` resolves trump priority and rank correctly, `playCard` handles trick lifecycle and phase transition to scoring after 9 tricks.
- Added per-function JSDoc.

### packages/game-engine/src/scoring.ts
- Renamed imports, function (`scoreDeal` → `scoreRound`), and parameter (`deal` → `round`).
- Removed duplicate `tricksWon` property and leftover `trickPoints` variable.
- Added missing `tricks: round.completedTricks` to the return (resolves open note).
- Changed `bidCards` to always store the full record, not just for succeeded players — the score entry is the authoritative game record, the view layer handles bid visibility.
- Scoring logic correct: trick points (1 per trick), contract bonus (by success count, only for succeeded), premium bonus (holder gets it on success, opponents get it on failure).
- Added per-function JSDoc.

### packages/game-engine/src/view.ts
- Opponent visibility logic correct: bid/bidCards hidden by default, revealed on success or premium bid (Declare shows bid cards, Reveal also shows hand). premiumCall always visible (public action).
- Added `validPremiumCalls` to `PlayerView` type and `toPlayerView` — mirrors the `legalMoves` pattern, populated when it's the player's turn during premiumBidding.
- Round history passed through unfiltered — by design. Failed players' bids are stored in score entries (decided in scoring.ts review); UI controls whether to show history, potentially via toggle.
- Completed tricks already in the view with full card details — UI can group by winnerId for "tricks won" piles with hover-to-inspect.
- Added per-function JSDoc.

### packages/game-engine/src/game.ts
- Renames already applied by user.
- **Fixed phase sync bug:** `state.phase` was never updated by action handlers — stayed at "dealing" for the entire round while `currentRound.phase` progressed. All three handlers now set `state.phase` to match the updated round's phase.
- Game lifecycle functions correct: `createGame` initializes, `beginRound` delegates to startRound, `finishRound` scores and clears the round, `checkGameEnd` handles both game modes and tiebreaker logic.
- Tiebreaker scoping correct: all players play the round but only tied players' scores are compared.
- `applyAction` exhaustive switch with `never` check.
- Added per-function JSDoc.

### packages/game-engine/src/index.ts
- Fixed stale exports: `startDeal` → `startRound`, removed `PremiumCallResult` (now `RoundActionResult` in types).
- Removed backwards-compat aliases: `scoreDeal`, `beginDeal`, `finishDeal` — exports the new names directly.
- Added missing `getValidPremiumCalls` export.

### ✅ packages/game-engine — source reviewed (tests pending restructure)

---

## Test Restructuring

Moved all test files and test-helpers.ts from `src/` to `tests/` as a sibling directory.
- Renamed `deal.test.ts` → `round.test.ts` to match source rename.
- Import paths updated: source imports now `../src/module.js`, test-helpers stays `./test-helpers.js`.
- `tsconfig.json`: `rootDir` widened to `"."`, `include` expanded to `["src", "tests"]`.
- `tsconfig.build.json`: simplified to override `rootDir: "./src"` and `include: ["src"]` — no exclude globs needed.
- Rebuilt types package to resolve stale `dist/view.d.ts` missing `validPremiumCalls`.

---

### packages/game-engine/tests/test-helpers.ts
- Provides card shorthand (`c`, `cards`), deterministic RNG (`seededRng`), and factory functions for `PlayerHandState`, `RoundState`, `GameConfig`, and `GameState` with sensible defaults and partial overrides.
- `c(notation)` / `cards(...notations)` parse terse card shorthand (e.g. `"Ah"` → ace of hearts). Supports `"T"` as alias for `"10"`. Throws on bad input — correct for tests.
- `seededRng(seed)` returns a deterministic pseudo-random float closure. 32-bit multiply-xorshift, output range matches `Math.random`.
- `createPlayerHandState`, `createRoundState`, `createGameConfig`, `createGameState` all build default-rich objects with spread overrides.
- Renamed `DealState` → `RoundState`, `createDealState` → `createRoundState`. Propagated to all 4 consuming test files (scoring, view, trick, premium).

### packages/game-engine/tests/card-utils.test.ts
- Tests all 5 exported functions: `rankIndex`, `cardEquals`, `compareByRank`, `compareCards`, `sortHand`.
- Each function gets bounds/edge coverage: rankIndex tests highest/lowest, cardEquals tests all three comparison outcomes, compareByRank covers all three orderings, compareCards tests suit-primary and rank-secondary, sortHand tests multi-card sort and immutability.
- Clean. No issues.

### packages/game-engine/tests/deck.test.ts
- Tests `createDeck` (size, uniqueness, composition) and `shuffleDeck` (size, card set preservation, immutability, deterministic seeding, seed differentiation).
- Clean. No issues.

### packages/game-engine/tests/bid.test.ts
- Tests `calculateBidValue` with 15 cases covering all 10 possible bid values (0–9), including multiple suit combinations that produce the same value. Tests wrong card count throws.
- Tests `validateBidCards` covering all 5 rejection paths (wrong count, card not in hand, duplicates, wrong hand size) plus the valid case.
- Clean. No issues. Most thoroughly tested utility file.

### packages/game-engine/tests/round.test.ts
- Tests `determineTrump` (empty history, all 4 success count mappings, most-recent-result precedence), `dealCards` (12 cards per player, 36 unique total, deterministic seeding, correct defaults), and `startRound` (first round, dealer rotation, phase, turnIndex, wrap-around).
- Renamed `startDeal` → `startRound` throughout (import, 6 call sites, describe label).
- Added `tricks: []` to `makeRoundResult` helper to satisfy updated `RoundResult` type.
- Clean after fixes.

### packages/game-engine/tests/trick.test.ts
- Tests `getLegalPlays` (5 suit-following scenarios), `getTrickWinner` (8 cases covering all branches of trump/led-suit resolution), and `playCard` (wrong phase, wrong player, card not in hand, suit violation, valid lead, card removal, trick completion with winner, winner leads next, scoring transition after 9 tricks).
- Clean. No issues. Excellent coverage for the most complex module.

### packages/game-engine/tests/premium.test.ts
- Tests `getNextPremiumBidder` (left-of-dealer start, wrap-around, all-called returns null) and `processPremiumCall` (13 cases covering phase/player validation, pass/declare/reveal acceptance, overcalling rules, phase transition, turnIndex on transition).
- Renamed all `result.deal` / `r1.deal` / `r2.deal` / `r3.deal` → `.round` (25 occurrences) to match `RoundActionResult` type.
- Fixed "declare does not overcall" test: now expects rejection (matches `getValidPremiumCalls` restricting to pass/reveal after a declare).
- Replaced "reveal does not overcall" with "reveal auto-passes remaining players and transitions to playing" — verifies the auto-pass behavior and immediate phase transition.
- Added direct `getValidPremiumCalls` tests: all three options when no bid, pass/reveal when declare held, empty when reveal held.

### packages/game-engine/tests/scoring.test.ts
- Tests `scoreRound` across four groups: trick points (1 per trick, failed players still earn), contract bonus (all 4 success counts with correct bonuses), premium bonus (declare/reveal success/failure, opponent independence, no-bid baseline), and total score (sum formula, max 99, min 0).
- Fixed 2 bidCards tests: "hides bidCards for failed" and "null for all when none succeed" → now assert bidCards are stored for all players (matching source change — score entry is the authoritative record, view layer handles visibility).

### packages/game-engine/tests/view.test.ts
- Tests `toPlayerView` with 18 cases: own hand/bid/bidCards visible, opponent card counts, hidden opponent bids during play, declared player's bid cards revealed, revealed player's hand shown, isMyTurn, legalMoves for active/non-active, scoring-phase bid visibility (success reveals, failure hides), lobby state, game-level pass-through, bidding phase visibility, premium bidding calls, premium holder self-view, completed tricks, trump visibility.
- Clean. No issues.

### packages/game-engine/tests/game.test.ts
- Tests `createGame` (lobby phase, scores, player count validation), `beginRound` (hands dealt, bidding phase), `applyAction` for all three action types (selectBidCards: valid/removal/duplicate/transition; makePremiumCall: pass/all-pass/declare/reveal-overcall; playCard: valid/wrong-player), `finishRound` (no-round early exit, wrong-phase early exit), `checkGameEnd` (11 cases: continue/win/multi-cross/tie/draw/round-based/tiebreaker-resolve/three-way/scoped-comparison), and 2 full integration tests (complete round lifecycle, bidCards storage).
- Replaced 10 inline `RoundResult` literals with `makeRoundResult()` helper (adds `tricks: []`).
- Fixed bidCards integration test: now asserts all bidCards stored (matching source).
- Renamed describe/test labels: beginDeal→beginRound, full deal→full round, finishDeal→finishRound.
- Added `finishRound` early-exit tests (no round, wrong phase).

### ✅ packages/game-engine — tests reviewed (162 passing, 0 type errors)

---

## Open Notes

- **PlayerView gaps — frontend reads GameState directly for two pieces of display info:**
  1. **`hasBid` flag missing from `OpponentView`** (`packages/types/src/view.ts`): The frontend (`apps/web/src/components/GameTable.tsx`, line ~191) reads `handState?.bidCards != null` from `GameState.currentRound.players[]` to decide whether to show face-down bid card placeholders for opponents. `OpponentView` only exposes `bidCards` when visible (declared/revealed/success), so there's no way to know an opponent has bid without accessing `GameState`. Fix: add `hasBid: boolean` to `OpponentView`, set it in `toPlayerView()` (`packages/game-engine/src/view.ts`) from `p.bidCards !== null`.
  2. **Active player identity missing from `PlayerView`** (`packages/types/src/view.ts`): The frontend (`GameTable.tsx`, lines ~79–99, `isPlayerActive()`) reads from `GameState.currentRound.players[]` to determine which specific player is currently acting (checking `bidCards === null` during bidding, `premiumCall === null` during premium, `turnIndex` during play). `PlayerView` has `isMyTurn` but doesn't expose who the active player is when it's not you. Fix: add `activePlayerId: PlayerId | null` to `PlayerView`, set it in `toPlayerView()`.
  - **Why it matters:** Neither gap affects bot decisions (bids are secret; bots only act on their own turn). But in multiplayer (Phase 10), the frontend won't have `GameState` — only `PlayerView` from the server — so these reads will break. Clean up before Phase 10.



- **Card play heuristics need a redesign pass** (`packages/bot/src/card-player.ts`): The current rule-based card player works correctly but the heuristic logic is suboptimal — it was AI-generated without strategic review. The rule priority ordering, when to win vs. duck vs. block, and the leading strategy all need revisiting by someone who understands trick-taking card game strategy. The current implementation is functional for initial testing but should be reworked before the bot ships. See `docs/bot-card-play-logic.md` for a decision tree of the current logic.

- **Easy difficulty is too similar to Medium** (`packages/bot/src/card-player.ts`): Easy and Medium use identical card play logic — same leading rules, same follow-suit rules, same can't-follow rules. The only differences are: (1) Easy skips opponent blocking (`useOpponentBidAwareness: false`), (2) Easy has a 15% chance to pick a random card instead. The spec (`bot-strategy.md`) calls for more meaningful differences that aren't implemented:
  - **Trick count adaptation:** Easy should be "rough (ahead/behind)" vs. Medium's "precise (adjusts strategy per trick)" — currently identical.
  - **Card counting:** Easy should have none — currently `findGuaranteedWinner` uses `highCardsOut` for both difficulties with no config check.
  - **Void tracking:** Easy should not use void info for play decisions — currently the observation builds `knownVoids` but card-player.ts doesn't use it at all (neither difficulty), so this is moot until the redesign.
  - The 15% random downgrade is a lazy substitute for genuinely different Easy logic. Easy should feel like a weaker player making simpler decisions, not a strong player who randomly fumbles.

---

## Resolved Notes

- **startDeal → startRound rename:** ✅ Fixed in game.ts, barrel export, and all test files during source and test reviews.
- **Barrel export rename propagation:** ✅ All game-engine and test imports of DealState, DealResult, DealScoreEntry updated to RoundState, RoundResult, RoundScoreEntry. Types barrel exports the new names directly (no aliases).
- **Per-player history:** ✅ Added `getPlayerHistory(state, playerId)` in `game.ts`. Returns `PlayerGameHistory` with the player's cumulative score and per-round entries (score breakdown, trump, premium bid). Types `PlayerGameHistory` and `PlayerRoundHistory` exported from the game engine index. 5 tests added to `game.test.ts` (167 total passing).
- **`BotObservation` missing fields / `PlayerView` dependency in premium-evaluator:** ✅ Added `myPlayerId`, `premiumBid`, and `cumulativeScores` to `BotObservation` interface (`types.ts`) and populated them in `buildObservation()` (`observation.ts`). Removed `PlayerView` parameter from all functions in `premium-evaluator.ts` — `makePremiumCall`, `decidePimcPremium`, `decideHeuristicPremium`, `computeRiskAdjustment` now use only `BotObservation`. `view.opponents` iteration replaced with `observation.opponentBids.keys()` for opponent score lookup.
- **`premium-evaluator.ts` redundant `estimateTricks` recomputation:** ✅ Added `expectedTricks: number` parameter to `makePremiumCall`, passed through to `decideHeuristicPremium`. Removed `estimateTricks()` call and `hand-evaluator.js` import — caller supplies the value computed during bid selection.
