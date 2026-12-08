# Scoring Function Internals: Complete Algorithms

Step-by-step algorithms for `scoreHand`, `scoreMove` and their helpers in `move-scorer.ts`.

---

## A. Before you implement

### A.1 Status of this design

- **Source.** Built from the sketch summary in your prompt, `rules.md` and `bot-research.md`. The original sketch conversation was not in the uploads, so where the summary was silent I designed the missing step and say so.
- **What was run.** Sections B and 1–7, plus the profile evaluation that section 9 uses, were run in a throwaway Python prototype to confirm that every step is computable and the outputs are sane. The example numbers in this document come from that prototype. Section 8 and the premium-holder branch of section 7 (step 5) were not run.
- **What was not done.** No constant is calibrated. None comes from a published source; the research found no Ninety-Nine data. Each is a starting value to be tuned from self-play logs (section F.2).

### A.2 Observation fields the design needs that `BotObservation` lacks

| Field | Why | If you don't add it |
|---|---|---|
| `myBidCards: Card[]` (the bot's own 3 discards) | During bidding `myBid` is null, so `scoreHand` has no other way to know the bid being evaluated. In every phase these 3 cards are known to be out of play; without them the bot counts 27 unknown cards, not 24. | No fallback. Required. |
| `currentTrick` | Already planned in your prompt. | Required. |
| `tricksWonBy: Map<PlayerId, number>` | Public information. Needed to estimate how much an opponent with a hidden bid still wants tricks. | Fallback: split `9 − tricksRemaining − myTricksWon` equally between the two opponents. |
| `opponentBidCards: Map<PlayerId, Card[] \| null>` | Under the rules a Declare or Reveal turns the three bid-cards face up, so those exact cards are known to be out of play. `opponentBids` only gives the number. | Fallback: treat them as unknown bid-cards. |

`highCardsOut` is not used. The design works from the full set of cards that are still out, which contains the same information.

Seat order is not needed as a field: with one card on the table the third player is the opponent who has not played.

### A.3 Calls I made that are yours to confirm

These are priority choices, not derivations. Each is isolated to one line of one section.

1. **`scoreHand.score` is P(match) only.** No trick-point or expected-points term. Your prompt describes it as "how well a 9-card hand can hit a specific bid".
2. **`scoreMove.score = pMatchBid + w2 · pDisruptPremium`.** The config calls `declareW2`/`revealW2` "blocking weights", so I read them as the coefficient on the disruption term with weight 1 on `pMatchBid`.
3. **`pDisruptPremium` is the absolute P(premium holder fails | this card)**, not the drop from a baseline. The baseline is the same for every card in one decision, so the ranking is identical.
4. **No rule for a dead bid.** When every legal move has `pMatchBid = 0`, the score is `w2 · pDisruptPremium` or 0 for all moves. Whether the bot should then take trick points, spoil opponents, or influence next deal's trump is a priority I have not chosen for you.
5. **`scoreHand` takes an optional third argument `profile`** (section B.3). `decidePremium` needs it.

---

## B. Shared primitives

Every numbered section below uses these.

### B.1 Context and card-location model

A context describes the deal from the point of view of one seat whose hand is being evaluated. For the bot's own hand the seat is the bot. In section 8 the seat is the premium holder.

```
Context {
  hand:   Card[]                 // the evaluated seat's cards
  opps:   [PlayerId, PlayerId]   // the other two seats
  trump:  Suit | null
  out:    Card[]                 // every card that may still be in an opponent hand or face down
  p:      Map<PlayerId, Map<Card, number>>   // p[X][u] = P(card u is in X's hand)
  pDead:  Map<Card, number>                  // P(card u is a face-down bid-card)
  q:      Map<PlayerId, number>              // trick desire per opponent (B.2)
}
```

```
buildContext(hand, opps, knownHands, knownDead, nCards, knownVoids, trump, cardsPlayed):

  out   = ALL_36 − hand − cardsPlayed − knownDead
  nDead = 9 − |knownDead|                       // bid-cards whose identity is unknown
  free  = out − ⋃ knownHands[X]                 // cards whose location is uncertain

  for X in opps without a known hand:
      E[X] = { u ∈ free : suit(u) ∉ knownVoids[X] }

  bias(u) = SUIT_DISCARD_BIAS[suit(u)] · RANK_DISCARD_BIAS[rank(u)]
  G       = Σ_{u ∈ free} bias(u)

  for u in out:
      if u ∈ knownHands[X] for some X:
          p[X][u] = 1;  p[other][u] = 0;  pDead[u] = 0
      else:
          for X in opps:
              w[X] = (X has a known hand or u ∉ E[X]) ? 0 : nCards[X] / |E[X]|
          wD  = nDead · bias(u) / G
          tot = wD + w[X1] + w[X2]
          if tot == 0:  pDead[u] = 1; p[X][u] = 0       // nowhere else it can be
          else:         p[X][u] = w[X] / tot;  pDead[u] = wD / tot
```

Inputs for the bot's own context: `myHand`, `myBidCards`, `cardsPlayed`, `cardsRemaining`, `knownVoids`, `opponentRevealedHands`, `opponentBidCards`, `trump`.
`knownDead = myBidCards ∪ exposed opponent bid-cards`. `knownHands[X] = opponentRevealedHands[X] − cardsPlayed`. `nCards = cardsRemaining`.

Check: at bidding with no voids, `out` has 24 cards, `w[X] = 9/24` for each opponent and `wD ≈ 6/24` scaled by the card's bias.

Each card's location is then treated as an independent draw with these probabilities. This replaces the hypergeometric in the sketch, because voids, reveals and discard bias make the cards unequal. Section F.1 gives the size of the error.

### B.2 Opponent trick desire `q` and `want`

`q[X]` is the probability that opponent X wants any given remaining trick. This is the sketch's `q`.

```
R = tricksRemaining                        // tricks not yet completed; 9 at bidding

if opponentBids[X] != null:
    need = bid − tricksWon
    q[X] = (need < 0 or need > R) ? Q_BUST : clamp(need / R, Q_MIN, Q_MAX)
else:
    won  = tricksWonBy[X]  ??  (9 − R − myTricksWon) / 2
    q[X] = clamp((PRIOR_BID − won) / R, Q_UNKNOWN_MIN, Q_UNKNOWN_MAX)
```

`want` is the probability that X chooses to play a specific card `u` that would beat mine. It is higher than `q` for a suit's top cards, because a player's planned winners are their high cards.

```
want(ctx, X, u, q):
    k = number of cards in ctx.out of suit(u) ranked above u
    return min(WANT_MAX, q · (1 + HONOUR_BOOST / (1 + k)))
```

### B.3 Adversary profiles

A profile says how the two opponents behave toward the evaluated seat.

| Profile | Used when | qTry | qLose | ENDPLAY | UNDERPLAY_RATE |
|---|---|---|---|---|---|
| `NEUTRAL` | The seat's bid is hidden | `q[X]` | `q[X]` | 0.30 | 0.30 |
| `DECLARED` | The seat's bid is public (Declare) | 0.85 | 0.15 | 0.50 | 0.15 |
| `REVEALED` | The seat's bid and hand are public (Reveal) | 1.00 | 0.00 | 0.80 | 0.05 |

- `qTry` replaces `q[X]` when computing whether the seat can win a card it wants to win (opponents contest).
- `qLose` replaces `q[X]` when computing whether the seat is forced to win a card it wants to lose (opponents duck).
- `qvec(ctx, profile, kind)` returns `{X: profile.qTry or qLose}`, or `ctx.q` unchanged for `NEUTRAL`.

The bot uses `DECLARED` or `REVEALED` for its own hand when it holds, or is considering, that premium bid. It uses them for the premium holder's hand in section 8.

### B.4 Suit-round quantities

`t` always means: the number of further rounds of this suit that will have been played before the card in question is played. Cards already played this deal are not counted in `t`; they are already missing from `out`.

```
suitOut(ctx, s) = cards in ctx.out of suit s

heldCountPmf(ctx, X, cards) = poissonBinomialDP([ ctx.p[X][v] for v in cards ])     // section 4

stay(ctx, X, u, t):                      // P(X still holds u after t more rounds of its suit | X holds u now)
    if t == 0: return 1
    pmf = heldCountPmf(ctx, X, suitOut(ctx, suit(u)) − {u})
    return Σ_k pmf[k] · max(0, k + 1 − t) / (k + 1)

voidThen(ctx, X, s, t):                  // P(X has no card of suit s after t more rounds)
    if s ∈ knownVoids[X]: return 1
    pmf = heldCountPmf(ctx, X, suitOut(ctx, s))
    return Σ_{k ≤ t} pmf[k]

hasTrump(ctx, X):
    if ctx.trump == null: return 0
    return 1 − Π_{u ∈ suitOut(ctx, trump)} (1 − ctx.p[X][u])
```

`stay` is the concrete form of the sketch's constant `d`. It is not a free constant. It assumes each opponent sheds a uniformly random card of the suit each round, so an opponent holding `k+1` cards of the suit still has a given one after `t` rounds with probability `(k+1−t)/(k+1)`. Short holdings are exhausted automatically.

Cache `stay` and `voidThen` per `(X, suit, t)`; they are reused heavily.

### B.5 `pWin`: the one event everything is built on

```
pWin(ctx, c, t, qv) → { win, dry }
```

`win` = P(card `c` wins a trick in which its suit is led, played after `t` more rounds of that suit).
`dry` = the part of `win` in which both opponents have run out of the suit.

```
s      = suit(c)
higher = cards in suitOut(ctx, s) ranked above c
lower  = cards in suitOut(ctx, s) ranked below c

for X in opps:
    noLower[X] = Π_{l ∈ lower} (1 − ctx.p[X][l] · stay(ctx, X, l, t))     // X cannot duck under c

notOutranked = 1
for u in higher:
    β = 0
    for X in opps:
        w    = want(ctx, X, u, qv[X])
        play = w + (1 − w) · noLower[X]            // plays u by choice, or because forced
        β   += ctx.p[X][u] · stay(ctx, X, u, t) · play
    notOutranked *= 1 − min(1, β)

side = (ctx.trump != null and s != ctx.trump)
notRuffed = 1;  ruffFree = 1;  exhausted = 1
for X in opps:
    v = voidThen(ctx, X, s, t)
    exhausted *= v
    if side:
        notRuffed *= 1 − v · hasTrump(ctx, X) · qv[X]
        ruffFree  *= 1 − hasTrump(ctx, X) · qv[X]

win = notOutranked · notRuffed
dry = min(win, exhausted · ruffFree)
```

For each higher card the two opponents are summed, not multiplied, because one card is in at most one hand. Different higher cards are multiplied as independent.

---

## 1. Helper: `computePTry(card, ctx, profile)`

P(the card wins a trick if the seat tries to win with it).

**Inputs.** Through `ctx`: `myHand`, `myBidCards`, `trump`, `cardsPlayed`, `knownVoids`, `cardsRemaining`, `opponentBids`, `opponentRevealedHands`, `tricksRemaining`, `myTricksWon`.

`pTry` of a card depends on the seat's other cards in the same suit, so compute the whole hand in one pass.

```
qt = qvec(ctx, profile, "try")

// Pass 1: quick winners, used as entries
for each suit s, cards of s in hand sorted high → low, index a = 0, 1, ...:
    quick[c] = pWin(ctx, c, a, qt).win

// Ruff chances (trump deals only)
E = 0
if ctx.trump != null:
    for each side suit s:
        len = number of hand cards in s
        E  += RUFF_CHANCES[min(len, 3)] · min(1, |suitOut(ctx, s)| / RUFF_SUIT_NORM)

// Pass 2
for each suit s:
    cards = hand cards of s sorted high → low;  n = |cards|
    X     = Σ quick[c'] over hand cards c' NOT in suit s
    ENTRY = min(ENTRY_MAX, ENTRY_BASE + ENTRY_PER_WINNER · X)
    free  = 0
    for idx = 0 .. n−1:
        c = cards[idx];  a = idx;  b = n − 1 − idx       // a = my cards above c, b = my cards below c

        led = max over t ∈ { a, a+1, ..., a+b } of
                  pWin(ctx, c, t, qt).win · ENTRY ^ max(0, t − free)

        ruff = 0
        if s == ctx.trump:
            iLow = n − 1 − idx                            // 0 for my lowest trump
            ruff = clamp(E − iLow, 0, 1) · RUFF_SUCCESS

        pTry[c] = max(led, ruff)
        free   += pTry[c]
```

What each piece means:

- **`t` range.** `t = a` means my higher cards in the suit are played first. `t > a` means I also play some of my `b` lower cards first, to let opponents' higher cards fall. The `max` picks the best timing.
- **`ENTRY ^ max(0, t − free)`.** A round of the suit that I win keeps me on lead, so it is free. `free` is the expected number of such rounds from my higher cards. Every other round costs me the lead, and `ENTRY` is the chance I get it back. `ENTRY` rises with quick winners held in other suits.
- **`ruff`.** A trump can also win by ruffing. My lowest trump takes the first ruff chance, the next lowest the second.

**No-trump.** `E = 0`, `ruff = 0`, and `notRuffed = 1` inside `pWin`.

Prototype values at bidding (hidden bids, `q = 1/3`), no trump / hearts trump, clubs holding shown:

| Holding | Card | pTry (NT) | pTry (♥ trump) |
|---|---|---|---|
| K bare | K | 0.42 | 0.42 |
| K-6 | K | 0.41 | 0.41 |
| A-K | A / K | 1.00 / 1.00 | 0.98 / 0.89 |
| A-Q | Q | 0.60 | 0.53 |
| A-K-9-7-6 | 9 / 7 / 6 | 0.73 / 0.72 / 0.56 | 0.25 / 0.13 / 0.05 |
| 10-9-8-7-6, no entries | 10 … 6 | 0.08 … 0.02 | 0.04 … 0.01 |

---

## 2. Helper: `computePForced(card, ctx, profile)`

P(the card wins a trick although the seat tries to lose it).

The sketch left this implicit. It is not `1 − P(an opponent can and wants to beat you)` on its own. That expression is `pWin`, and it is the same event whether I want the trick or not. `pForced` differs from `pTry` in three ways: I choose the timing that minimises instead of maximises, I can wait to play the card under a higher one, and a card nobody else can follow to is only forced if I am stuck on lead.

```
ql = qvec(ctx, profile, "lose")
ep = (suit(c) == ctx.trump) ? 1 : profile.ENDPLAY

a, b as in section 1

forcedAt(t) = (w.win − w.dry) + w.dry · ep        where w = pWin(ctx, c, t, ql)

base = min over t ∈ { a, ..., a+b } of forcedAt(t)

higher = cards in suitOut(ctx, suit(c)) ranked above c
noDuck = Π_{u ∈ higher} ( 1 − pLive(u) · (1 − (1 − profile.UNDERPLAY_RATE) ^ (b + 1)) )
         where pLive(u) = ctx.p[X1][u] + ctx.p[X2][u]

pForced[c] = min( pTry[c], noDuck · base )
```

What each piece means:

- **`w.win − w.dry`** is the case where an opponent can still follow suit. The suit will be played, and the card wins exactly when `pWin` says so.
- **`w.dry · ep`** is the case where both opponents are out of the suit. The card then wins only if I am forced to lead it; otherwise I throw it on another suit. `ENDPLAY` is the probability of being forced. For trumps `ep = 1`: a trump that nobody can beat wins whenever it is played, led or ruffing, and it cannot be thrown away once I hold only trumps.
- **`noDuck`** is the chance I never get to play the card under a higher one. Each higher card that is live gives me `b + 1` rounds to catch it: one per cover card, plus the round on which `c` is my last card of the suit.
- **`min(pTry, …)`** keeps the pair consistent.

Prototype values, same setup as section 1:

| Holding | Card | pForced (NT) | pForced (♥ trump) |
|---|---|---|---|
| K bare | K | 0.31 | 0.31 |
| K-6 | K | 0.23 | 0.23 |
| A-K | A / K | 0.98 / 0.98 | 0.89 / 0.89 |
| A-Q | Q | 0.43 | 0.39 |
| A-K-9-7-6 | A / 9 / 6 | 0.30 / 0.03 / 0.10 | 0.14 / 0.01 / 0.05 |
| A-K-Q-10-7 of trumps (♦ trump) | A,K,Q / 10 / 7 | n/a | 1.00 / 0.68 / 0.53 |

A bare King comes out as a card that is unreliable both ways (0.42 / 0.31), which matches Parlett's advice about unsupported middling cards. Top trumps come out as fixed winners.

---

## 3. Helper: `assignWinnersLosers(cards, need, pTry, pForced)`

`need = bid − tricksWon`. The assignment is a set `W` of cards the seat tries to win with. Every other card it tries to lose.

**It is not simply the `need` cards with the highest `pTry`, and `pForced` does factor in.** With at most 9 cards there are at most 512 subsets, so search them all.

```
if need < 0 or need > n:  return { pMatch: 0, W: ∅ }

best = none
for each subset W of cards (all sizes, including ∅):
    probs = [ c ∈ W ? pTry[c] : pForced[c]  for c in cards ]
    pmf   = poissonBinomialDP(probs)                     // section 4
    key   = ( pmf[need], −| |W| − need | )               // tie-break: |W| closest to need
    if key > best.key:  best = { key, W, pmf }

return { pMatch: best.pmf[need], W: best.W, pmf: best.pmf }
```

Why all sizes and not only `|W| = need`: when the planned winners are shaky, trying one extra card can raise P(exactly `need`). Example: three winners at 0.5 with losers at 0 give P(exactly 3) = 0.125; trying a fourth 0.5 card gives 0.25. If you want the stricter reading of the sketch, restrict the loop to subsets of size `need`.

**Classification** for `PlanCard`:

```
if pForced[c] ≥ GUARANTEED_WIN_T:   "guaranteed_win"
else if pTry[c] ≤ GUARANTEED_LOSS_T: "guaranteed_loss"
else if c ∈ W:                       "planned_win"
else:                                "planned_loss"
```

Suggested `PlanCard` shape: `{ card, pTry, pForced, pWin, classification }` with `pWin = c ∈ W ? pTry : pForced`.

Cost: 512 subsets × a 9-card DP (90 multiply-adds) is about 46,000 multiply-adds per call, so about 10 million for 220 discards.

---

## 4. Helper: `poissonBinomialDP(probs) → P[exactly k successes], k = 0..n`

One probability per card. With two values per card you substitute the one that matches the card's role, exactly as you assumed.

```
dist = [1]                                   // P[0 successes from 0 cards] = 1
for p in probs:
    next = array of length |dist| + 1, all 0
    for k = 0 .. |dist| − 1:
        next[k]     += dist[k] · (1 − p)
        next[k + 1] += dist[k] · p
    dist = next
return dist
```

`dist[need]` is P(exactly `need` tricks). It already includes every cancelling combination: a planned winner failing and a planned loser winning by accident lands on `need` and is counted. No extra term is required.

The DP assumes the cards succeed or fail independently (section F.1).

---

## 5. `scoreHand(observation, config, profile = NEUTRAL) → { score, plan }`

**Inputs.** `myHand`, `myBidCards`, `myBid`, `myTricksWon`, `tricksRemaining`, `trump`, `cardsPlayed`, `knownVoids`, `cardsRemaining`, `opponentBids`, `opponentRevealedHands`, plus the fields in A.2.

```
1. bid  = observation.myBid ?? calculateBidValue(myBidCards)
2. need = bid − myTricksWon
3. ctx  = buildContext(myHand, the two opponents, ...)             // B.1, with q from B.2
4. for every card in myHand: pTry, pForced                         // sections 1, 2
5. { pMatch, W, pmf } = assignWinnersLosers(myHand, need, pTry, pForced)
6. score = pMatch
7. plan  = {
       bid,
       cards: one PlanCard per card (section 3),
       expectedTricks: myTricksWon + Σ_c pWin[c],
       variance:       Σ_c pWin[c] · (1 − pWin[c]),
       trickNumber:    10 − tricksRemaining
   }
```

During bidding the caller invokes this once per discard candidate, with `myHand` set to the 9 kept cards and `myBidCards` to the 3 discarded.

Prototype, 12 cards A♣ K♣ 9♣ A♥ 10♥ 7♥ K♠ J♠ 6♠ Q♦ 9♦ 7♦:

| Trump | Best discard | Bid | score | Next best |
|---|---|---|---|---|
| none | 10♥ K♠ Q♦ | 3 | 0.757 | K♠ J♠ 6♠ (bid 3) 0.698 |
| spades | 10♥ K♠ Q♦ | 3 | 0.658 | K♠ J♠ 6♠ (bid 3) 0.628 |

It keeps A♣ K♣ A♥ as the three winners and discards the unsupported King and the middling cards.

---

## 6. Helper: `estimateTrickOutcome(card, currentTrick, ctx, qv) → { pWin, winnerDist }`

P(this card wins the trick being played now). `winnerDist` maps each player to their probability of winning the trick; section 8 needs it.

`ctx` is built with `card` still in the hand. `qv` is `ctx.q` unless stated otherwise.

First define the chance that one opponent, still to play, beats the card currently winning:

```
beatBy(ctx, X, cur, led, q):
    if suit(cur) == led:
        hi = cards in suitOut(ctx, led) above cur;   lo = those below cur
        noLow = Π_{l ∈ lo} (1 − ctx.p[X][l])
        notRank = Π_{u ∈ hi} ( 1 − ctx.p[X][u] · (w_u + (1 − w_u) · noLow) ),   w_u = want(ctx, X, u, q)
        ruff = (ctx.trump != null and led != ctx.trump)
                 ? voidThen(ctx, X, led, 0) · hasTrump(ctx, X) · q
                 : 0
        return 1 − notRank · (1 − ruff)
    else:                                    // cur is a trump played on a side-suit lead
        notOver = Π_{u ∈ suitOut(ctx, trump) above cur} (1 − ctx.p[X][u] · want(ctx, X, u, q))
        return voidThen(ctx, X, led, 0) · (1 − notOver)       // X must be void in the led suit to overruff
```

**Third to play (2 cards on the table).** Deterministic. Confirmed: it is a comparison.

```
winner = getTrickWinner(currentTrick + [(me, card)], trump)
pWin = (winner == me) ? 1 : 0;   winnerDist = { winner: 1 }
```

**Second to play (1 card on the table).** Let `L` be the led card, played by `P`; `T` is the other opponent; `led = suit(L)`.

```
if card beats L (same suit and higher rank, or card is a trump and L is not):
    b = beatBy(ctx, T, card, led, qv[T])
    pWin = 1 − b;   winnerDist = { me: 1 − b, T: b }
else:
    b = beatBy(ctx, T, L, led, qv[T])
    pWin = 0;       winnerDist = { P: 1 − b, T: b }
```

The unknown third player is handled by `beatBy`: the probability that they hold a beating card, times the probability that they play it by choice or because they have nothing lower, plus the ruff chance if they are void.

**Leading (0 cards on the table).**

```
pWin = pWin(ctx, card, 0, qv).win                      // B.5 with t = 0
bX   = beatBy(ctx, X, card, suit(card), qv[X])  for each opponent
winnerDist = { me: pWin, X1: (1 − pWin) · bX1 / (bX1 + bX2), X2: (1 − pWin) · bX2 / (bX1 + bX2) }
              // if bX1 + bX2 == 0, pWin is 1 and the opponents get 0
```

**How leading differs from `pTry`.** Same event, different question. `estimateTrickOutcome` asks about this card on this trick: `t = 0`, current `q`, no choice of timing. `pTry` asks about a card over the rest of the deal: it takes the best `t`, charges for entries, and adds the ruff route.

---

## 7. `scoreMove(card, observation, config) → { scoredMove, plan }`

**Inputs.** Everything `scoreHand` uses, plus `currentTrick`, `premiumBid`, `config.declareW2`, `config.revealW2`.

```
1. need    = myBid − myTricksWon
   profile = (premiumBid.holder == me) ? (type == "declare" ? DECLARED : REVEALED) : NEUTRAL

2. ctxNow  = buildContext(myHand, ...)                       // card still in hand
   rest    = myHand − card
   ctxNext = buildContext(rest, ..., cardsPlayed + [card])   // card on the table

3. pTry, pForced for every card in rest, from ctxNext and profile       // sections 1, 2

4. Vwin  = assignWinnersLosers(rest, need − 1, pTry, pForced).pMatch    // I win this trick
   Vlose = assignWinnersLosers(rest, need,     pTry, pForced).pMatch    // I lose this trick

5. qv = ctxNow.q
   if profile != NEUTRAL:                                    // opponents know my target
       qv = (Vwin ≥ Vlose) ? { X: profile.qTry } : { X: profile.qLose }
   pNow = estimateTrickOutcome(card, currentTrick, ctxNow, qv).pWin

6. pMatchBid = pNow · Vwin + (1 − pNow) · Vlose

7. if premiumBid.holder is an opponent:
       pDisruptPremium = computePDisruptPremium(card, observation)       // section 8
       w2 = (premiumBid.type == "declare") ? config.declareW2 : config.revealW2
       score = pMatchBid + w2 · pDisruptPremium
   else:
       pDisruptPremium = null
       score = pMatchBid

8. plan = plan for `rest`, built as in section 5 step 7, using the assignment from
          the Vwin branch if pNow ≥ 0.5, otherwise the Vlose branch.
          tricksWon in the plan = myTricksWon + (pNow ≥ 0.5 ? 1 : 0)
```

**Do we re-derive everything after the hypothetical play?** Yes: re-derive `pTry`/`pForced` for the remaining cards, re-assign, re-run the DP. It is cheap, at most 8 cards and 256 subsets, twice. Both branches share one set of `pTry`/`pForced` values; only the target differs (`need − 1` versus `need`), so the card values are computed once per candidate card.

**Cheaper update, if you want one.** Playing a card of suit `s` changes the `a`/`b` counts only for my cards in `s`. Cards in other suits change only through `ENTRY` (pass 1 of section 1) and, in a trump deal, the ruff chances `E`. You can cache `pWin(c, t)` per card and recompute only suit `s` plus the two scalars.

**How `q` interacts.** `q` is not confined to `estimateTrickOutcome`. It enters `pWin` through `want` and the ruff term, so it feeds `pTry` and `pForced` as well. At bidding it is the prior `PRIOR_BID / 9`. During play it moves with each opponent's known or assumed need.

---

## 8. Helper: `computePDisruptPremium(card, observation)`

Returns P(premium holder `H` fails | I play `card`). `T` is the third player. Called only when `H` is an opponent.

### 8.1 Evaluating the holder's hand

```
holderMatch(handH, needH, ctxH, profile):
    pTry, pForced for handH from ctxH and profile                // sections 1, 2
    return assignWinnersLosers(handH, needH, pTry, pForced).pMatch
```

`ctxH` is a context with `H` as the evaluated seat, built from what I know:

```
ctxH = buildContext(
    hand       = handH,
    opps       = [me, T],
    knownHands = { me: myHand − card },                 // my cards are certain
    knownDead  = myBidCards ∪ (H's exposed bid-cards, if available),
    nCards     = { T: cardsRemaining[T] },
    knownVoids = { T: knownVoids[T] },
    cardsPlayed = cardsPlayed + [card] )
```

`profile` is `REVEALED` or `DECLARED`, matching `H`'s premium type. It makes both opponents contest what `H` wants and duck what `H` does not want. The research note that paranoid search is well justified against a premium bidder is the basis for this.

### 8.2 Against a Reveal

`handH = opponentRevealedHands[H] − cardsPlayed`, `needH = bid_H − tricksWon_H`. Yes: simulate the state after my move and recompute their P(match).

```
trick' = currentTrick + [(me, card)]

Case A — H has already played to this trick:
    Mwin  = holderMatch(handH, needH − 1, ctxH, profile)
    Mlose = holderMatch(handH, needH,     ctxH, profile)
    qT    = (Mwin ≥ Mlose) ? profile.qTry : profile.qLose        // T contests iff H wants the trick
    h     = estimateTrickOutcome(card, currentTrick, ctxNow, { T: qT }).winnerDist[H]  (0 if absent)
            // ctxNow = my own context, with handH taken as H's known hand
    PH    = h · Mwin + (1 − h) · Mlose

Case B — H plays after me:
    PH = 0
    for r in getLegalPlays(handH, trick'):
        handH' = handH − r
        Mwin   = holderMatch(handH', needH − 1, ctxH', profile)      // ctxH' has r played
        Mlose  = holderMatch(handH', needH,     ctxH', profile)
        if T has already played:
            h = (getTrickWinner(trick' + [(H, r)], trump) == H) ? 1 : 0
        else:
            qT = (Mwin ≥ Mlose) ? profile.qTry : profile.qLose
            h  = (r beats every card in trick') ? 1 − beatBy(ctxH', T, r, ledSuit, qT) : 0
        PH = max(PH, h · Mwin + (1 − h) · Mlose)                     // H picks the best reply

return 1 − PH
```

In case B with `T` still to play, the order of `T` and `H` is ignored: the formula treats `T` as replying to `H`'s card either way.

### 8.3 Against a Declare

The hand is unknown, so average the Reveal procedure over sampled hands.

```
once per decision (not per candidate card):
    ctx  = my NEUTRAL context
    nH   = cardsRemaining[H]
    for j = 1 .. DECLARE_SAMPLES:
        handH_j = draw nH cards from ctx.out, one at a time without replacement,
                  each draw with probability ∝ ctx.p[H][u] among cards not yet drawn
        w_j = max(WEIGHT_FLOOR, holderMatch(handH_j, needH, ctxH_j, DECLARED))

per candidate card:
    fail_j = result of the 8.2 procedure with handH = handH_j and profile = DECLARED
    return Σ_j w_j · fail_j / Σ_j w_j
```

- Known voids are respected automatically: a card in a suit `H` is void in has `p[H][u] = 0`.
- The weight `w_j` is the inference step. A player who declared holds a hand that fits their bid, so sampled hands that can still make the contract count for more.
- Use the same samples for every candidate card in one decision, so that differences between cards are not sampling noise. Seed the generator from the observation so the result is reproducible.

Cost, estimated and not measured in TypeScript: per sample, up to (my legal moves) × (`H`'s legal replies) hand evaluations. Following suit usually leaves 1–3 legal cards on each side. The worst case is leading at trick 1 with 9 × 9 pairs and 20 samples, about 1,600 evaluations, each one a set of card values plus two assignment searches.

---

## 9. Premium evaluator: `decidePremium(observation, config)`

What is compared to the threshold: the bot's P(match) **recomputed under the profile that the premium bid would create**, not the hidden-bid `scoreHand` value. Once the bid is public both opponents play against it, and P(match) falls.

```
pDeclare = scoreHand(observation, config, DECLARED).score
pReveal  = scoreHand(observation, config, REVEALED).score

if premiumBid.type == "reveal":   return PASS         // a Reveal cannot be overcalled
if premiumBid.type == "declare":                      // only a Reveal can overcall
    return (pReveal ≥ config.revealConfidenceThreshold) ? REVEAL : PASS

if pReveal  ≥ config.revealConfidenceThreshold:  return REVEAL
if pDeclare ≥ config.declareConfidenceThreshold: return DECLARE
return PASS
```

Prototype, hidden-bid score → Declared → Revealed:

| Hand | NEUTRAL | DECLARED | REVEALED | Decision at 0.75 / 0.90 |
|---|---|---|---|---|
| ♦ trump, A-K-Q-10-7♦ A-6♣ J-7♠, bid 6 | 0.944 | 0.848 | 0.848 | Declare |
| NT, void in ♦, nine low cards, bid 0 | 0.950 | 0.793 | 0.682 | Declare |
| NT, A-K-9♣ A-7♥ J-6♠ 9-7♦, bid 3 | 0.757 | 0.430 | 0.300 | Pass |

Not modelled: the risk of being overcalled by a later player, and who leads the first trick. Parlett's advice to declare at no-trump only with the lead cannot be applied because the lead is not in the observation.

---

## C. Answers to your specific questions

**Which cards are "winners"? Does `pForced` factor in?**
Not the `b` highest `pTry`. Search all subsets and keep the one that maximises P(exactly `need`). `pForced` factors in directly, because every card outside `W` contributes its `pForced` (section 3).

**Is the score simply P[exactly b successes]? Does it account for cancelling?**
Yes and yes. The Poisson-binomial sums over every way of reaching `b`, including a winner failing while a loser wins (section 4).

**Concrete form of `d`.**
It is `stay(X, u, t)` in B.4, not a free constant. It depends on `t`, the number of rounds of the suit played before the card, and on how many cards of the suit each opponent is likely to hold. `t` comes from my cover cards and my higher cards (sections 1 and 2).

**Should 6/24 be adjusted by suit?**
Yes, and by rank. `SUIT_DISCARD_BIAS` and `RANK_DISCARD_BIAS` in B.1 do it. In the prototype's example hand the chance that an unseen card is a bid-card came to 0.17 for K♥, 0.18 for Q♣, 0.25 for A♦ and 0.37 for J♦, against a flat 0.25.

**Formula for `pForced`.**
Section 2.

**Leading versus `pTry`.**
Section 6, last paragraph.

**Second player, third unknown.**
`beatBy` in section 6.

**Third player.**
Deterministic comparison via `getTrickWinner`. Confirmed.

**Poisson-binomial with two values.**
Substitute per card. Section 4 gives the recurrence.

**Re-derive after a hypothetical play, or cheaper?**
Re-derive; it is cheap. Section 7 gives the cached variant.

**How does `q` interact?**
It feeds `pTry`/`pForced` and `estimateTrickOutcome` alike, through `want` (B.2, section 7).

**Disrupting a Reveal.**
Section 8.2: simulate my move, let the holder choose their best reply, recompute their P(match).

**Disrupting a Declare.**
Section 8.3: 20 weighted samples of their hand, same procedure on each.

**What is compared to the confidence threshold?**
P(match) under the `DECLARED` or `REVEALED` profile (section 9).

---

## D. Constants

| Constant | Value | Rationale |
|---|---|---|
| `SUIT_DISCARD_BIAS` | D 1.40, S 1.10, H 0.85, C 0.65 | Bids cluster near 3 (9 tricks, 3 players), which needs an average suit value of 1 per bid-card, not the uniform 1.5. A maximum-entropy tilt to that mean gives 1.69 / 1.11 / 0.73 / 0.48; these are about half that tilt, because the suits a player actually holds limit what they can discard. |
| `RANK_DISCARD_BIAS` | A, K 0.70; Q 1.00; J, 10, 9 1.25; 8 1.00; 7, 6 0.90 | Parlett: discard Jacks, Tens and Nines, keep Aces, Kings, Sevens and Sixes. The direction is his; the sizes are my guess. |
| `PRIOR_BID` | 3 | 9 tricks among 3 players; Parlett's "if in doubt, bid three". |
| `Q_MIN`, `Q_MAX` | 0.05, 0.95 | Keeps a known-bid opponent's desire off 0 and 1, so one wrong inference cannot zero a branch. |
| `Q_UNKNOWN_MIN`, `Q_UNKNOWN_MAX` | 0.20, 0.60 | Narrower band when the bid is only a guess. |
| `Q_BUST` | 0.60 | A player who can no longer make their bid still scores 1 per trick and has nothing left to protect. |
| `HONOUR_BOOST` | 1.0 | Makes the holder of a suit's top outstanding card twice as willing to play it as their base rate. With it a bare King's `pTry` is 0.42 in the prototype; with flat `q` (boost 0) it is 0.70, which treats the Ace's holder as too passive. |
| `WANT_MAX` | 0.95 | Same reason as `Q_MAX`. |
| `ENTRY_BASE` | 0.35 | Chance of regaining the lead for a suit round I lose, holding no quick winner elsewhere. |
| `ENTRY_PER_WINNER` | 0.20 | Each expected quick winner in another suit adds this much. |
| `ENTRY_MAX` | 0.90 | Regaining the lead is never certain. |
| `RUFF_CHANCES` | [1.2, 0.6, 0.2, 0] for side-suit length 0, 1, 2, 3+ | Expected number of times a side suit is led once I am void in it. |
| `RUFF_SUIT_NORM` | 4 | Scales ruff chances down when fewer than 4 cards of that side suit are still out. |
| `RUFF_SUCCESS` | 0.85 | Allowance for overruffs and for my trumps being drawn first. |
| `ENDPLAY` | 0.30 / 0.50 / 0.80 by profile | Chance that I am stuck on lead holding a card nobody can follow to. Higher when opponents know my target and can arrange it. |
| `UNDERPLAY_RATE` | 0.30 / 0.15 / 0.05 by profile | Per round, chance that the holder of a given higher card plays it before my turn: about 0.5 (plays it) × 0.6 (acts before me). Lower when opponents know I am trying to duck. |
| `qTry` | 0.85 declared, 1.00 revealed | Opponents contest what a public bidder wants. Full strength when they can see the hand. |
| `qLose` | 0.15 declared, 0.00 revealed | Opponents duck what a public bidder does not want. |
| `GUARANTEED_WIN_T`, `GUARANTEED_LOSS_T` | 0.85, 0.15 | Labels only; they do not affect any score. |
| `DECLARE_SAMPLES` | 20 | Enough to separate candidate cards when the same samples are reused for all of them; lower it if the move budget is tight. |
| `WEIGHT_FLOOR` | 0.05 | Keeps an unlikely sampled hand from being discarded outright. |

Existing config values (`declareW2`, `revealW2`, the two thresholds, `discardSampleSize`) are used as given.

---

## E. Edge cases

| Case | Handling |
|---|---|
| No-trump deal | `hasTrump = 0`, so `notRuffed = 1` and `ruffFree = 1` in `pWin`; `E = 0` and `ruff = 0` in section 1; `ep = ENDPLAY` for every suit in section 2; the overruff branch of `beatBy` is never reached. |
| Bidding | `cardsPlayed` is empty, `out` has 24 cards, `q = PRIOR_BID / 9` for both opponents, `need = bid`. |
| First trick | No special case. If the bot leads, section 6 uses the leading branch. |
| Last trick | `rest` is empty. `poissonBinomialDP([])` returns `[1]`, so `Vwin = (need == 1) ? 1 : 0` and `Vlose = (need == 0) ? 1 : 0`. |
| Known void | `p[X][u] = 0` for that suit, the opponent's remaining slots are spread over the other suits (`E[X]` shrinks), and `voidThen` returns 1. |
| Opponent revealed hand | `p[X][u]` is 1 or 0 for every card; all formulas run unchanged and become exact for that opponent. |
| Exposed bid-cards | Added to `knownDead`; `nDead` drops by 3. |
| Only 1 legal move | Run `scoreMove` normally so the plan stays current. The caller may skip the comparison. |
| `need < 0` or `need > cards left` | `assignWinnersLosers` returns `pMatch = 0`. |
| Bot holds the premium bid | Section 7 step 1 switches the bot's own evaluation to `DECLARED` or `REVEALED`. |
| Opponent's contract already dead | `q = Q_BUST`. |
| Card that cannot be anywhere else | `tot == 0` in B.1: `pDead = 1`. |

---

## F. Limits

### F.1 Known approximations

1. **Independent cards.** The Poisson-binomial treats cards as independent. Two cards in one suit are not: if the Ace is dead, both my King and my Queen improve together.
2. **Independent locations.** Treating each card's location as a separate draw overstates extreme holdings. At bidding, P(a given opponent is void in a suit with 6 cards out) comes to 0.060 against an exact 0.037.
3. **Timing slots are not exclusive.** Two cards of one suit can each pick the same best `t`.
4. **Discards.** Throwing a loser on another suit is represented only by `ENDPLAY`.
5. **The lead.** Who leads the first trick, and the fact that winning a trick gives the lead, are not modelled.
6. **Rest of the current trick.** In `scoreMove` the post-trick evaluation does not remove the cards opponents have yet to play to this trick.
7. **Static plan.** The assignment is fixed once per evaluation. In play the bot re-plans every trick, so the true match probability is somewhat higher than the score. The bias runs the same way for every candidate.

### F.2 Calibration

Log, for every card the bot plays in self-play: its `pTry`, `pForced`, its role, and whether it won. Then check that cards with `pTry` near 0.6 and role "win" win about 60% of the time, and the same for `pForced`. The constants most worth fitting first are `HONOUR_BOOST`, `ENDPLAY`, `UNDERPLAY_RATE` and the two discard-bias tables, the last of which can be measured directly from the bid-cards revealed at the end of each deal.