# Bot Card Play Logic — Current Decision Tree

> Reference for the rule-based card player in `packages/bot/src/card-player.ts`. This documents the current heuristic logic as implemented. See the open note in `code-review-notes.md` for the planned redesign.

## Entry Point

```
playCardRuleBased
│
├─ Only 1 legal card? → play it, no decision needed
│
├─ Leading the trick? (I play first, trick is empty)
│  └─ selectLead
│
└─ Following? (someone already led, trick has cards)
   └─ selectFollow
      ├─ Can follow suit? → followSuit
      └─ Can't follow suit? → cantFollow
│
└─ Easy only: 15% chance to replace the chosen card with a random legal play
```

## selectLead — Picking what to lead

Called when the bot plays first in a trick. Rules fire in priority order — first match wins.

```
1. Guaranteed winner — Do I have a card that is the highest remaining in its
   suit (all higher cards are played or in my hand)?
   → Lead it. Prefer non-trump winners (save trump for later).

2. Longest non-trump suit — Lead the highest card from my longest non-trump
   suit. Goal: exhaust opponents' cards in that suit, promoting my lower cards
   to winners over time.

3. Trump to draw — Am I behind on my bid AND hold 3+ trumps?
   → Lead a mid-ranked trump to strip opponents' trumps.

4. Shortest non-trump suit — Lead the lowest card from my shortest non-trump
   suit. Minimizes risk — I lose less if the trick is taken.

5. Fallback — Lowest card overall.
```

## followSuit — I have cards in the led suit

Called when the bot can follow suit. Strategy depends on bid position.

```
Need more tricks (tricksWon < bid):
   → Play the cheapest card that beats the current trick winner.
     If nothing beats it, fall through to duck.

Don't need tricks (tricksWon >= bid):
   → Check for blocking play (Medium/Hard only):
     If an opponent is exactly 1 trick from their bid AND currently winning
     this trick → play the cheapest card that beats them.
   → Otherwise, duck — play my lowest card in the led suit.
```

## cantFollow — I'm void in the led suit

Called when the bot has no cards in the led suit. Can trump or discard.

```
Need more tricks AND have trump:
   → No trump in this trick yet? → Play my lowest trump (ruff in cheaply).
   → Trump already in this trick? → Play my lowest trump that beats it.
     If I can't beat the existing trump, don't waste one — fall through to discard.

Don't need tricks OR no trump available:
   → Discard the lowest card from my shortest non-trump suit (thin weak suits).

Only trump cards left:
   → Play my lowest trump.
```

## Key Concepts

- **Bid position** drives everything: behind bid → aggressive (try to win), on target or ahead → defensive (try to lose).
- **"Cheapest winner"** = the lowest-ranked card that still beats the current best. Saves stronger cards for later.
- **Blocking** (Medium/Hard only) = denying a specific opponent their bid by stealing a trick from them.
- **Ruffing** = playing a trump card when void in the led suit to win the trick.
- **Ducking** = intentionally playing a low card to lose the trick.
