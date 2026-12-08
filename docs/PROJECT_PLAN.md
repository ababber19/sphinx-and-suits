# GAME_NAME — Project Plan

> This document captures all decisions made during project planning. Point any new conversation to this file and `rules.md` to continue from where we left off.

## What We're Building

A website and iOS app for a three-player trick-taking card game based on David Parlett's *Ninety-Nine* (1968). The game will be rebranded with its own name, ruleset, and tutorial. `GAME_NAME` is a placeholder throughout — to be replaced when a name is chosen.

## Key Decisions Already Made

- **Players:** 3-player is the core. 2-player and 4-player variants will be added later but are not part of the initial build. The codebase should be architected so adding them is straightforward.
- **Multiplayer:** Real-time online multiplayer against other humans, plus single-player against bots.
- **Online ruleset:** Fixed base rules, no variants. Variants are only available in bot games.
- **Variants system:** A variants menu lets players toggle optional rules when playing against bots. Planned variants include "Declarer Chooses Trump" and "Additional Tiebreaker Rounds." See `rules.md` for the full list.
- **Game modes:** Two modes — "First to 100 points" and "Round-Based" (3, 6, or 9 rounds).
- **iOS app:** Capacitor wrapper around the web app. Added after the web app is functional, not upfront.
- **Branding:** The game will have its own name, identity, and tutorial. It is not marketed as Ninety-Nine.
- **No Joker variant.** The original 1974 Joker rule is excluded entirely for now.
- **No "Nines as Trump" variant.**
- **No "Unbidden Ninety-Nine" variant.**
- **No 100-point game-winning bonus.**

## Completed Phases

### Phase 1: Rules Reference ✅

**Output:** `rules.md`

The authoritative ruleset for the digital implementation. Covers the full 3-player game: deck, setup, dealing, bidding (with mnemonic and full combination table), premium bids (Declare/Reveal), trump determination, play, scoring, game modes, tiebreaking, a variants table, glossary, and development design notes. All game logic must conform to this document.

**Sources consulted:**
- https://parlettgames.uk/oricards/ninety9.html (Parlett's own site)
- https://www.pagat.com/exact/99.html (Pagat, maintained by John McLeod)

Conflicts between sources were resolved explicitly. See `rules.md` for the final decisions.

### Phase 2: Bot / AI Strategy ✅

**Output:** `bot-strategy.md`

Defines the AI opponent architecture across three difficulty levels (Easy, Medium, Hard). Bidding and card play are handled by separate subsystems at every level. Bidding uses heuristic hand evaluation across all 220 possible discards. Card play uses rule-based heuristics at Easy/Medium and Perfect Information Monte Carlo (PIMC) sampling at Hard (~100–200 simulated worlds per decision). The bot runs entirely client-side with no server computation, ML training data, or GPU required. ISMCTS and neural network approaches were evaluated and documented as future upgrade paths.

**Approaches evaluated:**
- Rule-based heuristics (selected for all bidding, Easy/Medium card play)
- Perfect Information Monte Carlo — PIMC (selected for Hard card play)
- Information Set MCTS — ISMCTS (documented as upgrade path)
- Neural networks + search (documented as upgrade path, overkill for initial build)

**Key decisions:**
- Three difficulty levels: Easy (rule-based, simplified), Medium (rule-based, full), Hard (PIMC-assisted)
- Bidding is always heuristic — industry consensus is that search methods fail at bidding
- PIMC over ISMCTS for Hard card play — expert-level Skat results with simpler implementation
- Client-side execution — the game's small scale (36 cards, 9 tricks) makes this feasible even in JavaScript

### Phase 3: Tech Stack & Repository Structure ✅

**Output:** `tech-stack.md`

TypeScript everywhere in a Turborepo monorepo with pnpm workspaces. The shared game engine package is imported by the client, server, and bot. React + Vite frontend, Node.js + Socket.IO backend, Capacitor for iOS (added later, not upfront). PostgreSQL + Redis in Docker Compose from day one. Oracle Cloud free-tier VM for future server deployment, Cloudflare Pages for the static web client.

**Approaches evaluated:**
- Frontend: React (selected), Svelte, Vue, Next.js, Canvas/WebGL rendering
- Backend: Node.js + Socket.IO (selected), raw WebSockets, Colyseus, Elixir/Phoenix, Go
- iOS: Capacitor (selected), PWA (rejected — Safari kills WebSocket connections when backgrounded), React Native, native Swift
- Monorepo: Turborepo + pnpm workspaces (selected), Nx, plain pnpm workspaces, multi-repo

**Key decisions:**
- TypeScript everywhere — shared game engine across client, server, and bot; bot runs client-side in JS so a second language would mean duplicating game logic
- React + Vite over Next.js — the game is a client-side SPA, SSR adds complexity for zero benefit
- Socket.IO over Colyseus — Colyseus is pre-1.0 with no turn-based primitives; Socket.IO has more card game community precedent
- Capacitor over PWA — PWA is not viable for real-time multiplayer on iOS due to WebSocket background behavior
- Turborepo for incremental build caching and to learn the tool
- Docker Compose + PostgreSQL from day one for a smooth production deployment path
- Neural network upgrade path documented but does not influence current stack (training is offline Python, inference is client-side ONNX.js/TF.js)

### Phase 4: Repository Setup ✅

**Output:** Monorepo skeleton (commit `ffa71d7`)

Scaffolded the full Turborepo monorepo with all packages (`packages/types`, `packages/game-engine`, `packages/bot`), apps (`apps/web`, `apps/server`), Docker Compose, TypeScript configs, ESLint, and Prettier. No game logic — just the project skeleton. All three checks pass: `pnpm build`, `pnpm lint`, `pnpm typecheck`.

**Package layout:**
- `packages/types` — shared TypeScript types (no dependencies)
- `packages/game-engine` — game logic (depends on types)
- `packages/bot` — AI opponent (depends on game-engine + types)
- `apps/web` — React + Vite SPA (depends on all three packages)
- `apps/server` — Node.js + Socket.IO (depends on game-engine + types)

**Dependency versions (as of 2026-12-05):**
- TypeScript 6.0.3, ESLint 10, Prettier 3
- React 19, Vite 8, Vitest 5, motion 15 (renamed from framer-motion), Zustand 5
- Socket.IO 4, tsx 4
- Docker Compose: PostgreSQL 17-alpine, Redis 7-alpine

**Notes:**
- `@ninety-nine` is used as the npm scope placeholder. Easy to rename later via find-and-replace.
- TypeScript pinned to 6.0.3 because `typescript-eslint` does not yet support TS 7.0.
- `framer-motion` has been renamed to `motion` on npm. The project uses the new package name.
- Docs moved from project root into `docs/`.

### Phase 5: Types ✅

**Output:** `packages/types/src/` (8 domain files + barrel index)

Defined all shared TypeScript types, interfaces, and game-rule constants in `packages/types`. Every type needed by the game engine, bot, client, and server is exported from a single barrel `index.ts`. Design validated against 7 open-source TypeScript card game repos (Swick, durak-multiplayer, bridge-tools, doppelkopf, skaat, cards-ts, 1k) and game frameworks (boardgame.io, Colyseus, Game Park).

**File layout:**
- `card.ts` — `Suit`, `Rank`, `Card`, card constants (`SUITS`, `RANKS`, `SUIT_BID_VALUES`, deck/hand sizes)
- `player.ts` — `PlayerId`, `PlayerInfo`, `BotPlayerInfo`, `BotDifficulty`, `PlayerCount`
- `game.ts` — `GamePhase`, `GameMode`, `GameModeConfig` (discriminated union), `VariantId`, `VariantConfig`, `GameConfig`, `SuccessCount`, `TRUMP_BY_SUCCESS_COUNT`
- `play.ts` — `BidValue` (0–9 literal union), `PremiumBidCall`, `PremiumBidState` (discriminated union), `BidSelection`, `Trump`, `TrickCard`, `Trick`
- `scoring.ts` — `DealScoreEntry`, `DealResult`, `CONTRACT_BONUSES`, `PREMIUM_BONUSES`
- `state.ts` — `PlayerHandState`, `DealState`, `GameState` (full server-authoritative state)
- `view.ts` — `OpponentView`, `PlayerView` (hidden-info-removed client projection)
- `action.ts` — `SelectBidCardsAction`, `MakePremiumCallAction`, `PlayCardAction`, `PlayerAction` (discriminated union)
- `index.ts` — barrel re-exports

**Key design decisions:**
- `as const` arrays + derived string literal unions for `Suit` and `Rank` — modern consensus, serializes cleanly over JSON
- Plain `Card` interface — utility/comparison functions go in the game engine, not on the type
- Flat `GameState` with a `phase` field, not discriminated unions per phase — matches boardgame.io, Hanabi-Live, and all surveyed card games
- Separate `PlayerView` type for client-side hidden information — `toPlayerView(state, playerId)` will be implemented in Phase 6
- `PlayerAction` discriminated union — enables exhaustive `switch`/`case` in the game engine reducer
- `DealState.phase` uses `Exclude<GamePhase, "lobby" | "gameOver">` to prevent impossible states
- Game-rule constants (scoring tables, trump mapping, suit bid values) live in the types package since all consumers need them
- `bidCards` typed as `[Card, Card, Card] | null` tuple throughout — enforces exactly 3 cards at the type level
- `PremiumBidState` is a discriminated union — prevents impossible field combinations (e.g., holder without type)
- `SuccessCount = 0 | 1 | 2 | 3` used as key type for `CONTRACT_BONUSES` and `TRUMP_BY_SUCCESS_COUNT` — prevents out-of-range lookups
- `playerCount` typed as literal `3` (via `PlayerCount`) — will widen to `2 | 3 | 4` when player-count variants land

### Phase 6: Game Engine ✅

**Output:** `packages/game-engine/src/` (9 source files + test helpers, 9 test files, 157 tests)

Implemented the complete game engine as pure stateless TypeScript functions. Every rule in `rules.md` is covered and tested. The engine is the shared source of truth imported by the client, server, and bot. Architecture was researched against 8 open-source TypeScript card game engines (boardgame.io, Hanabi-Live, skat-online, Swick, doppelkopf, cards-ts, 1k/Thousand, Vinto).

**File layout:**
- `card-utils.ts` — `cardEquals`, `compareCards`, `sortHand`, `rankIndex`
- `deck.ts` — `createDeck`, `shuffleDeck` (Fisher-Yates with injectable RNG)
- `bid.ts` — `calculateBidValue`, `validateBidCards`
- `deal.ts` — `startDeal`, `determineTrump`, `dealCards`
- `premium.ts` — `processPremiumCall`, `getNextPremiumBidder`
- `trick.ts` — `getLegalPlays`, `getTrickWinner`, `playCard`
- `scoring.ts` — `scoreDeal`
- `game.ts` — `createGame`, `applyAction`, `beginDeal`, `finishDeal`, `checkGameEnd`
- `view.ts` — `toPlayerView` (GameState → PlayerView hidden-info projection)
- `test-helpers.ts` — `c("Ah")` card shorthand, `createTestState()` factory, `seededRng()`

**Key design decisions:**
- Pure functions with spread-based immutability — no classes, no Immer, no mutation
- Single entry point `applyAction(state, action) → { valid, state } | { valid, reason }` switching on `action.type`, delegating to phase-specific handlers
- Dual validation: `getLegalPlays()` for UI/bot card enumeration, plus validation inside each action handler for server-side rejection
- Injectable RNG for shuffle — `shuffleDeck(deck, rng?)` with Fisher-Yates; tests use `seededRng()` for determinism
- Scoring pauses at `"scoring"` phase — the caller must explicitly call `finishDeal()` then `checkGameEnd()`, letting the client observe bid revelations before advancing
- Bid cards preserved in `DealResult` — `DealScoreEntry` includes `bid` and `bidCards` for successful players (null for failed)
- Tiebreaker logic restricted to originally-tied players, not all players
- Reveal cannot overcall a prior Reveal — only the first Reveal stands
- Files organized by concern (deck, bid, tricks, scoring), not by game phase

**Type changes from Phase 5:**
- `DealScoreEntry` gained `bid: BidValue | null` and `bidCards: [Card, Card, Card] | null` fields to preserve scoring history

## Remaining Phases

### Phase 7: Bot Engine

**Goal:** Implement the AI opponent in `packages/bot`. All three difficulty levels as defined in `bot-strategy.md`. Testable in isolation with known game states and expected decisions.

**Implementation guide:** `bot-implementation.md` — research findings, architecture decisions, file layout, hand evaluation formulas, algorithm details, and step-by-step implementation order.

### Phase 8: Web Client (Single-Player)

**Goal:** Build the React game UI in `apps/web` and get a fully playable single-player game against bots in the browser. No server, no multiplayer yet. See `tech-stack.md` for framework, animation, and state management choices.

**Open issues**
Currently nothing. add here as bugs are found

**De-prioritized issues:**
1. Card hover flaky on second round — hovering over cards during bidding stops working from round 2 onwards. Seemed to self-resolve after tabbing away and back — sporadic, not consistently reproducible. May be a React re-render or CSS state issue.

**Resolved issues:**
- ~~Premium bid results not shown~~ — Added styled badges (declare/reveal/pass/overcalled) to PlayerZone with proper visibility during and after premium bidding.
- ~~Declare reveals cards too early~~ — Added phase guard in `toPlayerView` so cards are only revealed after the premium bidding round resolves.
- ~~Selected bid cards indistinguishable from hovered~~ — Widened height gap (hover -6px, selected -20px) and added gold glow on selected cards.
- ~~Trump suit not clearly displayed~~ — Added trump indicator (suit symbol + name) centered above the trick area, visible from bidding through scoring.

### Phase 9: Game Server

**Goal:** Build the multiplayer backend in `apps/server`. Server-authoritative game state, room management, matchmaking, and persistence to PostgreSQL/Redis. See `tech-stack.md` for backend choices and `rules.md` for hidden information rules (bid secrecy).

### Phase 10: Online Multiplayer

**Goal:** Connect the web client to the game server. Lobby, matchmaking, real-time game state sync, reconnection handling. Players can find and play games against other humans.

### Phase 11: iOS App

**Goal:** Wrap the web app with Capacitor for an installable iOS app. See `tech-stack.md` for the Capacitor approach and iOS-specific work.

### Phase 12: Deployment

**Goal:** Deploy to production. Game server, PostgreSQL, and Redis on Oracle Cloud free-tier VM. Web client on Cloudflare Pages. Domain and DNS configuration. See `tech-stack.md` for the deployment architecture.
