# Eval Constants Reference

All configurable parameters for the v2 bot, settable per-seat via eval config files.

## Config File Format

```json
{
  "gameCount": 100,
  "seed": 42,
  "seats": [
    { "type": "random" },
    {
      "type": "v2",
      "botConfig": {
        "scoringConstants": {
          "qUnknownMin": 0.10,
          "qUnknownMax": 0.50
        }
      }
    },
    { "type": "v2" }
  ]
}
```

Run with: `pnpm eval --config path/to/config.json`

---

## Bot Config (`botConfig`)

Top-level decision parameters on `BotConfigV2`.

| Parameter | Default | Description |
|-----------|---------|-------------|
| `discardSampleSize` | 220 | Number of 3-card discard combos to evaluate (220 = all C(12,3)) |
| `useDualProbability` | true | Use pTry/pForced dual assignment search vs pTry-only baseline |
| `useProfileSwitch` | true | Switch to DECLARED/REVEALED profile when bot holds premium |
| `declareConfidenceThreshold` | 0.75 | Minimum confidence to declare premium (unused — premium evaluator is a stub) |
| `revealConfidenceThreshold` | 0.90 | Minimum confidence to reveal premium (unused — premium evaluator is a stub) |
| `declareW2` | 0.5 | Disruption weight for declared premium (unused — disruption scoring is deferred) |
| `revealW2` | 1.0 | Disruption weight for revealed premium (unused — disruption scoring is deferred) |

---

## Scoring Constants (`botConfig.scoringConstants`)

Low-level scoring engine parameters. Only override what you want to change; the rest use defaults.

### Opponent Desire (q)

Controls how the bot models each opponent's desire to win the next trick. Higher q means the opponent plays more aggressively to win, which makes it harder for the bot to win (lowers both pTry and pForced).

| Constant | Default | Description |
|----------|---------|-------------|
| `qUnknownMin` | 0.20 | Floor clamp on computed desire-to-win when opponent bid is unknown |
| `qUnknownMax` | 0.60 | Ceiling clamp on computed desire-to-win when opponent bid is unknown |
| `qMin` | 0.05 | Floor clamp for desire-to-win when opponent bid is known (unused — requires premium, which never fires) |
| `qMax` | 0.95 | Ceiling clamp for desire-to-win when opponent bid is known (unused — requires premium, which never fires) |
| `qBust` | 0.60 | Desire-to-win for an opponent who has busted their bid (unused — requires known bid via premium) |

The unknown-bid path computes `desire = (priorBid - tricksWon) / tricksRemaining`, then clamps to `[qUnknownMin, qUnknownMax]`. The prior bid formula `(9 - myBid) / 2` is hardcoded and not configurable.

### Opponent Behavior Modeling

| Constant | Default | Description |
|----------|---------|-------------|
| `honourBoost` | 1.0 | Makes opponents more willing to play their top outstanding card in a suit. Applied in `want()`: `q * (1 + honourBoost / (1 + k))` where k = number of cards ranked above. Highest effect when the card is the top card in its suit (k=0). |
| `wantMax` | 0.95 | Ceiling on `want()` output — caps the probability that an opponent plays a specific card to beat the bot |

### Entry & Ruff Probabilities

Controls the bot's pTry estimates for gaining the lead and winning via ruff.

| Constant | Default | Description |
|----------|---------|-------------|
| `entryBase` | 0.35 | Baseline probability the bot can gain the lead to play a card |
| `entryPerWinner` | 0.20 | Additional entry probability per quick winner in other suits |
| `entryMax` | 0.90 | Maximum entry probability cap |
| `ruffChances` | [1.2, 0.6, 0.2, 0] | Ruff opportunity multiplier by number of cards the bot holds in a side suit (fewer cards = more ruff chances) |
| `ruffSuitNorm` | 4 | Normalizer for suit-length ruff calculation |
| `ruffSuccess` | 0.85 | Probability the bot's own ruff attempt wins the trick (used in pTry, not pForced) |

### Classification Thresholds (labels only)

These control card classification labels in the plan output. They do not affect any score or decision — they are purely for analysis in the CSV data.

| Constant | Default | Description |
|----------|---------|-------------|
| `guaranteedWinT` | 0.85 | pForced above this labels the card "guaranteed_win" |
| `guaranteedLossT` | 0.15 | pTry below this labels the card "guaranteed_loss" |

### Card-Location Model

| Constant | Default | Description |
|----------|---------|-------------|
| `rankDiscardBias` | see below | Per-rank multiplier on the probability that an unseen card is among opponents' face-down bid cards (not in their hand). Higher bias = bot believes that rank is more likely to have been discarded as a bid card. |

Default `rankDiscardBias`:
```
A: 0.70, K: 0.70  (bot assumes these are less likely to be bid cards — probably in hand)
Q: 1.00            (neutral)
J: 1.25, 10: 1.25, 9: 1.25  (bot assumes these are more likely to be bid cards)
8: 1.00            (neutral)
7: 0.90, 6: 0.90  (bot assumes these are slightly less likely to be bid cards)
```

### Unused / Deferred Constants

These are defined in `ScoringConstants` but have no effect in the current code.

| Constant | Default | Why unused |
|----------|---------|------------|
| `declareSamples` | 20 | Premium evaluator is a stub (always passes) |
| `weightFloor` | 0.05 | No code references it outside the type definition |
| `deadBidThreshold` | 1e-6 | Dead-bid fallback logic is deferred to the caller, which doesn't implement it |

### Adversary Profiles

Each profile models how opponents behave toward the bot. The `neutral` profile is used by default. The `declared` and `revealed` profiles only activate when the bot itself holds a premium bid — which never happens since the premium evaluator is a stub.

| Profile | qTry | qLose | endplay | underplayRate |
|---------|------|-------|---------|---------------|
| `neutral` | null | null | 0.30 | 0.30 |
| `declared` | 0.85 | 0.15 | 0.50 | 0.15 |
| `revealed` | 1.00 | 0.00 | 0.80 | 0.05 |

- **qTry**: Override for opponent desire-to-win when computing pTry (null = use `ctx.q` from game state)
- **qLose**: Override for opponent desire-to-win when computing pForced (null = use `ctx.q` from game state)
- **endplay**: Probability the bot gets stuck on lead when trying to lose (1.0 for trump suit always). Used in pForced: higher = more forced wins.
- **underplayRate**: Per-round probability an opponent plays a higher card the bot could duck under. Used in pForced: higher = more ducking opportunities = lower pForced.

Override a profile:
```json
{
  "scoringConstants": {
    "neutral": { "qTry": null, "qLose": null, "endplay": 0.40, "underplayRate": 0.25 }
  }
}
```

---

## Key Constants for the Underbidding Problem

The bot underbids because pForced is too low — it underestimates how often it wins tricks it's trying to lose (thinks ~2%, actual ~18%).

The most impactful constants to experiment with:

1. **`qUnknownMin` / `qUnknownMax`** — **Lower** these to make opponents less aggressive. When opponents try less hard to win, the bot's cards win more often by default, raising pForced. Setting both to the same value pins q there, which tests whether q-level matters (but also kills in-play adjustment, so treat it as a screening test).
2. **`neutral.endplay`** — Raising from 0.30 means the bot expects to get stuck on lead more often when trying to lose, directly raising pForced for non-trump cards.
3. **`neutral.underplayRate`** — Lowering from 0.30 reduces the bot's ducking opportunities, raising pForced (fewer chances to play under a higher card).
4. **`honourBoost`** — Raising makes opponents more willing to play their top cards. This has a mixed effect: opponents beating the bot's cards lowers pForced, but also clears out high cards that could otherwise force wins later.

**Not configurable but likely important:** The prior bid formula `(9 - myBid) / 2` is hardcoded in `context.ts`. This is the bot's assumption about average opponent bids and feeds into both the card-location model and the q calculation. Making this configurable would allow testing whether the bid estimate itself drives the underbidding.
