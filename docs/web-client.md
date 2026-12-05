# GAME_NAME — Phase 8: Web Client Implementation

> Implementation guide for the React game UI. Covers all technical decisions, architecture, and build order for getting a playable single-player game in the browser.

## Goal

Build a fully playable game in the browser where one person manually controls all 3 players via debug mode. No bots, no server, no multiplayer. The game engine (`packages/game-engine`) and types (`packages/types`) are complete and tested — this phase wires them to a visual UI.

## Technical Decisions

### Card Art: Adrian Kennard CC0 SVGs

Vendored directly into the project as static assets (`src/assets/cards/`). No npm dependency.

| Option | License | Format | Verdict |
|--------|---------|--------|---------|
| Adrian Kennard (me.uk/cards) | **CC0 (public domain)** | Individual SVGs | **Selected** |
| David Bellot / svg-cards | LGPL-2.1 | SVG sprite sheet | Considered — copyleft license adds legal grey area for commercial use |
| `@letele/playing-cards` | CC0 | React components | Considered — v0.1.0, zero downloads, fragile dependency |
| `react-playing-card-set` | CC0 | React components | Considered — same art, same fragility concern |
| Cardmeister | Unlicense | Web Component | Rejected — Web Components + React + Motion animation = friction |

**Why vendor instead of npm?** The npm packages wrapping this art are unmaintained (v0.1.0, near-zero downloads). Vendoring ~50 SVG files gives us full control, no breaking updates, and an identical swap path — replace the SVG folder, nothing else changes.

**What we need:** 36 card faces (ranks 6–A, 4 suits) + 1 card back. Standard 52-card sets include all of these.

### Animation: Motion (formerly Framer Motion)

Already in the project dependencies (installed in Phase 4). Import from `motion/react`.

| Feature | Use Case |
|---------|----------|
| `layoutId` | Cards moving between hand → trick area → collected pile. Each card gets a stable ID (`card-${suit}-${rank}`). Motion animates the DOM transition automatically. |
| `LayoutGroup` | Wraps the game table so all card movements are coordinated across containers. |
| `AnimatePresence` | Wraps the trick area — played cards animate in, collected tricks animate out. |
| `variants` + `custom` | Dealing animation — staggered delay per card index so cards appear one by one. |
| `rotateY` | Card flip — 3D transform from 0° to 180° with two layers (face/back) swapping visibility at the midpoint. Standard CSS 3D transform, Motion orchestrates the timing. |

### State Management: Zustand

Already in the project dependencies. Single store wrapping the game engine.

```
gameStore = {
  // Full game state (used by engine + debug mode)
  gameState: GameState | null

  // View-projected state (what the UI renders in normal mode)
  playerView: PlayerView | null

  // Debug
  debugMode: boolean
  controlledPlayer: PlayerId

  // Actions
  startGame(config: GameConfig): void
  dispatch(action: PlayerAction): void
  beginRound(): void
  finishRound(): void
  switchPlayer(playerId: PlayerId): void
  toggleDebugMode(): void
}
```

**How dispatch works:** Calls `applyAction(gameState, action)` from the game engine. On success, stores the new `gameState` and recomputes `playerView` via `toPlayerView(gameState, controlledPlayer)`. On failure, the action is rejected (no state change).

**Component subscriptions:** Components use narrow selectors (`useGameStore(s => s.playerView?.hand)`) to subscribe to only the data they need, minimizing re-renders during animations.

### CSS: CSS Modules

Vite supports CSS Modules natively — no configuration needed. Each component gets a co-located `.module.css` file.

| Option | Verdict | Reasoning |
|--------|---------|-----------|
| CSS Modules | **Selected** | Scoped class names. Full CSS power for transforms, keyframes, pseudo-elements. No dependency. Vite-native. |
| Tailwind | Considered | Fast for generic UI, awkward for per-card transforms, fan angles, animation keyframes. Can be added later for lobby/settings if wanted. |
| Vanilla CSS | Considered | No scoping — class name collisions become a problem as component count grows. |
| CSS-in-JS (styled-components, etc.) | Rejected | Runtime overhead during animations. Extra dependency for no benefit over CSS Modules. |

### Layout: CSS Grid

The game table uses CSS Grid with named areas. No absolute positioning.

```
grid layout:
  "opponent-left  .           opponent-right"
  ".              trick-area  .             "
  ".              player      .             "
```

- **Opponent zones** (top-left, top-right): name label, card backs in a compact row, score.
- **Trick area** (center): cards played to the current trick, arranged in a triangle matching player positions.
- **Player zone** (bottom-center): interactive hand, name, score, action buttons (bid confirm, premium call, etc.).
- **Debug panel**: fixed sidebar or bottom drawer, outside the grid. Toggle visibility.

### Routing: None

No React Router. The game is one screen — game phase drives what's rendered via conditional logic in `App.tsx` or `GameTable.tsx`. Phases like `lobby`, `bidding`, `playing`, `scoring` each show different UI overlays or interaction modes, but the table layout stays constant. If separate pages are needed later (login, lobby browser for multiplayer), a router is added then.

### Hand Rendering: Overlapping Row

Cards in a flex container with negative margins so they overlap horizontally. 12 cards fit comfortably this way.

- **Selection:** Clicked cards shift upward (`translateY`) to indicate selection.
- **Legal moves:** During trick play, playable cards are highlighted; unplayable cards are dimmed.
- **Hover:** Slight raise on hover to preview which card you're about to click.
- **Fan arc (future):** Cards rotated around a focal point in a semicircle. Looks great but adds hit-area complexity. Can be added later without changing the component API — only the CSS/transform math changes.

## Debug Mode

The primary testing tool. Enabled by default during development.

### Initial Features

- **Full visibility:** All 3 hands rendered face-up, bypassing `toPlayerView`.
- **Player switcher:** Click Player 0 / 1 / 2 to control that player. The active player's hand becomes interactive; others are view-only.
- **State readout:** Current phase, turn index, trump suit, premium bid state, scores.
- **Manual phase advancement:** "Continue" button for scoring pause (where the engine waits for the caller to advance).
- **Action log:** Running list of actions taken (player X bid 5, player Y played Ah, etc.).

### Future Enhancements (Incremental)

- Replay/undo last action.
- Save/load game state snapshots.
- Random bot toggle (replace one or more players with random legal moves).

## File Structure

```
apps/web/src/
├── components/
│   ├── Card.tsx              # Single card face/back, maps Card type → SVG
│   ├── Card.module.css
│   ├── Hand.tsx              # Row of cards, handles selection + legal move highlighting
│   ├── Hand.module.css
│   ├── GameTable.tsx         # Main CSS Grid layout, phase-conditional rendering
│   ├── GameTable.module.css
│   ├── TrickArea.tsx         # Center trick display, AnimatePresence wrapper
│   ├── TrickArea.module.css
│   ├── PlayerZone.tsx        # Player/opponent zone (name, hand, score)
│   ├── PlayerZone.module.css
│   ├── BiddingPanel.tsx      # Bid card selection UI + bid value display + confirm
│   ├── BiddingPanel.module.css
│   ├── PremiumBidPanel.tsx   # Declare / Reveal / Pass buttons
│   ├── PremiumBidPanel.module.css
│   ├── ScoringOverlay.tsx    # Round results overlay with Continue button
│   ├── ScoringOverlay.module.css
│   ├── DebugPanel.tsx        # Debug mode controls + state readout
│   └── DebugPanel.module.css
├── store/
│   └── gameStore.ts          # Zustand store wrapping the game engine
├── assets/
│   └── cards/                # Vendored SVG card art (36 faces + 1 back)
├── styles/
│   ├── variables.css         # CSS custom properties (dark + gold palette)
│   └── global.css            # Reset, base typography, body background
├── App.tsx                   # Root component, game initialization
└── main.tsx                  # Vite entry point
```

## Visual Direction

**Palette:** Dark background (deep charcoal `#1a1a2e` or similar), gold/amber accents (`#d4a853`) for active states, highlights, and borders. Muted secondary text. The feeling is rich and enigmatic — not literal Egyptian, more the mood of hidden knowledge.

**Typography:** Clean sans-serif. System font stack initially (`-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`). A custom font can be added later for branding.

**Card table:** The game area has a subtle dark gradient or texture to distinguish it from the UI chrome. No literal green felt — that clashes with the dark + gold direction.

**Cards:** Standard card art for now (Kennard SVGs). Card backs could be themed later (sphinx motif, gold pattern). Cards have a subtle shadow and rounded corners via the wrapper component.

CSS custom properties in `variables.css` establish the palette from the start:

```css
:root {
  --bg-primary: #1a1a2e;
  --bg-secondary: #16213e;
  --bg-surface: #0f3460;
  --accent-gold: #d4a853;
  --accent-gold-dim: #a07830;
  --text-primary: #e8e8e8;
  --text-secondary: #8888a0;
  --card-shadow: 0 2px 8px rgba(0, 0, 0, 0.4);
  --card-radius: 8px;
}
```

## Build Order

Each step produces something visible and testable before the next begins.

### Step 1: Card Component + Assets

- Download and vendor the CC0 SVG card art into `src/assets/cards/`.
- Build `Card.tsx`: takes a `Card` type (from `packages/types`), renders the matching SVG. Props for `faceDown`, `selected`, `dimmed`, `onClick`. Size controlled by the parent container.
- Build `Card.module.css`: base card styling (shadow, border-radius, transitions for selected/dimmed states, hover effect).
- **Testable:** Render a grid of all 36 cards to verify every SVG loads and maps correctly.

### Step 2: Hand Component

- Build `Hand.tsx`: renders an array of `Card` components in an overlapping row. Handles card click events. Props for `cards`, `selectedCards`, `legalCards`, `onCardClick`, `faceDown`.
- Build `Hand.module.css`: negative-margin overlap, selected card translateY, dimmed state for illegal moves, hover raise.
- **Testable:** Render a hand of 12 cards, click to select/deselect, see visual feedback.

### Step 3: Zustand Store

- Build `gameStore.ts`: initialize a game, dispatch actions, begin/finish rounds, debug mode state.
- Wire `toPlayerView` to recompute on every state change.
- **Testable:** Call store actions from the browser console, verify state transitions.

### Step 4: Game Table Layout

- Build `GameTable.tsx` with CSS Grid. Three `PlayerZone` components positioned in the grid.
- Build `PlayerZone.tsx`: renders a `Hand` (face-up or face-down), player name, and score.
- Build the basic `DebugPanel.tsx`: player switcher, phase readout, action log.
- Connect everything to the Zustand store.
- **Testable:** See all 3 hands dealt face-up, the debug panel shows game state.

### Step 5: Bidding Phase

- Build `BiddingPanel.tsx`: shows during `"bidding"` phase for the active player. Displays the running bid value as cards are selected. Confirm button enabled when exactly 3 cards are selected.
- Wire card selection in `Hand.tsx` to toggle selected state during bidding.
- Dispatch `selectBidCards` action on confirm.
- In debug mode, switch players to bid for each one.
- **Testable:** Select 3 bid cards for all 3 players, see the game advance to premium bidding.

### Step 6: Premium Bidding Phase

- Build `PremiumBidPanel.tsx`: shows during `"premiumBidding"` phase. Buttons for the valid calls (from `validPremiumCalls` in `PlayerView`). Disables invalid options.
- Dispatch `makePremiumCall` action on button click.
- **Testable:** All 3 players make premium calls, game advances to playing.

### Step 7: Trick Play Phase

- Build `TrickArea.tsx`: displays cards played to the current trick, positioned to match player positions.
- Wire `Hand.tsx` to highlight legal moves (from `legalMoves` in `PlayerView`) and dispatch `playCard` on click.
- Show trick winner briefly before clearing for the next trick.
- **Testable:** Play through all 9 tricks manually.

### Step 8: Scoring Phase

- Build `ScoringOverlay.tsx`: displays round results (tricks won, bid success/failure, bonuses, total scores). "Continue" button to advance.
- Wire `finishRound` and `checkGameEnd` calls.
- Handle game-over state (show final scores, option to start a new game).
- **Testable:** Complete full games (multiple rounds) and see scoring work end-to-end.

### Step 9: Animations

Added after all phases are functional — animation is a layer on top, not interleaved with logic.

- Dealing animation: cards stagger from deck position to hands.
- Card play animation: `layoutId`-based movement from hand to trick area.
- Trick collection: winning cards slide to the winner's zone.
- Card flip: 3D `rotateY` for bid reveal during scoring.
- Phase transitions: fade/slide for overlay panels.
- **Testable:** All existing manual testing still works, now with smooth transitions.

### Step 10: Polish + Random Bot

- Add a "random bot" toggle in debug mode — replaces one or more players with a bot that picks random legal moves. No dependency on `packages/bot`.
- Refine the visual palette, card sizing, responsive behavior.
- Add a game setup screen (pick game mode, number of rounds).
- **Testable:** Watch a full game play out with random bots.

## Dependencies on Other Phases

- **Phase 5 (Types) and Phase 6 (Game Engine):** Complete. All types and engine functions are available.
- **Phase 7 (Bots):** Not required. Debug mode and random bots replace the need for the bot engine during this phase. When the bot package is reviewed and tested, it plugs into the store's bot integration with no UI changes.
- **Phase 9 (Server):** Not required. The game runs entirely client-side. When the server is built, the Zustand store gains a WebSocket transport mode — the store API stays the same, only the backing data source changes.
