# Research Prompt: Trick-Taking Game Bot — Scoring & Decision Architecture

## Your Task

You are a researcher investigating how trick-taking card game bots evaluate hands and make decisions. Your findings will inform the design of a bot for a specific trick-taking game called Ninety-Nine.

Read the uploaded `rules.md` to understand the game. The key properties that make this game interesting from an AI perspective:

- **3 players**, all playing independently (no partnerships)
- **36-card deck** (A-K-Q-J-10-9-8-7-6 in four suits), 12 cards dealt to each player
- **Exact bid matching**: players must win *exactly* the number of tricks they bid. Over-winning is just as bad as under-winning.
- **Bid encoding via discard**: the bid is determined by the suits of 3 discarded cards. This creates a tension — the cards you discard to set your bid are cards you can't play. Bidding and hand evaluation are coupled.
- **Trump suit** that changes each deal based on how many players succeeded last deal
- **Premium bids** (declare/reveal) that expose your bid or entire hand for bonus points, creating an information asymmetry and blocking dynamic
- **9 tricks** per deal with standard trick-taking rules (must follow suit, trump beats non-trump)

## What the Bot Needs to Do

The bot needs to make three kinds of decisions:

1. **Bidding**: Choose which 3 cards to discard. This simultaneously sets the bid value and shapes the playing hand. The bot must evaluate 220 possible discards (C(12,3)) and pick the one that gives the best chance of winning exactly the bid number of tricks with the remaining 9 cards.

2. **Premium bidding**: After bidding, optionally declare (reveal bid to opponents) or reveal (reveal bid + entire hand) for bonus points. The bot needs to assess whether its hand is strong enough to succeed even when opponents can see its target and/or cards and actively try to disrupt it.

3. **Card play**: Each trick, choose which card to play. The goal is always to steer toward winning exactly the bid number of tricks — sometimes that means winning a trick, sometimes deliberately losing one. When an opponent has declared or revealed, the bot should also consider disrupting them.

## Research Questions

For each of the following, survey how existing trick-taking game bots and AI research have approached the problem. Cover the full spectrum of techniques — heuristic, probabilistic, simulation-based, learning-based, or anything else that has been tried. If your end result only includes the techniques I explicitly mentioned, then that means your research was lazy. If other techniques are simply worse, then it can be brief. But lack of any research on any other technique means no effort to finding other techniques was put in.

### 1. Hand Evaluation

How do bots assess the strength of a hand before play begins?

### 2. Bid Selection

How do bots decide what to bid when bidding is involved?

### 3. Card Play Decisions

How do bots decide which card to play each trick?

### 4. Probabilistic Reasoning Under Uncertainty

How do bots reason about what opponents hold and what will happen in future tricks?

### 5. The Exact-Match Problem

Exact bid matching (win *exactly* N, not at least N) is a distinctive feature of some trick-taking games. It changes the problem fundamentally — a hand with 7 guaranteed winners is terrible if the bid is 5.

## Games to Investigate

Focus your research on these games, roughly ordered by relevance:

- **Oh Hell / Nomination Whist** — Exact bid matching, the closest mechanic to Ninety-Nine
- **Skat** — 3 players, 32-card deck, trick-taking with trump, bid-driven
- **Bridge** — The most extensively studied trick-taking AI, rich literature on hand evaluation
- **Spades** — Trick-taking with bidding, penalty for over-winning (bags)
- **Any academic work** on trick-taking game AI, card play heuristics, or PIMC in imperfect-information card games

If you find relevant techniques from other games or domains not listed here, include them. Note that this game itself (ninety-nine) was not mentioned as I believe it is a much smaller game and thus likely has no bot training. But I may be wrong. So look into this game as well, but do not fret if you can not find any information regarding it.

## Output Format

Structure your findings as a comparison of approaches. For each major approach you find:

1. **Name and origin** — What is the approach called, and which game(s) was it developed for?
2. **How it works** — Explain the mechanism in enough detail that someone could implement it
3. **Strengths** — What does it do well?
4. **Weaknesses** — Where does it fall short?
5. **Applicability to Ninety-Nine** — How well does this map to the specific problem described above? What would need to change?
6. **Sources** — Papers, open-source implementations, or other references

End with a summary table comparing all approaches across key dimensions: computational cost, accuracy, complexity to implement, and suitability for exact-bid-matching games.
