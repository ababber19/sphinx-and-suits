# GAME_NAME — Tech Stack & Repository Structure

> This document captures all decisions made during Phase 3: Tech Stack & Repository Structure. It defines the technologies, tools, and project layout for the game's implementation. All development must conform to this document.

## Approach Summary

The project uses **TypeScript everywhere** — frontend, backend, bot engine, and shared game logic — in a **Turborepo monorepo** with pnpm workspaces. A single shared game engine package contains all rules, scoring, trick resolution, and bid validation logic, imported by the client, server, and bot. The web app is wrapped with **Capacitor** for iOS delivery. Local development uses **Docker Compose** for PostgreSQL and Redis from the start.

### Why TypeScript Everywhere

The bot strategy (Phase 2) requires client-side bot execution in JavaScript. The game engine — rules, scoring, trick resolution, bid validation — must run on the client (for instant UI feedback and bot play), the server (for authoritative multiplayer state), and within the bot's PIMC simulations. TypeScript lets this engine be written once as a shared package. A second language for the backend would mean reimplementing the game logic or introducing WASM bridging. For a 3-player card game with a 36-card deck, Node.js handles the server-side workload trivially.

---

## Frontend

### Framework: React + Vite

- **React** is the most common frontend for open-source multiplayer card games (Bisca, Shengji, board game projects). It has the largest ecosystem for card game animation and state management.
- **Vite** over Next.js because the game is a client-side SPA — SSR and static generation add complexity for zero benefit in a real-time game. If a marketing/landing page with SEO is needed later, a small Astro or Next.js site can be added to the monorepo.
- **DOM-based rendering**, not Canvas/WebGL. A card game has ~30 cards on screen at peak — DOM handles this with no performance issues and provides accessibility, text rendering, and CSS layout for free.

### Animation: Framer Motion

Framer Motion is the most-used React animation library for card game interfaces. Its `layoutId` feature automatically animates cards moving between DOM containers (hand → trick area), and `AnimatePresence` handles enter/exit animations when cards mount/unmount. Most card game animations — dealing, flipping (3D transform), playing, collecting tricks, score transitions — map to declarative Framer Motion props rather than imperative timeline code.

| Option | Verdict | Reasoning |
|--------|---------|-----------|
| Framer Motion | **Selected** | Declarative, React-native. Layout animations handle card movement between containers automatically. Most-referenced library in card game projects. |
| GSAP | Considered | More powerful for complex choreographed sequences. But imperative (timeline code vs declarative props). Commercial license for some features. Can be added for specific animations if needed — the two coexist. |
| CSS transitions / keyframes | Considered | Handles simple cases but breaks down for layout-dependent animations and sequenced choreography. |

### State Management: Zustand

Zustand is a minimal state management library with no boilerplate — a plain object with methods, components subscribe to slices of it. It maps naturally to a game with one primary state object (game phase, hands, tricks, scores, trump suit, whose turn) that many components read from. WebSocket events update the store via `store.setState()`, and subscribed components re-render automatically. Zustand also offers optional Redux-style devtools middleware for time-travel debugging of game states.

| Option | Verdict | Reasoning |
|--------|---------|-----------|
| Zustand | **Selected** | Minimal API. Natural fit for one cohesive game state with many subscriber components. Works cleanly with WebSocket event handlers. Most popular lightweight React state manager. |
| React Context + useReducer | Considered | Zero dependencies. Reducer pattern maps well to game actions. But Context re-renders every consumer on any state change unless split into multiple contexts, which hurts animation performance. |
| Redux Toolkit | Considered | Mature, excellent devtools. But heavyweight boilerplate for a single primary state store with well-defined transitions. |
| Jotai | Considered | Atomic state model. Less natural for a game where state is one cohesive object that changes as a unit. |

### Rendering Approach

The card game UI is entirely DOM-based. Cards are React components positioned with CSS. Animations use Framer Motion's `layout`, `animate`, and `AnimatePresence` features. No `<canvas>` or WebGL.

### Approaches Evaluated

| Option | Verdict | Reasoning |
|--------|---------|-----------|
| React + Vite | **Selected** | Most card game precedent. Largest animation ecosystem (Framer Motion). Best Capacitor integration for iOS. |
| Svelte + SvelteKit | Considered | Smaller bundles, built-in transitions, less boilerplate. But fewer card game examples, no Framer Motion equivalent, smaller Capacitor community. |
| Vue | Considered | Middle ground. Some card game projects (Hearts). No strong advantage over React for this use case. |
| Next.js | Rejected for game | SSR/SSG add complexity for a purely client-side real-time game. Could be added later for a marketing site. |
| Canvas/WebGL | Rejected | Overkill for ~30 on-screen cards. Loses accessibility and standard CSS layout. Only justified for heavy particle effects or hundreds of simultaneous animated objects. |

---

## Real-Time Multiplayer Backend

### Framework: Node.js + Socket.IO

- **Socket.IO** provides room abstractions, auto-reconnection, heartbeats, and per-client event emission out of the box. These are all required for a multiplayer card game and would need to be built from scratch with raw WebSockets.
- The server is **authoritative** — it runs the shared TypeScript game engine, validates all moves, and emits different payloads per client (critical for bid secrecy: clients never receive other players' hidden bid data).
- For a turn-based game with 3-player rooms, Node.js handles the concurrency trivially. There is no performance justification for Go, Rust, or Elixir at this scale.

### Server Responsibilities

- Matchmaking: pair players into game rooms.
- Game state management: run the game engine, validate moves, advance game phases.
- Hidden information enforcement: each client receives only the data they are permitted to see.
- Reconnection: hold player seats on disconnect, restore state on reconnect.
- Persistence: save completed game results to PostgreSQL.

### Approaches Evaluated

| Option | Verdict | Reasoning |
|--------|---------|-----------|
| Node.js + Socket.IO | **Selected** | Most-used stack in open-source card games. Built-in reconnection, rooms, namespaces. Same language as frontend. |
| Node.js + ws (raw WebSocket) | Considered | Lighter, standard protocol. But requires building reconnection, room management, and heartbeats manually. |
| Colyseus | Considered | Built-in room lifecycle and state sync. But pre-1.0 (0.18.x), no turn-based primitives, no major card game projects use it, API changes between versions. Its real-time state sync is designed for action games, not turn-based card games. |
| Elixir/Phoenix | Considered | Best concurrency model and fault tolerance. But different language — cannot share the game engine. Smallest talent pool. |
| Go | Considered | Lower per-connection cost. But separate language from frontend, cannot share game logic, unnecessary at this scale. |

---

## iOS App

### Approach: Capacitor (Added Later)

Capacitor wraps the production web app build in a native iOS shell (WKWebView). WebSockets work natively. The app can be submitted to the App Store.

### Development Workflow

Capacitor is added **after** the web app is functional — it is not part of the initial development setup. The workflow is sequential:

1. Build and test the web app entirely in the browser.
2. When ready for iOS, add Capacitor (`@capacitor/core`, `@capacitor/ios`).
3. Run `npx cap init` and `npx cap sync` to generate the iOS project.
4. Open in Xcode, test on simulator and device.

Capacitor does not change how the web app is built. The web code does not import or depend on Capacitor unless explicitly using native APIs.

### iOS-Specific Work (When Added)

- Push notifications via `@capacitor/push-notifications`.
- CSS adjustments for safe area insets (notch, home indicator).
- App lifecycle handling (background/foreground transitions, WebSocket reconnection).
- Responsive layout that works at phone dimensions (developed alongside the web app from the start).

### Approaches Evaluated

| Option | Verdict | Reasoning |
|--------|---------|-----------|
| Capacitor | **Selected** | One web codebase. Real App Store submission. Working WebSockets. Minimal additional code. |
| PWA | Rejected | Safari kills WebSocket connections when backgrounded. No Background Sync. Storage can be silently cleared after 7 days. Not viable for real-time multiplayer on iOS. |
| React Native | Considered | Native rendering, smooth animations. But requires a separate UI layer from the web app, doubling frontend work. |
| Native Swift | Considered | Best iOS experience. But completely separate codebase with no code reuse beyond the game engine (via bridging). |

---

## Bot / AI Runtime

### Execution: Client-Side (Browser / Web Worker)

As specified in `bot-strategy.md`, the bot runs entirely client-side. The PIMC engine (Hard difficulty) runs in a **Web Worker** to avoid blocking the UI thread during the 100–200 simulations per decision.

### Language: TypeScript

The bot imports the shared game engine for move validation and trick simulation. The PIMC engine calls the Medium-level rule-based card play engine thousands of times per decision — this engine must be fast and stateless, which TypeScript handles for a 36-card, 9-trick game.

### Future Neural Network Path

If a neural network is added for opponent modeling:
- **Training** happens offline in Python (PyTorch/JAX) as a batch job. It is not part of the game server or client.
- **Inference** runs client-side via ONNX.js or TensorFlow.js, loading the trained model file alongside PIMC.
- The server and core architecture do not change. A Python training script would be added to the monorepo as an isolated tool.

This upgrade path does not influence the current tech stack choices.

---

## Database

### PostgreSQL

Persistent storage for:
- User accounts and authentication.
- Game history with per-deal score breakdowns (tricks, contract bonus, premium bonus per player, as specified in `rules.md`).
- Leaderboards and matchmaking ratings.
- Game mode statistics.

### Redis

Ephemeral storage for:
- Matchmaking queue.
- Active game room state (fast reads/writes during gameplay).
- Session management.
- WebSocket connection mapping (which user is connected to which server instance, relevant if scaling to multiple server processes later).

### Local Development

Both PostgreSQL and Redis run in **Docker Compose** from day one. This keeps the development environment consistent and makes the eventual production deployment straightforward.

---

## Repository Structure

### Monorepo: Turborepo + pnpm Workspaces

A monorepo is required because the shared game engine package must be imported by the client, server, and bot without npm publishing or version synchronization. Turborepo adds incremental build caching and parallel task execution on top of pnpm workspaces.

### Package Layout

```
GAME_NAME/
├── apps/
│   ├── web/                # React + Vite — game client SPA
│   └── server/             # Node.js + Socket.IO — multiplayer backend
├── packages/
│   ├── game-engine/        # Rules, scoring, bid validation, trick resolution
│   ├── bot/                # AI subsystems: bidding evaluator, card play, PIMC
│   └── types/              # TypeScript types shared across apps and packages
├── docker-compose.yml      # PostgreSQL + Redis for local development
├── turbo.json              # Turborepo pipeline configuration
├── pnpm-workspace.yaml     # Workspace package definitions
├── package.json            # Root package.json
├── tsconfig.base.json      # Shared TypeScript configuration
└── docs/
    ├── rules.md
    ├── bot-strategy.md
    └── tech-stack.md
```

### Package Responsibilities

| Package | Purpose | Depends On |
|---------|---------|------------|
| `packages/game-engine` | All game rules: dealing, bidding, trump determination, trick resolution, scoring, game modes, tiebreaking, variant flags. Stateless functions that take a game state and return the next state or validate a move. | `packages/types` |
| `packages/bot` | Bidding evaluator (hand strength, discard scoring), rule-based card play engine, PIMC simulation engine, premium bid decision logic. Each difficulty level is a configuration of these subsystems. | `packages/game-engine`, `packages/types` |
| `packages/types` | TypeScript interfaces and types: Card, Suit, Rank, Player, GameState, Bid, Trick, Score, GameMode, Variant, etc. | None |
| `apps/web` | React SPA: game UI, card rendering, animations, lobby, matchmaking UI, bot game setup, score display. Imports `game-engine` for local validation and `bot` for single-player games. | `packages/game-engine`, `packages/bot`, `packages/types` |
| `apps/server` | Node.js + Socket.IO: room management, matchmaking, authoritative game state, hidden information enforcement, persistence to PostgreSQL/Redis. Imports `game-engine` for server-side validation. | `packages/game-engine`, `packages/types` |

### Why This Structure

- **`game-engine` is separate from `bot`** because the game engine is pure rules — it's used by the server for validation and by the bot for simulation. The bot adds AI decision-making on top. Keeping them separate means the server never imports bot code.
- **`types` is its own package** because types are needed everywhere and have no runtime dependencies. This avoids circular imports between `game-engine` and `bot`.
- **`apps/web` imports `bot` directly** because bot games run entirely client-side. The server is not involved in single-player games.

---

## Deployment (Future)

> Deployment is not part of the initial development phase. The game will run locally during development. This section documents the target production architecture.

### Target Infrastructure

- **Game server:** Oracle Cloud free-tier VM (ARM Ampere A1). Node.js + Socket.IO server, PostgreSQL, and Redis run as Docker containers.
- **Web client:** Cloudflare Pages. Static SPA hosting with global CDN.
- **Domain:** To be determined.

### Development → Production Path

1. Develop locally with Docker Compose (PostgreSQL + Redis in containers, Node.js server and Vite dev server running natively).
2. When the game is working end-to-end, containerize the Node.js server with a Dockerfile.
3. Deploy all containers to Oracle Cloud VM via Docker Compose (or Compose + a reverse proxy like Caddy/Traefik for TLS).
4. Deploy the built web client to Cloudflare Pages.
5. Configure Cloudflare DNS to point the API/WebSocket subdomain to the Oracle Cloud VM.

---

## Summary

| Component | Technology | Rationale |
|-----------|-----------|-----------|
| Language | TypeScript | Shared game engine across client, server, and bot. Bot runs client-side in JS. |
| Frontend | React + Vite | Most card game precedent. DOM rendering sufficient for ~30 on-screen cards. |
| Animation | Framer Motion | Declarative layout animations for card movement. Most-used in card game projects. |
| State management | Zustand | Minimal API. One cohesive game state, many subscriber components. Clean WebSocket integration. |
| Backend | Node.js + Socket.IO | Built-in rooms, reconnection. Same language. Card game community standard. |
| iOS | Capacitor (added later) | Wraps web app for App Store. Working WebSockets. Minimal overhead. |
| Bot runtime | Client-side (Web Worker) | As specified in bot-strategy.md. PIMC is lightweight for 36 cards. |
| Database | PostgreSQL + Redis | Persistent game data + ephemeral matchmaking/session state. |
| Package manager | pnpm | Strict dependency isolation. Content-addressable store. Fastest installs. |
| Monorepo | Turborepo + pnpm workspaces | Shared packages with incremental build caching. |
| Containerization | Docker Compose | Consistent local dev environment. Smooth path to production deployment. |
| Hosting (future) | Oracle Cloud VM + Cloudflare Pages | Free tier VM for server. Global CDN for static client. |

---

## Design Notes (For Development)

- **Game engine is stateless:** Functions in `game-engine` take a game state object and return a result (next state, validation outcome, score). They do not hold mutable state. This makes them safe to call from PIMC simulations (thousands of times per decision) and easy to test.
- **Bot difficulty is configuration:** Easy, Medium, and Hard are parameter sets passed to the same underlying subsystems — not three separate codebases. See `bot-strategy.md` for the specific parameters per level.
- **Server never trusts the client:** All game actions are validated server-side using the shared game engine. The client can run the same validation for instant UI feedback, but the server's result is authoritative.
- **Hidden information is server-enforced:** The server emits per-client payloads. A client never receives another player's bid-cards or hand (unless Declared/Revealed). This is not enforced by the client hiding data it has — the data is never sent.
- **Docker Compose for local dev:** PostgreSQL and Redis run in containers. The Node.js server and Vite dev server run natively (not in containers) during development for fast iteration and hot reloading. The Docker Compose file includes only the database services for local dev; the full containerized setup (including the Node.js server) is for production deployment.
