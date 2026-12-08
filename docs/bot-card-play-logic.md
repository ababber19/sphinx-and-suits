# Bot Card Play Logic v2 — Plan-Based Decision System

> Reference for the bot's card play logic. Replaces the v1 if-then priority cascade with a unified plan-based model. This document should be detailed enough for another LLM to convert directly to code.

## Overview

The bot operates on a **plan-based model**:

1. **Before play:** Classify each card by its win probability, build a plan (which cards to win with, which to lose), bid accordingly.
2. **Each trick:** Score every legal move by how it affects the probability of exactly matching the bid. Play the highest-scoring move.
3. **After each trick:** Update probabilities with new information, adapt the plan if reality diverged from expectations.

Every decision — leading, following, trumping, discarding — runs through the same scoring function. There are no separate rule cascades per situation.

---

## Plan Construction

The plan is built during bid selection and carried into play. It is the bridge between bidding and card play.

### What the Plan Contains

```
Plan {
  bid: number                        // the bid value (0-9)
  cards: Array<{
    card: Card
    classification: "guaranteed_win" | "planned_win" | "planned_loss" | "guaranteed_loss"
    pWin: number                     // probability of this card winning a trick, 0.0 to 1.0
  }>
}
```

At any point during play, derived values:
- `tricksWon`: how many tricks the bot has won so far
- `winsNeeded`: `bid - tricksWon` (how many more wins needed)
- `winsRemaining`: count of remaining cards classified as `guaranteed_win` or `planned_win`

### Card Classification

Each card is classified based on its `pWin` value:

| Classification | pWin Range | Meaning |
|---|---|---|
| `guaranteed_win` | ~0.9–1.0 | Near-certain to win a trick |
| `planned_win` | ~0.5–0.9 | Expected to contribute to bid; some risk |
| `planned_loss` | ~0.1–0.5 | Expected to lose; some risk of accidentally winning |
| `guaranteed_loss` | ~0.0–0.1 | Near-certain to lose |

The exact thresholds are tunable. The classification boundaries are not hard rules — they're labels for readability. The `pWin` value is what drives decisions.

### What Determines pWin

A card's probability of winning depends on these factors. The exact computation is an implementation detail — the computer can calculate this more rigorously than heuristic weights. What matters is the inputs:

**Rank relative to remaining cards in the suit.** The highest remaining card in a suit has a higher pWin. As higher cards are played throughout the game, lower cards' pWin increases.

**Trump vs non-trump.** Trump cards have inherently higher pWin because they beat all non-trump cards. High trumps (Ace, King) are near-certain winners.

**Suit length (how many cards the bot holds in that suit).** More cards in a suit means opponents hold fewer, making them more likely to follow suit rather than being void. This protects non-trump high cards from being ruffed.

**Cover cards.** Lower cards in the same suit as a mid-rank card can be "spent" following under higher opponent cards, promoting the mid-rank card to top of suit.

> Example: Q-7-6 of hearts. The 7 and 6 can follow under opponents' Ace and King. After both are played, the Queen is the highest remaining heart — a guaranteed winner. With Q-6 (only one cover card), the Queen is less certain.

**Trump holdings and stripping.** If the bot holds enough high trumps (e.g., 4-5 of the top trumps), it can lead trump to strip opponents of theirs. After stripping, non-trump Aces become guaranteed winners because opponents can no longer ruff.

> With 9 cards per suit in the deck and 3 players, holding 5 high trumps guarantees stripping all opponent trump. Holding 4 makes it extremely likely.

**Void suits.** Having zero cards in a non-trump suit creates a ruffing opportunity — low trumps gain pWin as planned wins via ruffing when that suit is led.

**Non-trump Aces.** An Ace of a non-trump suit is NOT a guaranteed winner if opponents might be void and can ruff. However, it approaches guaranteed if:
- The bot holds many cards in that suit (opponents are less likely to be void)
- The bot can strip opponent trumps first (eliminating the ruff threat)
- It's a no-trump deal (no ruffing is possible)

**No-trump deal (first deal).** All suits are valued equally. No trump bonuses apply. No ruffing is possible. High cards (Aces, Kings) are the primary trick winners. pWin for Aces approaches 1.0.

### How the Plan Feeds Bidding

Bid selection evaluates all 220 possible 3-card discards. For each discard:

1. Compute the bid value from the 3 discarded cards' suits.
2. For the remaining 9-card hand, compute each card's pWin.
3. Sum the pWin values to get the expected trick count.
4. Score the discard: highest P(winning exactly `bid` tricks). The closer the expected trick count is to the bid value, the better the score.

The discard with the highest score is selected. The resulting 9-card hand and its classifications become the plan.

> Uncertain cards (pWin near 0.5) are naturally handled — their fractional probability contributes to the expected trick count, pulling the sum toward or away from each possible bid value.

---

## Per-Trick Card Selection

### The Scoring Function

This is the single decision function used for every card play — leading, following suit, can't follow suit. No separate rule cascades.

**When no opponent has declared or revealed:**

```
score(move) = P(I exactly match my bid | I play this move)
```

**When an opponent has declared or revealed:**

```
score(move) = W1 × P(I exactly match my bid | this move)
              + W2 × P(premium bidder misses their bid | this move)
```

Where:
- **Reveal:** W2 is high (60 points at stake per opponent)
- **Declare:** W2 is moderate (30 points at stake per opponent)
- W1 and W2 are fixed by premium type, not adjusted by game score
- Only one opponent can hold a premium bid per deal (Reveal overcalls Declare)
- Exact W1/W2 values are tunable thresholds, set experimentally

**When no opponent has declared/revealed,** the formula collapses to just `P(I match my bid | this move)` — pure self-optimization.

For each legal move, compute the score. Play the move with the highest score.

### How the Plan Informs Move Selection

The scoring function is the final arbiter, but the plan provides structure for evaluating each move. The following describes how the plan applies in each game situation.

#### Leading (Playing First)

The bot chooses from all cards in hand. The plan guides the choice:

- **If guaranteed winners remain and more wins are needed:** Lead a guaranteed winner. Among multiple guaranteed winners, pick the one with the lowest future pWin — it's the least useful to save for later. Prefer non-trump guaranteed winners over trump ones (preserve trump for ruffing/stripping opportunities).
- **If on track and planned losses need to be shed:** Lead a high-risk planned loss early — a card like a 10 that might accidentally win if held too long.
- **If uncertain cards remain and more information would help:** Hold them. Lead guaranteed wins or guaranteed losses instead.

Ultimately, the scoring function (`P(match bid | this lead)`) determines the choice. The above are heuristic guidelines that the probability engine should reflect.

#### Following Suit (Have Cards in the Led Suit)

The bot must play a card in the led suit. The plan determines which one:

**Winning this trick (plan says win here):**
- Play the card **planned to win with** in this suit, not necessarily the cheapest winner.
- Example: Hold A♥ and 8♥. Opponents play 6 and 7. The 8♥ is a planned loss. Play the A♥ — preserve the 8♥ as a planned loss for later.
- If multiple planned winners can win (e.g., Q♥ and A♥, opponent plays 10): play the one with the **lower future pWin**. Save the more reliable winner for later.

**Losing this trick (plan says lose here):**
- Shed the **highest-risk planned loss** — the card in the led suit most likely to accidentally win a future trick.
- Example: Hold 10♥ and 7♥, both planned losses. The 10♥ is riskier — shed it now under a known winner. Keep the 7♥ (safe loss).

**Can't beat the current trick winner but want the trick:**
- Play lowest card in suit (minimize waste). The plan will need to adapt — this may become a lost planned win.

#### Can't Follow Suit (Void in the Led Suit)

The bot has no cards in the led suit. Options: trump in or discard from another suit.

**On track, need this trick per plan:**
- Trump in. The scoring function determines which trump — typically the lowest that wins, but a higher trump might score better if winning this trick lets the bot lead next and execute the plan more effectively.

**On track, don't need this trick:**
- Discard. Choose the card that best serves the plan:
  - Shed a high-risk planned loss from another suit (a 10 or J that might accidentally win)
  - Thin a suit toward creating a void (enabling future ruffing)
  - The scoring function picks whichever discard maximizes P(match bid)

**Behind plan (lost a planned win, need to compensate):**
- Trump in to win, making up for the lost trick. Use whatever trump maximizes P(match bid) — often a low trump (a planned loss being repurposed), but could be a higher trump if the position demands it.

**Ahead of plan (won a planned loss, need to compensate):**
- Discard a card originally **planned to win** from another suit. That win is no longer needed, and shedding it removes the risk of winning an extra unwanted trick.

### Edge Cases

**Only 1 legal card:** Play it immediately. No scoring needed.

**Last trick:** Only one card remains. Play it. No decision.

**All remaining cards are trump:** Classification and scoring work the same — just no non-trump considerations. Lead/follow decisions are within trump only.

**Opponent has Revealed (hand is visible):** The probability engine has perfect information about one opponent's cards. This dramatically improves pWin calculations — the bot knows exactly what that opponent holds and can factor it into every move's score.

---

## Plan Adaptation

After every trick, the plan updates:

### Step 1: Update Probabilities

New information is available after each trick:
- **Cards played** are removed from the unknown pool
- **Void detection:** if an opponent failed to follow suit, they have zero cards in that suit — this constrains what they can hold
- **Declared/Revealed information:** if an opponent declared or revealed this deal, their bid and/or hand is known
- Each remaining card's pWin is recomputed with the new information

### Step 2: Check Plan Alignment

Compare actual tricks won to expected wins at this point in the plan.

- **On track:** `tricksWon` matches the plan's expectation. Continue executing.
- **Behind plan (lost a planned win):** A trick the bot expected to win was lost. Compensation needed — the most borderline planned loss (the one with pWin closest to 0.5) shifts to `planned_win`.
- **Ahead of plan (won a planned loss):** A trick the bot expected to lose was won. Compensation needed — the most borderline planned win (pWin closest to 0.5) shifts to `planned_loss`.

### Step 3: Re-evaluate Execution Order

With updated probabilities, the optimal sequence of remaining plays may change. Recalculate which cards should be played early vs held.

### Adaptation Example

**Setup:** Bid 5. Plan has 5 planned wins (A♠, K♠, Q♥, A♦, 9♣ via ruff) and 4 planned losses (10♥, 8♦, 7♣, 6♣).

**Trick 3:** Opponent ruffs the bot's A♦. A planned win is lost. Bot has won 2 tricks but planned to have 3 by now.

**Adaptation:**
1. All pWin values update (A♦ is gone, opponent is known void in diamonds, etc.)
2. Bot is behind plan by 1. The most borderline planned loss is 10♥ (highest pWin among losses).
3. 10♥ shifts from `planned_loss` to `planned_win`.
4. New plan: win with A♠, K♠, Q♥, 9♣ ruff, and 10♥. Remaining plays adjust to maximize the chance of winning with 10♥.

---

## Blocking (Premium Bid Opponents)

Blocking only applies when an opponent has **declared or revealed** their bid. Hidden-bid opponents are not actively blocked (this is deferred to future work).

### When Blocking Activates

If any opponent holds a premium bid (Declare or Reveal), every card play uses the weighted scoring function:

```
score(move) = W1 × P(I match my bid | this move)
              + W2 × P(premium bidder misses their bid | this move)
```

This applies to **all situations** — leading, following suit, can't follow suit. The bot doesn't need separate blocking rules. The scoring function naturally selects moves that disrupt the premium bidder when doing so doesn't overly harm the bot's own chances.

### Weight Guidelines

| Premium Type | W2 Priority | Rationale |
|---|---|---|
| Reveal | High — prioritize blocking even at some cost to own bid | 60 points to each opponent if the revealer fails; a massive swing |
| Declare | Moderate — block while keeping own match chance high | 30 points to each opponent; still significant but less extreme |

The exact W1/W2 values are tunable. The key design intent:
- For **Reveal:** the bot should be willing to sacrifice some probability of matching its own bid to increase the chance the revealer misses. The 60-point reward for blocking is worth more than most bid-match bonuses.
- For **Declare:** the bot should prefer moves that disrupt the declarer, but not at heavy cost to its own bid. The 30-point reward is valuable but not worth tanking your own contract.

### How Blocking Manifests in Play

The scoring function handles this automatically, but concretely, blocking looks like:
- **Leading a suit the premium bidder is weak in** (if known from Reveal)
- **Winning a trick the premium bidder needs** by playing higher
- **Forcing the premium bidder to win tricks they don't want** by ducking strategically
- **Trumping a trick the premium bidder expected to win** in a non-trump suit

The bot doesn't need explicit "blocking rules" — the weighted score naturally produces these behaviors because moves that hurt the premium bidder's chances score higher via the W2 term.

---

## Premium Bid Decision (Declare / Reveal)

After bid selection and plan construction, before play begins, the bot decides whether to declare, reveal, or pass.

### Decision Flow

```
1. Compute confidence = P(I match my bid) with normal opponent play
2. Compute confidence_exposed:
   - For Declare: P(I match my bid) assuming opponents know my bid
     and play to maximally disrupt me
   - For Reveal: P(I match my bid) assuming opponents know my bid
     AND my full hand, and play to maximally disrupt me
3. Compare confidence_exposed against thresholds
```

**Decision:**
- `confidence_exposed(reveal)` >= Reveal threshold → **Reveal**
- `confidence_exposed(declare)` >= Declare threshold → **Declare**
- Otherwise → **Pass**

The Reveal threshold is higher than the Declare threshold because:
- Opponents see the full hand (much more disruption potential than just the bid)
- The reward is higher (60 vs 30) but the penalty is equally severe

### What Makes a Good Declare/Reveal Candidate

A plan with mostly **guaranteed wins and guaranteed losses** (few borderline cards) is hard to disrupt even with perfect information. This translates to a small gap between `confidence` and `confidence_exposed` — the premium bid is relatively safe.

A plan with many **uncertain cards** (pWin near 0.5) is vulnerable to informed opponents. The gap will be large — the premium bid is risky.

### Computing confidence_exposed

This is an implementation detail. Options:
- **Simulation:** Run games where opponent policy accounts for the revealed information and actively tries to disrupt the bot. Count the fraction where the bot matches its bid.
- **Heuristic:** Assess how many borderline cards the plan has. Fewer borderline cards → higher confidence_exposed.

### Thresholds

Thresholds are tunable, set experimentally, and start at reasonable initial values. They will be adjusted through playtesting.

---

## Difficulty Tiers

The plan-based model is the comprehensive logic. Each difficulty uses a subset:

### Easy v2

- **Plan construction:** Simplified probability (card classification based on rank and trump status, without full simulation or detailed suit-length analysis)
- **Per-trick scoring:** Follows the plan's classification heuristically — plays planned winners to win, sheds planned losses to lose — without computing full P(match bid) for every legal move
- **Adaptation:** Simplified — swaps borderline cards when plan breaks, but doesn't recompute full probabilities
- **Blocking:** Disabled (W2 = 0 always)
- **Premium bids:** Never declares or reveals
- **Intentional imperfection:** A tunable rate (~15%) where the bot replaces the plan-based choice with a random legal play

### Medium

- **Plan construction:** Full probability calculation using heuristic evaluation (all factors: rank, trump, suit length, cover cards, voids)
- **Per-trick scoring:** Full scoring function with heuristic P(match bid) estimation
- **Adaptation:** Full — recomputes probabilities after each trick, swaps borderline cards
- **Blocking:** Active when opponent has declared/revealed (weighted formula)
- **Premium bids:** Declares when confidence_exposed exceeds threshold (heuristic estimation). Never reveals.

### Hard (For Reference — Not the Focus of This Document)

- **Plan construction:** Full evaluation, top candidates refined with PIMC simulation
- **Per-trick scoring:** PIMC — samples opponent hands, simulates remaining tricks, averages outcomes
- **Adaptation:** Full, with PIMC-refined probability updates
- **Blocking:** Active with PIMC-computed disruption probabilities
- **Premium bids:** Declares and Reveals based on PIMC confidence thresholds

---

## Deferred / Future Work

| Feature | Description |
|---|---|
| Trick ordering strategy | Leading with planned losses to bait opponents into spending high cards, making mid-tier winners safer later |
| Blocking hidden-bid opponents | Inferring opponent bids from play patterns and actively disrupting even without a Declare/Reveal |
| Score-based weight shifting | Adjusting W1/W2 blocking weights based on current game score (trailing → more aggressive blocking) |
| Advanced trump sequencing | Specifically ordering trump leads to strip opponents before cashing non-trump winners |
