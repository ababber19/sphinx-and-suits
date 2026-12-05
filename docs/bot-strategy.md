# GAME_NAME — Bot / AI Strategy

> This document captures all decisions made during Phase 2: Bot / AI Strategy. It defines how the game's AI opponents work at each difficulty level. All bot implementation must conform to this document.

## Approach Summary

The bot uses a **tiered architecture** with three difficulty levels. Lower tiers use rule-based heuristics. The highest tier adds Perfect Information Monte Carlo (PIMC) sampling for card play decisions.

Bidding and card play are handled by **separate subsystems** at every difficulty level. This mirrors the industry standard for trick-taking card game AI — search methods work well for card play but poorly for bidding, so even the strongest bots use heuristic evaluation for bid selection.

### Why This Approach

| Approach | Verdict | Reasoning |
|----------|---------|-----------|
| Rule-based heuristics | **Used for Easy, Medium, and all bidding** | Simple, fast, no training data. A 20-rule Hearts agent outperformed MCTS in a Carleton College study. Skat's 122-rule engine is competitive with search. The practical ceiling is "strong club player" — more than enough for Easy/Medium. |
| Perfect Information Monte Carlo (PIMC) | **Used for Hard card play** | The dominant trick-taking AI method since 1989. Kermit (University of Alberta) reached expert-level Skat play with 160 samples per decision. Straightforward to implement. Runs client-side. |
| Information Set MCTS (ISMCTS) | **Not used (future upgrade path)** | Theoretically fixes PIMC's strategy fusion problem, but the practical improvement in trick-taking is modest because information is revealed each trick. More complex to implement. Can replace PIMC for card play later if needed. |
| Neural networks | **Not used** | Requires training infrastructure and data. The network improves PIMC sampling — it doesn't replace it — so PIMC must exist first anyway. Overkill for this project's needs. |

---

## Difficulty Levels

### Easy

A casual opponent that plays sensibly but not optimally. Suitable for new players learning the game.

- **Bidding:** Simplified hand evaluation on a random subset of discard options.
- **Card play:** Basic trick-taking rules with occasional suboptimal choices.
- **Premium bids:** Never Declares or Reveals.

### Medium

A competent opponent that uses the full rule set. Suitable for experienced players who want a reasonable challenge.

- **Bidding:** Full hand evaluation across all discard options.
- **Card play:** Complete rule-based play with void management, trump timing, and card tracking.
- **Premium bids:** Declares when hand evaluation gives high confidence.

### Hard

An expert opponent that uses Monte Carlo simulation for card play. Suitable for players seeking the strongest available competition.

- **Bidding:** Full hand evaluation with PIMC-assisted hand strength scoring for top candidate discards.
- **Card play:** PIMC — samples possible opponent hands and picks the move with the best expected outcome across simulations.
- **Premium bids:** Declares or Reveals based on PIMC confidence thresholds.

---

## Bidding Subsystem

### The Optimization Problem

The bot must choose 3 cards to discard from a 12-card hand. The suits of those 3 cards determine the bid (0–9 tricks). The remaining 9 cards form the playing hand. The bot needs to find the discard where the bid value best matches the playing hand's expected trick count.

C(12, 3) = **220 possible discards**. This is small enough to evaluate every option directly — no tree search is needed for the bidding decision itself.

### Discard Evaluation Pipeline

For each of the 220 possible discards:

1. **Compute the bid** from the three discarded cards' suits.
2. **Evaluate the remaining 9-card hand's strength** — estimate how many tricks it can win.
3. **Score the discard** based on how closely the hand strength matches the bid value.
4. **Select the best discard** — the one with the smallest gap between bid and estimated tricks, with tiebreaking that favors stronger hands when the gap is equal.

### Hand Strength Evaluation

The hand evaluator estimates how many tricks a 9-card hand can win. It considers:

- **High cards:** Aces and Kings in any suit are likely trick winners. Queens and Jacks are conditional winners (they win if higher cards in that suit have been discarded or are in the bot's own hand).
- **Trump cards:** Cards in the trump suit are more valuable. High trumps are near-certain winners. Low trumps can win tricks when opponents are void in the led suit.
- **Suit length:** Long suits (4+ cards) allow the bot to lead that suit repeatedly, potentially exhausting opponents' cards in that suit and promoting lower cards to winners.
- **Suit voids:** Having zero cards in a non-trump suit allows trumping when that suit is led.
- **Short suits:** Having exactly one card in a non-trump suit means the bot can void itself in that suit after one trick.

Each factor contributes to a numeric strength score. The evaluator outputs an estimated trick count (a decimal, e.g. 4.7 expected tricks).

#### Difficulty Adjustments

| Level | Discards Evaluated | Evaluator Complexity |
|-------|-------------------|---------------------|
| Easy | ~50 randomly sampled | High cards and trump count only |
| Medium | All 220 | Full heuristic evaluation (all factors above) |
| Hard | All 220, top ~20 candidates refined with PIMC | Full heuristic as initial filter, then PIMC simulation for the best candidates |

#### Hard-Level PIMC Bidding Refinement

After the heuristic evaluator identifies the top ~20 candidate discards, the Hard bot refines their scores:

1. For each candidate, take the resulting 9-card playing hand.
2. Sample ~50 possible distributions of the remaining 24 cards between the two opponents (respecting the constraint that each gets 12 cards, of which 3 will be their bid-cards).
3. For each sample, simulate the 9 tricks using the bot's card-play engine.
4. The candidate's refined score is the average trick count across simulations.
5. Select the candidate whose average trick count best matches its bid value.

### Bid-Card Suit Constraints

Not all bids are reachable from all hands. If a hand contains no clubs, the bot cannot bid 7, 8, or 9. The evaluator naturally handles this — unreachable bids simply have no valid discards and are skipped.

When multiple suit combinations produce the same bid (e.g., bid 5 can come from H+H+S, C+H+D, or C+S+S), the evaluator compares all of them and picks the one that leaves the strongest playing hand.

---

## Card Play Subsystem

### Rule-Based Play (Easy and Medium)

The bot selects a card using an ordered list of heuristic rules. The first matching rule fires. Rules are grouped by game situation.

#### When Leading a Trick

1. **Lead a winner:** If the bot holds a card guaranteed to win (e.g., Ace of trump, or Ace of a non-trump suit when no higher cards remain), lead it to secure the trick.
2. **Lead from long suits:** Lead from the bot's longest non-trump suit to try to exhaust opponents and promote lower cards.
3. **Lead trump to draw:** If the bot holds multiple trumps and wants to strip opponents of theirs, lead a mid-high trump.
4. **Lead low from short suits:** If nothing above applies, lead the lowest card from the bot's shortest non-trump suit to minimize risk.

#### When Following Suit

1. **Play to win cheaply:** If the bot wants this trick (needs more tricks to meet bid), play the lowest card that beats all currently played cards.
2. **Play to lose safely:** If the bot doesn't want this trick (already at or near bid), play the lowest card in the led suit.
3. **Play high to block:** If an opponent is close to making their bid, consider playing a higher card to try to win the trick and deny it to them.

#### When Unable to Follow Suit

1. **Trump to win:** If the bot needs more tricks and no trump has been played (or the bot holds a higher trump), play a low trump to win.
2. **Discard a low card from a weak suit:** If the bot doesn't need the trick, discard the lowest card from the suit the bot cares least about.
3. **Avoid overtrumping unnecessarily:** If another player has already trumped and the bot doesn't need the trick, discard rather than waste a trump.

#### Trick Counting and Adaptation

The bot tracks how many tricks it has won versus its bid target:

- **Ahead of bid:** Shift to defensive play — try to lose tricks by playing low.
- **On target:** Play conservatively — win only when confident, avoid risky plays.
- **Behind bid:** Shift to aggressive play — lead strong cards, trump when possible.

#### Opponent Modeling (Medium and Hard)

The bot tracks observable information:

- **Void tracking:** When an opponent fails to follow suit, record that they have no cards in that suit. This constrains future inferences about their hand.
- **Bid inference:** If a player Declared or Revealed, the bot knows their bid target and can play to block them (e.g., take tricks to push them off-bid).
- **Trick counting:** Track each opponent's trick count versus the total. If an opponent is at their bid target early, they will try to lose — the bot can exploit this.

#### Difficulty Adjustments for Card Play

| Behavior | Easy | Medium |
|----------|------|--------|
| Void tracking | No | Yes |
| Opponent bid awareness | Ignores opponents' bids | Actively blocks opponents near their bid |
| Trick count adaptation | Rough (ahead/behind) | Precise (adjusts strategy per trick) |
| Card counting | None | Tracks high cards played per suit |
| Suboptimal play injection | ~15% of decisions are randomly downgraded | None |

### PIMC Card Play (Hard)

At each decision point during trick play, the Hard bot:

1. **Determine legal moves.** List all cards the bot can legally play.
2. **If only one legal move exists,** play it immediately (no search needed).
3. **Sample possible worlds.** Generate ~100–200 random distributions of unseen cards among opponents, consistent with:
   - Cards the bot has seen played.
   - Known voids (opponents who failed to follow a suit).
   - Declared/Revealed bid-cards and hands.
   - Each opponent receives the correct number of remaining cards.
4. **For each world, evaluate each legal move.** Play the candidate move, then simulate the remaining tricks using the rule-based card play engine for all players (including the bot itself in future tricks within the simulation).
5. **Score each move.** For each candidate move, compute its average outcome across all sampled worlds. The outcome metric is: how close does the bot finish to its bid target? Exact match = best score. Each trick of deviation reduces the score.
6. **Select the move** with the best average score.

#### PIMC Parameters

| Parameter | Value | Notes |
|-----------|-------|-------|
| Samples per decision | 100–200 | Tunable. Kermit used 160 for expert Skat. |
| Simulation policy | Rule-based (Medium-level) | The simulation uses the Medium bot's rules for all players. |
| Time budget | 1–2 seconds | Upper bound per decision. Reduce samples if needed to stay within budget. |
| Early termination | Yes | If one move dominates after 50+ samples (wins in >80% of worlds), stop early. |

#### Why PIMC Over ISMCTS

PIMC was chosen over ISMCTS for the initial implementation because:

- Kermit demonstrated expert-level Skat play with PIMC alone.
- PIMC is structurally simpler — it's "sample worlds, solve each, vote" rather than maintaining a persistent search tree with UCB1 selection.
- The strategy fusion problem (PIMC's theoretical weakness) is mitigated in trick-taking games because information is steadily revealed each trick.
- ISMCTS remains a viable upgrade path if PIMC proves insufficient.

---

## Premium Bid Subsystem

The bot decides whether to Declare, Reveal, or Pass during the premium bid round.

### Decision Logic

After the bot has selected its bid-cards and playing hand:

1. **Compute bid confidence** — how certain the bot is that it will make its bid.
   - Easy: Does not compute. Always passes.
   - Medium/Hard: Based on the hand evaluator's estimated trick count vs. bid value. If the estimate is very close to the bid (within a threshold), confidence is high.

2. **Evaluate risk/reward:**
   - Declaring gives +30 if the bot succeeds, but gives each opponent +30 if the bot fails.
   - Revealing gives +60 if the bot succeeds, but gives each opponent +60 if the bot fails. It also reveals the bot's entire hand, letting opponents play optimally against it.
   - The bot should only Declare/Reveal when the expected value is positive — meaning the confidence of success must be high enough to justify the risk.

3. **Consider game state:**
   - If the bot is trailing in score, it may be more willing to take risks (lower confidence threshold for Declaring/Revealing).
   - If the bot is leading, it should be conservative (higher threshold).
   - If an opponent has already Declared, the bot should only Reveal if its own confidence is very high (since Reveal overcalls Declare).

### Confidence Thresholds

| Action | Medium Threshold | Hard Threshold |
|--------|-----------------|----------------|
| Declare | Estimated tricks within ±0.3 of bid AND hand has clear winners for bid count | PIMC simulation shows ≥75% success rate |
| Reveal | Not used | PIMC simulation shows ≥90% success rate |

Hard-level PIMC confidence for premium bids: run ~100 simulations with the bot's hand revealed (opponents can see it). If the bot still makes its bid in ≥75% of simulations, Declare. If ≥90%, consider Reveal.

---

## Trump Awareness

Trump suit changes each deal based on how many players fulfilled their contract in the previous deal. The bot incorporates trump into all evaluations:

- **Hand evaluation:** Trump cards are weighted more heavily. High trumps (Ace, King of trump) are near-certain winners.
- **Bidding:** When trump is known, the bot factors it into hand strength. When it's the first deal (no trump), hand evaluation emphasizes high cards across suits rather than trump strength.
- **Card play:** The rule-based engine and PIMC simulations both use the current trump suit for trick resolution.

---

## Runtime and Deployment

- **Execution environment:** Client-side. The bot runs entirely in the player's browser or on their device. No server-side computation needed for bot games.
- **Language:** Same as the game client (to be decided in Phase 3: Tech Stack). PIMC is CPU-bound but lightweight for a 36-card, 9-trick game — JavaScript is fast enough, with WASM as an option if more performance is needed.
- **Think time:** Easy and Medium are effectively instant (<50ms). Hard targets 1–2 seconds per decision, with early termination when a move clearly dominates.
- **No training data or ML infrastructure required** at any difficulty level.

---

## Future Upgrade Paths

These are not part of the initial build. They are documented here as known options if the bot needs to be stronger in the future.

| Upgrade | What It Does | When to Consider |
|---------|-------------|-----------------|
| ISMCTS for card play | Replaces PIMC with Information Set MCTS, fixing the strategy fusion problem | If Hard bot's card play has noticeable blind spots in late-game situations |
| Neural network opponent modeling | Train a network to predict opponent card distributions from play history, improving PIMC sampling | If Hard bot plays well in general but misjudges what opponents are holding |
| Self-play tuning | Use self-play between bots to tune heuristic weights and PIMC parameters | If the hand evaluator's weights need optimization beyond manual tuning |
| Personality variants | Different bots with different play styles (aggressive, defensive, tricky) using the same engine with different parameter weights | If players want variety beyond difficulty levels |

---

## Design Notes (For Development)

- **Modularity:** The bidding evaluator, card play engine, and premium bid logic should be separate modules. Each difficulty level configures which modules to use and with what parameters.
- **Shared simulation engine:** The PIMC card play engine reuses the Medium-level rule-based engine for its simulations. The rule-based engine must be fast and stateless (given a game state, return a move) so it can be called thousands of times per PIMC decision.
- **Deterministic seeding:** For testing and debugging, the bot should accept a random seed that makes all its decisions reproducible.
- **Difficulty as configuration:** The three levels should be data-driven configurations of the same underlying engine, not three separate codebases. Easy/Medium/Hard differ in which evaluator to use, how many discards to consider, whether to run PIMC, and what thresholds to apply.
- **Testability:** Each subsystem (hand evaluator, rule-based play, PIMC) should be independently testable with known game states and expected outputs.
