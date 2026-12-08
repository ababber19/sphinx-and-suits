# Evaluation Framework — Implementation Plan

> New package `packages/eval`: a headless simulation runner that plays bot-vs-bot games using the game engine and v2 bots, captures full decision traces (observations + bot reasoning), and writes results to CSV for analysis.

## Step 1: Package Scaffold

Create `packages/eval` following monorepo conventions.

### New files

**`packages/eval/package.json`**
- Name: `@ninety-nine/eval`
- Type: `module`
- Dependencies: `@ninety-nine/game-engine`, `@ninety-nine/bot`, `@ninety-nine/types`
- DevDependencies: `typescript`, `vitest`
- Scripts: `build`, `typecheck`, `clean`, `lint`, `test`, `simulate` (`tsx src/cli.ts`)
- No `exports`/`main`/`types` — this package is a standalone tool, not imported by others

**`packages/eval/tsconfig.json`** and **`packages/eval/tsconfig.build.json`**
- Extend `../../tsconfig.base.json`, matching pattern from other packages

**Source file stubs (filled in subsequent steps):**
```
packages/eval/src/
  cli.ts          — CLI entry point
  runner.ts       — headless game runner
  types.ts        — trace/config types
  csv-writer.ts   — CSV serialization
  index.ts        — barrel export
```

### Modified files

- `pnpm-workspace.yaml` — verify `packages/*` glob covers it (likely no change needed)
- `turbo.json` — no change needed; `simulate` runs directly via `pnpm --filter @ninety-nine/eval run simulate`

---

## Step 2: Types / Data Model

All types in `packages/eval/src/types.ts`.

### SimulationConfig

What a run is parameterized by.

| Field | Type | Default |
|---|---|---|
| `gameCount` | `number` | `100` |
| `gameConfig` | `GameConfig` | firstTo100, no variants, playerCount 3 |
| `botConfigs` | `[BotConfigV2, BotConfigV2, BotConfigV2]` | `DEFAULT_V2_CONFIG` for all 3 seats |
| `seed` | `number \| null` | `null` (random) |
| `concurrency` | `number` | `os.cpus().length` |
| `outputDir` | `string` | `results/YYYY-MM-DD/{index}` |

Array tuple for botConfigs — seats are symmetric, indexed by position matching `player-${i}`. Config manifest will label them by player ID for readability.

### DecisionTrace

One per bot decision point.

| Field | Type | Notes |
|---|---|---|
| `gameId` | `number` | |
| `decisionId` | `number` | Auto-incrementing per game, globally unique via `gameId` + local counter |
| `roundNumber` | `number` | |
| `trickNumber` | `number \| null` | null during bidding/premium phases |
| `phase` | `"bidding" \| "premiumBidding" \| "playing"` | |
| `playerId` | `PlayerId` | |
| `decision` | `BotDecisionV2` | Contains observation, action, plan, debug (scored moves) |

Observation is included inside `BotDecisionV2` (see Step 3 bot changes).

### RoundTrace

One per completed round.

| Field | Type | Notes |
|---|---|---|
| `gameId` | `number` | |
| `roundResult` | `RoundResult` | Already has roundNumber, scores, trump, premiumBid, tricks, successCount |
| `dealerIndex` | `number` | For deriving seat positions in CSV |

### GameTrace

One per completed game.

| Field | Type | Notes |
|---|---|---|
| `gameId` | `number` | |
| `winnerId` | `PlayerId \| null` | null = draw |
| `finalScores` | `Record<PlayerId, number>` | |
| `roundsPlayed` | `number` | |
| `isTiebreaker` | `boolean` | |

### SimulationResult

Full output of a run.

| Field | Type |
|---|---|
| `config` | `SimulationConfig` |
| `games` | `GameTrace[]` |
| `rounds` | `RoundTrace[]` |
| `decisions` | `DecisionTrace[]` |

Runner builds this up. CSV writer consumes it. Clean separation — runner knows nothing about CSV, writer knows nothing about game logic.

---

## Step 3: Headless Game Runner

`packages/eval/src/runner.ts` — the core simulation loop.

### Top-level flow

```
runSimulation(config: SimulationConfig): SimulationResult
  partition gameIds across N workers (config.concurrency)
  spawn worker threads, each runs runGameBatch(gameIds, config)
  collect all traces from workers
  return SimulationResult
```

### Single-game flow (runGame)

```
runGame(gameId, gameConfig, botConfigs, rng):
  1. Create 3 players: [{ id: "player-0", name: "Bot 0", isBot: true }, ...]
  2. createGame(gameConfig, players) → state
  3. Round loop (while state.phase !== "gameOver"):
     a. beginRound(state, rng) → state (phase = "dealing")
     b. Skip dealing: state.phase = state.currentRound.phase
     c. Bidding: for each player (turn order, left of dealer first):
        - view = toPlayerView(state, playerId)
        - decision = chooseActionV2(view, botConfigs[i])
        - capture DecisionTrace (observation is inside decision)
        - applyAction(state, decision.action) → state
     d. Premium bidding: loop while getNextPremiumBidder(round) returns a player:
        - same pattern: view → decision → capture → apply
     e. Playing: loop while phase is "playing":
        - active player = round.players[round.turnIndex]
        - same pattern: view → decision → capture → apply
     f. finishRound(state) → checkGameEnd(state)
     g. Capture RoundTrace from last roundHistory entry
  4. Capture GameTrace from final state
  5. Return { gameTrace, roundTraces, decisionTraces }
```

### Worker thread parallelism

Each game is fully independent. Workers get a range of game IDs (worker 0 gets 0-999, worker 1 gets 1000-1999, etc.). Decision IDs are scoped per game (gameId + local counter), so there's zero cross-worker coordination.

### RNG / seeding

If `config.seed` is set, derive per-game seeds deterministically: e.g., `gameSeed = seed + gameId`. Each game creates its own seeded RNG from its seed and passes it to `beginRound(state, rng)`. This ensures reproducibility regardless of concurrency/worker assignment.

### Required changes in other packages

**`packages/bot/src/v2/types.ts`** — add `observation: BotObservation` to `BotDecisionV2`:
```ts
export interface BotDecisionV2 {
  action: PlayerAction;
  plan: Plan;
  observation: BotObservation;  // ← new
  debug?: {
    allScoredMoves?: ScoredMove[];
    candidatesEvaluated?: number;
    pWinBreakdown?: Record<string, number>;
  };
}
```

**`packages/bot/src/v2/bot.ts`** — include `observation` in all three return paths of `chooseActionV2`. The observation is already built on line 14; just add it to each return object.

**`packages/game-engine/src/index.ts`** — export `seededRng` from the existing test-helpers file. It's a general utility, not test-specific.

**Frontend impact**: None. `gameStore.ts` only accesses `decision.action` — the new field is ignored.

---

## Step 4: CSV Writer

`packages/eval/src/csv-writer.ts` — takes `SimulationResult`, writes 5 CSVs + config manifest.

### Core function

`writeResults(result: SimulationResult, outputDir: string): void`

Creates the output directory, writes each file.

### games.csv — one row per game

| Column | Source |
|---|---|
| `game_id` | `GameTrace.gameId` |
| `winner_id` | `GameTrace.winnerId` |
| `p0_final_score` | `GameTrace.finalScores["player-0"]` |
| `p1_final_score` | `GameTrace.finalScores["player-1"]` |
| `p2_final_score` | `GameTrace.finalScores["player-2"]` |
| `rounds_played` | `GameTrace.roundsPlayed` |
| `game_mode` | from config |
| `is_tiebreaker` | `GameTrace.isTiebreaker` |

### rounds.csv — one row per round

| Column | Source |
|---|---|
| `game_id` | `RoundTrace.gameId` |
| `round_number` | from `RoundResult` |
| `trump` | from `RoundResult` |
| `premium_holder` | from `RoundResult.premiumBid` |
| `premium_type` | from `RoundResult.premiumBid` |
| `success_count` | from `RoundResult` |
| `p{0,1,2}_bid` | from `RoundScoreEntry` |
| `p{0,1,2}_tricks_won` | from `RoundScoreEntry` |
| `p{0,1,2}_contract_bonus` | from `RoundScoreEntry` |
| `p{0,1,2}_premium_bonus` | from `RoundScoreEntry` |
| `p{0,1,2}_total_round_score` | from `RoundScoreEntry` |
| `p{0,1,2}_succeeded` | from `RoundScoreEntry` |
| `p{0,1,2}_seat_position` | derived from `dealerIndex`: 0=dealer, 1=lead, 2=middle |

### decisions.csv — one row per decision

**Context columns:**
`game_id, round_number, decision_id, phase, player_id, trick_number`

**Observation columns (flattened from BotObservation):**
| Column | Serialization |
|---|---|
| `trump` | suit name or empty |
| `my_bid` | number or empty |
| `my_tricks_won` | number |
| `tricks_remaining` | number |
| `my_hand` | semicolon-delimited: `Ah;Ks;7d` |
| `my_bid_cards` | semicolon-delimited or empty |
| `cards_played` | semicolon-delimited |
| `current_trick` | semicolon-delimited with player: `p0:Ah;p1:Ks` |
| `opp1_id` | player ID |
| `opp1_bid` | number or empty |
| `opp1_tricks_won` | number |
| `opp1_cards_remaining` | number |
| `opp1_void_diamonds` | boolean |
| `opp1_void_spades` | boolean |
| `opp1_void_hearts` | boolean |
| `opp1_void_clubs` | boolean |
| `opp2_*` | same 7 columns |
| `premium_holder` | player ID or empty |
| `premium_type` | declare/reveal or empty |
| `p0_cumulative_score` | number |
| `p1_cumulative_score` | number |
| `p2_cumulative_score` | number |

**Plan summary columns:**
`plan_bid, plan_expected_tricks, plan_variance, plan_trick_number`

**Chosen action columns:**
`action_type, chosen_card, chosen_bid_cards, chosen_premium_call`

(Only the relevant action column is populated per row; others are empty.)

**Opponent ordering:** sorted by player ID so opp1/opp2 assignment is deterministic.

### plan_cards.csv — 1–9 rows per decision

| Column | Source |
|---|---|
| `game_id` | from parent decision |
| `decision_id` | links to decisions.csv |
| `card` | short format: `Ah` |
| `p_try` | `PlanCard.pTry` |
| `p_forced` | `PlanCard.pForced` |
| `p_win` | `PlanCard.pWin` |
| `classification` | `PlanCard.classification` |

### scored_moves.csv — variable rows, playing phase only

| Column | Source |
|---|---|
| `game_id` | from parent decision |
| `decision_id` | links to decisions.csv |
| `card` | short format: `Ah` |
| `score` | `ScoredMove.score` |
| `p_match_bid` | `ScoredMove.pMatchBid` |
| `p_disrupt_premium` | `ScoredMove.pDisruptPremium` or empty |

### Implementation details

- No CSV library. Small `toCsvRow` helper that joins values with commas and handles escaping.
- Card serialization: `Card { suit: "hearts", rank: "A" }` → `Ah`. Consistent short format throughout.
- Write with `fs.writeFileSync` — all data in memory. At 10K games × ~27 decisions/game × ~200 bytes/trace ≈ 50MB. Fine for in-memory.
- Maps (knownVoids, opponentBids, etc.) are flattened to fixed columns by the writer. The trace types store raw Maps; serialization is the writer's concern.

---

## Step 5: Config Manifest

Written by `writeResults` as `config.json` alongside the CSVs.

### Contents

```json
{
  "timestamp": "2026-12-08T14:30:00.000Z",
  "durationMs": 12345,
  "gameCount": 10000,
  "gameConfig": {
    "modeConfig": { "mode": "firstTo100" },
    "variants": {},
    "playerCount": 3
  },
  "botConfigs": {
    "player-0": { "declareW2": 0.5, "revealW2": 1.0, ... },
    "player-1": { "declareW2": 0.5, "revealW2": 1.0, ... },
    "player-2": { "declareW2": 0.5, "revealW2": 1.0, ... }
  },
  "seed": 42,
  "concurrency": 8,
  "totals": {
    "games": 10000,
    "rounds": 48523,
    "decisions": 270000
  }
}
```

Simple `JSON.stringify` with 2-space indent. `BotConfigV2` and `GameConfig` are plain objects — no special serialization needed.

---

## Step 6: CLI Entry Point

`packages/eval/src/cli.ts` — run via `pnpm --filter @ninety-nine/eval run simulate`.

### Script in package.json

```json
"simulate": "tsx src/cli.ts"
```

### Arguments (all optional)

| Flag | Type | Default |
|---|---|---|
| `--games <n>` | number | `100` |
| `--mode <firstTo100\|roundBased>` | string | `firstTo100` |
| `--rounds <3\|6\|9>` | number | `3` (only used if mode=roundBased) |
| `--seed <n>` | number | null (random) |
| `--concurrency <n>` | number | `os.cpus().length` |
| `--output <path>` | string | auto-generated (see below) |

No bot config flags for now — all 3 seats use `DEFAULT_V2_CONFIG`. Config file input can be added later when needed.

### Default output path

1. Base: `results/YYYY-MM-DD/`
2. Scan existing subdirectories, find highest numeric index
3. Create next: `results/2026-12-08/001/`, `results/2026-12-08/002/`, etc.
4. `mkdir -p` the full path

### Argument parsing

Use Node's built-in `parseArgs` from `node:util` — no external dependency.

### CLI output (stdout)

```
Simulation config:
  Games: 10000
  Mode: firstTo100
  Seed: 42
  Concurrency: 8
  Bot configs: DEFAULT_V2_CONFIG (all seats)

Running... Game 500/10000 (5.0s elapsed)
Running... Game 1000/10000 (9.8s elapsed)
...

Done. 10000 games, 48523 rounds, 270000 decisions.
Duration: 98.2s
Results: results/2026-12-08/003/
```

---

## Full Changeset Summary

| File | Change |
|---|---|
| `packages/eval/package.json` | New |
| `packages/eval/tsconfig.json` | New |
| `packages/eval/tsconfig.build.json` | New |
| `packages/eval/src/types.ts` | New — SimulationConfig, DecisionTrace, RoundTrace, GameTrace, SimulationResult |
| `packages/eval/src/runner.ts` | New — runSimulation, runGame, worker thread orchestration |
| `packages/eval/src/csv-writer.ts` | New — writeResults, CSV serialization, config manifest |
| `packages/eval/src/cli.ts` | New — CLI entry point, argument parsing, defaults |
| `packages/eval/src/index.ts` | New — barrel export |
| `packages/bot/src/v2/types.ts` | Add `observation: BotObservation` to `BotDecisionV2` |
| `packages/bot/src/v2/bot.ts` | Include observation in return value of `chooseActionV2` |
| `packages/game-engine/src/index.ts` | Export `seededRng` |
| `packages/game-engine/src/test-helpers.ts` | No change (or move `seededRng` to own file if preferred) |
