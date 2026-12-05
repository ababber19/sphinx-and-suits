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

## Remaining Phases

### Phase 4: Repository Setup

**Goal:** Scaffold the Turborepo monorepo with all packages, Docker Compose, TypeScript configs, and development tooling. No game logic — just the project skeleton that everything builds on. See `tech-stack.md` for the package layout and tooling choices.

### Phase 5: Types

**Goal:** Define all shared TypeScript types and interfaces in `packages/types`. Card, Suit, Rank, GameState, Bid, Trick, Score, GamePhase, GameMode, Variant, and everything else needed by the game engine, bot, client, and server. See `rules.md` for the domain model.

### Phase 6: Game Engine

**Goal:** Implement the core game logic in `packages/game-engine`. Pure stateless TypeScript functions — no UI, no networking. Every rule in `rules.md` must be covered and tested. This package is the shared source of truth imported by the client, server, and bot.

### Phase 7: Bot Engine

**Goal:** Implement the AI opponent in `packages/bot`. All three difficulty levels as defined in `bot-strategy.md`. Testable in isolation with known game states and expected decisions.

### Phase 8: Web Client (Single-Player)

**Goal:** Build the React game UI in `apps/web` and get a fully playable single-player game against bots in the browser. No server, no multiplayer yet. See `tech-stack.md` for framework, animation, and state management choices.

### Phase 9: Game Server

**Goal:** Build the multiplayer backend in `apps/server`. Server-authoritative game state, room management, matchmaking, and persistence to PostgreSQL/Redis. See `tech-stack.md` for backend choices and `rules.md` for hidden information rules (bid secrecy).

### Phase 10: Online Multiplayer

**Goal:** Connect the web client to the game server. Lobby, matchmaking, real-time game state sync, reconnection handling. Players can find and play games against other humans.

### Phase 11: iOS App

**Goal:** Wrap the web app with Capacitor for an installable iOS app. See `tech-stack.md` for the Capacitor approach and iOS-specific work.

### Phase 12: Deployment

**Goal:** Deploy to production. Game server, PostgreSQL, and Redis on Oracle Cloud free-tier VM. Web client on Cloudflare Pages. Domain and DNS configuration. See `tech-stack.md` for the deployment architecture.
