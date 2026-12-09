# Bot V2 — How It Works

A top-down walkthrough of every calculation the v2 bot makes, from entry point to final card choice.

---

## 1. Entry Point — `bot.ts`

`chooseActionV2(view, config)` is called each time the bot needs to act.

1. Resolves scoring constants (defaults + any overrides from config).
2. Builds a `BotObservation` from the `PlayerView` — a flat snapshot of everything the bot can see.
3. Dispatches to the right handler based on game phase:
   - **Bidding** → `selectBidCardsV2`
   - **Premium Bidding** → `makePremiumCallV2`
   - **Playing** → `playCardV2`

---

## 2. Observation — What the Bot Sees

`buildObservation(view)` extracts a snapshot from the hidden-info-filtered `PlayerView`. Key fields:

| Field | Source |
|---|---|
| `myHand` | The 12 cards (bidding) or 9 cards (playing) in hand |
| `trump` | Current trump suit (determined from bid success count) |
| `myBid` / `myBidCards` | The bot's bid value and the 3 cards it discarded |
| `myTricksWon` / `tricksRemaining` | Progress toward the bid |
| `knownVoids` | Per-opponent: suits they're known to be void in (inferred from not following suit) |
| `cardsPlayed` | Every card played so far (completed tricks + current trick) |
| `cardsRemaining` | Per-opponent card count |
| `opponentBids` | Known opponent bids (from Declare/Reveal) + their tricks won |
| `opponentRevealedHands` | Full opponent hands (from Reveal only) |
| `opponentBidCards` | Exposed bid-cards (from Declare/Reveal) |
| `premiumBid` | Who holds the premium bid and what type |
| `currentTrick` | Cards played in the current trick so far |

---

## 3. Bidding — `bid-selector.ts`

**Goal:** Pick the best 3 cards to discard.

**Method:** Brute-force all C(12,3) = 220 possible 3-card discards.

For each candidate discard:
1. Compute the bid value from the 3 cards (sum of suit values: D=0, S=1, H=2, C=3).
2. Build a hypothetical observation with the remaining 9 cards and that bid.
3. Call `scoreHand()` → returns `pMatch` (probability of exactly matching the bid).
4. Keep the discard with the highest `pMatch`.

The bot optimizes for *making its contract*, not for the highest or lowest bid.

---

## 4. Premium Bidding — `premium-evaluator.ts`

**Currently a stub — always passes.**

The skeleton is in place: it calls `scoreHand()` on the current hand, and there are config thresholds (`declareConfidenceThreshold: 0.75`, `revealConfidenceThreshold: 0.90`) ready to be compared against plan confidence. The `evaluatePremiumDecision` function just returns `"pass"`.

---

## 5. Card Play — `card-selector.ts`

**Goal:** Pick the best card to play from the legal moves.

**Method:** Score every legal move with `scoreMove()`, pick the highest.

---

## 6. The Scoring Engine — `move-scorer.ts`

This is the brain. Two functions:

### `scoreHand(observation, config, profile, constants)`

Used during **bidding** (called 220×) and **premium evaluation** (called 1×).

Steps:
1. Compute `need = bid - tricksWon` (tricks still needed).
2. Build the `ScoringContext` — the card-location probability model (see §8).
3. Compute **pTry** for every card — P(card wins if I try to win with it).
4. Compute **pForced** for every card — P(card wins even if I try to lose it).
5. Run **assignWinnersLosers** — search all 2^9 = 512 subsets to find which cards to designate as winners vs losers, maximizing P(exactly `need` wins).
6. Return `pMatch` as the score.

### `scoreMove(card, observation, config, constants)`

Used during **card play** (called once per legal move).

Steps:
1. Determine the **profile** — if the bot holds a premium bid and `useProfileSwitch` is on, opponents are modeled as more aggressive (DECLARED or REVEALED profile). Otherwise NEUTRAL.
2. Build `ctxNow` (card still in hand) and `ctxNext` (card removed, added to played).
3. Compute pTry and pForced for the **remaining** cards (after playing this one).
4. Compute two futures:
   - **Vwin** = `assignWinnersLosers(rest, need-1, ...)` — P(match bid if I win this trick)
   - **Vlose** = `assignWinnersLosers(rest, need, ...)` — P(match bid if I lose this trick)
5. Compute **pNow** = P(I actually win this trick) via `estimateTrickOutcome`.
6. Final score: **pMatchBid = pNow × Vwin + (1 - pNow) × Vlose**

The card with the highest `pMatchBid` is played.

---

## 7. The Card-Location Model — `context.ts`

**Goal:** For every unseen card, estimate the probability it's in each opponent's hand vs face-down in the bid pile.

### What gets removed from the pool
- Bot's own hand
- Bot's own bid cards
- All cards already played
- Exposed opponent bid cards (from Declare/Reveal)

### What remains (`out` array)
Every card that could be in an opponent's hand or face-down. This includes revealed-hand cards (they get pinned to p=1 for that opponent).

### Initial probability weights

For each uncertain card `u` and opponent `X`:
- **Hand weight** `w[X]` = `cardsRemaining[X] / eligible[X].size` — uniform within eligible cards (excludes suits in known voids).
- **Dead weight** `wD` = `nDead × bias / biasSum` — how likely this card is face-down.

Where `bias` is the **suit discard bias × rank discard bias** for that card.

Probabilities: `p[X][u] = w[X] / (w[0] + w[1] + wD)`, same for `pDead`.

### Suit discard bias

A combinatoric model answering: "given the opponent's bid total, how likely is each suit to appear in their 3 bid-cards?"

Built from all 4^3 = 64 ordered suit-value triples. For bid=3, Diamonds (value 0) appear in more triples than Clubs (value 3), so a Diamond card is more likely to be a bid-card.

When opponent bids are unknown, uses a prior: `priorBid = (9 - myBid) / 2`.

### Rank discard bias

A tunable lookup (`RANK_DISCARD_BIAS`):
```
A: 0.70, K: 0.70  — unlikely to be discarded (high value)
Q: 1.00            — neutral
J: 1.25, 10: 1.25, 9: 1.25  — more likely to be discarded
8: 1.00            — neutral
7: 0.90, 6: 0.90  — slightly less likely
```

### Iterative Proportional Fitting (IPF)

After initial weights, the column sums (total probability mass per opponent) won't match the known hand sizes. IPF alternates:
1. Scale each opponent column so it sums to their known card count.
2. Scale the dead column to sum to `nDead`.
3. Renormalize each row so it sums to 1.
4. Repeat until max error < 0.01 (up to 100 iterations).

### Trick desire `q[X]`

How much opponent X wants to win the next trick:
- **Known bid:** `q = need / tricksRemaining`, clamped to [0.05, 0.95]. If busted (need < 0 or need > remaining), `q = 0.60`.
- **Unknown bid:** `q = (priorBid - won) / remaining`, clamped to tighter [0.20, 0.60].

---

## 8. Mathematical Primitives — `primitives.ts`

### `poissonBinomialDP(probs)`

Computes P(exactly k successes) for k = 0..n, given n independent events with individual probabilities. The foundation of all probability calculations. Used to:
- Compute how many cards of a suit an opponent holds
- Compute P(exactly `need` trick wins) in assignWinnersLosers

### `stay(ctx, X, card, t, cache)`

P(opponent X still holds card `u` after `t` more rounds of its suit). Models suit depletion — if X holds k+1 cards of the suit and t rounds pass, the specific card survives with probability max(0, k+1-t)/(k+1).

### `voidThen(ctx, X, suit, t, cache)`

P(opponent X has no cards of suit after `t` more rounds). X is void iff they hold ≤ t cards of the suit.

### `hasTrump(ctx, X)`

P(opponent X holds at least one trump). Computed as 1 - product of (1 - p[X][u]) for each trump card u in `out`.

### `want(ctx, X, card, q, constants)`

P(opponent X plays card `u` to beat ours). Higher for top outstanding cards via `HONOUR_BOOST`. Formula: `min(WANT_MAX, q × (1 + HONOUR_BOOST / (1 + k)))` where k = number of higher cards of that suit still out.

### `pWin(ctx, card, t, qv, cache, knownVoids, constants)`

**The core primitive.** P(card `c` wins a trick led at timing `t`).

Two factors multiplied together:

1. **notOutranked:** For each higher card in the suit, compute the probability no opponent plays it. Per higher card `u` and opponent X:
   - `play = want + (1 - want) × noLower` — X plays u either willingly, or because they have nothing lower.
   - `beta = sum over X of: p[X][u] × stay(X, u, t) × play`
   - `notOutranked *= (1 - beta)`

2. **notRuffed** (side suits in trump deals only): For each opponent, the chance they're void in the led suit and ruff with trump.
   - `notRuffed *= (1 - voidThen × hasTrump × q[X])`

Returns: `win = notOutranked × notRuffed`, plus `dry` (the portion where both opponents are void — needed for pForced).

---

## 9. Card Evaluation — `card-evaluator.ts`

### `computePTry(hand, ctx, profile, cache)`

For each card, P(it wins a trick if the bot tries to win with it).

**Two-pass algorithm:**

**Pass 1 — Quick winners:** Each card at its natural timing position (highest in suit plays first). Establishes baseline win rates and identifies which suits have strong entries.

**Pass 2 — Best timing + ruff route:** For each card:
- Scan timing t from `a` to `a+b` (a = higher cards in suit I hold, b = lower cards).
- Compute `pWin(t) × entry^cost` where `cost = max(0, t - free)`. The entry penalty represents the difficulty of getting the lead to play this card at a later timing.
- `entry = min(ENTRY_MAX, ENTRY_BASE + ENTRY_PER_WINNER × otherQuickSum)` — more winners in other suits = easier to get back on lead.
- **Ruff route** (trump cards only): `max(0, min(1, E - iLow)) × RUFF_SUCCESS`. E is the total ruff opportunity across side suits, iLow is 0 for the lowest trump.
- Final pTry = max(bestLed, ruff).

### `computePForced(hand, ctx, profile, pTryMap, cache)`

For each card, P(it wins even if the bot tries to lose it).

Differs from pTry in three ways:
1. **Minimizes** over the timing range instead of maximizing.
2. Uses the **dry** component of pWin — the "both opponents void" case only forces a win if stuck on lead (controlled by `profile.endplay`).
3. **Duck chance:** `noDuck` = chance I never get to play this card under a higher one that an opponent leads. Each higher card gives `b+1` rounds to catch it, modulated by `profile.underplayRate`.

Formula: `pForced = min(pTry, noDuck × minBase)` where `minBase = (win - dry) + dry × endplay`.

### `assignWinnersLosers(cards, need, pTry, pForced, useDualProbability)`

Finds the assignment of cards to "try to win" vs "try to lose" that maximizes P(exactly `need` wins).

**Full search** (useDualProbability=true): Enumerates all 2^n subsets (n ≤ 9 → ≤ 512). For each subset W:
- Cards in W use their pTry value.
- Cards not in W use their pForced value.
- Run `poissonBinomialDP` → get P(exactly need successes).
- Keep the subset that maximizes this probability. Ties broken by |W| closest to need.

**Baseline** (useDualProbability=false): Uses pTry for all cards, all designated winners. Single poissonBinomialDP call.

---

## 10. Trick Outcome Estimation — `trick-outcome.ts`

`estimateTrickOutcome(card, currentTrick, ...)` — P(bot wins this trick) if it plays this card *right now*.

Three cases by position in the trick:

### Leading (0 cards down)
Uses `pWin(card, timing=0)` — the same primitive from §8.

### Second to play (1 card down)
- If our card beats the lead: `pWin = 1 - beatBy(thirdPlayer, ourCard)`.
- If not: `pWin = 0`.

### Third to play (2 cards down)
Deterministic — builds the full 3-card trick and calls `getTrickWinner`.

### `beatBy(ctx, X, cur, ledSuit, q, ...)`

P(opponent X beats the current winning card `cur`):
- **In-suit:** Finds all higher cards of the led suit. For each, models whether X plays it (willingly via `want`, or forced because they have nothing lower). Also considers ruffing if void + has trump.
- **Trump on table:** Only an overruff (void in led suit + higher trump) can beat it.

---

## 11. Profiles — Modeling Opponent Aggressiveness

Three profiles control how the bot models opponent behavior:

| Profile | qTry | qLose | endplay | underplayRate | When used |
|---|---|---|---|---|---|
| **NEUTRAL** | null (use ctx.q) | null (use ctx.q) | 0.30 | 0.30 | Default — opponents play normally |
| **DECLARED** | 0.85 | 0.15 | 0.50 | 0.15 | Bot has Declared — opponents try hard to block |
| **REVEALED** | 1.00 | 0.00 | 0.80 | 0.05 | Bot has Revealed — opponents play perfectly against it |

- `qTry`: how hard opponents try to win tricks (overrides ctx.q during pTry computation)
- `qLose`: how hard opponents try to win tricks when we're trying to lose (overrides ctx.q during pForced)
- `endplay`: probability of being stuck on lead when both opponents are void
- `underplayRate`: probability an opponent leads a card we can duck under

---

## 12. Tunable Constants — `constants.ts`

Grouped by subsystem:

**Card location model:**
- `rankDiscardBias` — per-rank likelihood of being a bid-card
- `qMin/qMax` (0.05/0.95) — bounds for known-bid trick desire
- `qUnknownMin/qUnknownMax` (0.20/0.60) — bounds for unknown-bid trick desire
- `qBust` (0.60) — desire when opponent has busted their contract

**pTry computation:**
- `honourBoost` (1.0) — extra willingness for top cards in a suit
- `wantMax` (0.95) — cap on opponent willingness
- `entryBase/entryPerWinner/entryMax` (0.35/0.20/0.90) — cost of getting the lead
- `ruffChances` ([1.2, 0.6, 0.2, 0]) — ruff opportunity by side-suit length
- `ruffSuitNorm` (4) — normalization for ruff calculation
- `ruffSuccess` (0.85) — probability ruff actually works

**Card classification:**
- `guaranteedWinT` (0.85) — pForced above this = guaranteed win
- `guaranteedLossT` (0.15) — pTry below this = guaranteed loss

**Premium (unused currently):**
- `declareSamples` (20), `weightFloor` (0.05)

**Dead bid:**
- `deadBidThreshold` (1e-6) — below this, all moves are equally hopeless

---

## 13. What's NOT Implemented Yet

1. **Premium bid decision logic** — always passes. The skeleton, thresholds, and profile system are ready.
2. **Disruption scoring** — `pDisruptPremium` always returns null. The idea: when an opponent has declared/revealed, factor in P(my play causes them to miss their bid). The final score would be `pMatchBid + W2 × pDisruptPremium`.
3. **Dead bid fallback** — when all cards score below `DEAD_BID_THRESHOLD` (contract is hopeless), re-score by expected trick points instead. Mentioned in comments but not implemented.
4. **Known opponent bid integration during bidding** — during the bidding phase, opponent bids are always unknown (they haven't bid yet), so the prior estimate `(9 - myBid) / 2` is always used. Declared/Revealed bids from opponents only matter during play.
