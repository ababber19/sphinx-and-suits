# Scoring Function Design Prompt

You are helping design the scoring function for a Ninety-Nine trick-taking card game bot (v2). The outline is complete — all top-level files exist with signatures and routing. The scoring function is the last major design decision. Its internals determine how good the bot is.

## Context — Read These Files First

Read these documents to understand the game and the bot architecture:

1. `docs/rules.md` — Game rules (36-card deck, 3 players, 9 tricks, bid encoding, trump, premium bids, scoring)
2. `docs/bot-card-play-logic.md` — The v2 bot design document. Plan-based model, pWin per card, blocking, premium decisions
3. `docs/bot-v2-implementation-plan.md` — The implementation plan. Read the **Addendum** at the bottom — it supersedes the original scoring sections with the revised architecture

## Context — Read These Files

Read the v2 bot outline to understand the code structure:

- `packages/bot/src/v2/types.ts` — All v2 types (Plan, PlanCard, ScoredMove, BotConfigV2, BotDecisionV2)
- `packages/bot/src/v2/bot.ts` — Entry point dispatcher (routes by phase to bid-selector, premium-evaluator, card-selector)
- `packages/bot/src/v2/bid-selector.ts` — Evaluates 220 discards, calls `scoreHand` for each
- `packages/bot/src/v2/premium-evaluator.ts` — Calls `scoreHand`, decides declare/reveal/pass
- `packages/bot/src/v2/card-selector.ts` — Calls `scoreMove` for each legal move, picks highest
- `packages/bot/src/v2/move-scorer.ts` — **This is what you're designing.** Signatures exist, internals are TBD

Also read the existing game engine and v1 bot code for reference:

- `packages/types/src/` — Shared type definitions
- `packages/game-engine/src/` — Game engine functions the bot can use
- `packages/bot/src/types.ts` — v1 BotObservation type (used by v2)
- `packages/bot/src/observation.ts` — Builds BotObservation from PlayerView

## What Exists

The bot outline is complete. Every phase handler calls the scorer and picks the best option:

- **Bidding:** `bid-selector.ts` generates 220 discards. For each, constructs a hypothetical `BotObservation` with the remaining 9-card hand and bid value, calls `scoreHand(observation, config)`. Picks the discard with the highest score.
- **Premium bidding:** `premium-evaluator.ts` calls `scoreHand(observation, config)` on the current hand. Uses the score/plan to decide declare/reveal/pass. Decision logic TBD.
- **Playing:** `card-selector.ts` calls `scoreMove(card, observation, config)` for each legal move. Picks the highest-scoring card.

All phase handlers take `(observation: BotObservation, config: BotConfigV2)` for consistency and future extensibility.

## What You're Designing

`move-scorer.ts` exports two functions:

### `scoreHand(observation, config) → { score: number, plan: Plan }`

Evaluates a hand's strength relative to its bid. Called during bidding (per discard candidate) and premium bidding (current hand).

The observation contains: `myHand` (the cards), `myBid` (the target), `trump`, `cardsPlayed` (empty during bidding), `knownVoids`, `cardsRemaining`, `opponentBids`, `premiumBid`, `cumulativeScores`.

### `scoreMove(card, observation, config) → { scoredMove: ScoredMove, plan: Plan }`

Evaluates playing a specific card in the current trick. Called during the playing phase for each legal move.

For each move, the scorer should:
1. Estimate whether playing this card wins or loses the current trick
2. From the resulting state (updated hand, updated tricks won, updated cards played), recompute pWin for remaining cards — not reuse stale pre-computed values
3. Score the resulting position: how likely are we to exactly match our bid from here?
4. If a premium bid is active, factor in disruption via `W2 * P(premium bidder misses)`
5. Build a Plan as a byproduct for eval/debug

### Scoring formula

```
score = pMatchBid + W2 × pDisruptPremium
```

Where W2 = 0 (no premium), `config.declareW2` (opponent declared), or `config.revealW2` (opponent revealed).

## Key Design Constraints

- **No simulation/PIMC.** Everything is heuristic. PIMC is a future addition for Hard mode.
- **No RNG.** The bot is deterministic. Ties broken deterministically.
- **Stateless.** The plan is rebuilt fresh each call. No state carried between calls.
- **The scoring function is a black box.** Different implementations can be swapped in and benchmarked. This enables difficulty tiers and A/B testing via the eval framework.

## The Design Question

How should `scoreHand` and `scoreMove` compute their scores?

## Your Job

For this, you and I will work together on creating a new markdown document that is fully self-contained. This will be provided to the web ui version of Claude, and will be responsible for telling it to complete a deep research on how other similar games (trick based games, or even this game if solutions are out there) have approached this problem, and what has the best results. That will help us decide how we approach this problem in our game.
