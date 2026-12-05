# GAME_NAME — Rules Reference

> This is the authoritative ruleset for the digital implementation. All game logic must conform to this document. When in doubt, this document is the source of truth.

## Overview

GAME_NAME is a trick-taking card game for three players. Each player secretly bids the exact number of tricks they intend to win, then plays nine cards to tricks. The twist: the bid is encoded in the suits of three discarded cards, so every card pulled from your hand to bid is a card you can't play.

The game is based on David Parlett's *Ninety-Nine* (1968), adapted with our own ruleset and branding.

---

## Components

- **Deck:** 36 cards — four suits (clubs, hearts, spades, diamonds), ranks Ace through Six
- **Card ranking** (high to low within each suit): A, K, Q, J, 10, 9, 8, 7, 6
- **Players:** 3 (2-player and 4-player variants are planned for future development)

---

## Setup

- **First dealer:** The deck is shuffled and each player draws one card. The player with the highest card is the first dealer. If two or more players draw cards of the same rank, ties are broken by suit (highest to lowest: clubs, hearts, spades, diamonds).
- The dealer role rotates to the left after each deal.
- In round-based modes, each player deals an equal number of times (rounds are always a multiple of 3).

---

## Dealing

The dealer deals 12 cards to each player, one at a time, face down. Each player receives their full hand before play begins.

---

## Bidding

After receiving their hand, each player selects three cards from their hand and places them face down in front of them. These are **bid-cards**. The remaining nine cards form the player's playing hand.

The bid is determined solely by the **suits** of the three bid-cards. Rank is irrelevant for bidding. Each suit encodes a value:

| Suit     | Value |
|----------|-------|
| Diamond  | 0     |
| Spade    | 1     |
| Heart    | 2     |
| Club     | 3     |

The three values are summed. Valid bids range from **0** (three diamonds) to **9** (three clubs).

> **Mnemonic — "Don't Show High Cards":** **D**iamonds = 0, **S**pades = 1, **H**earts = 2, **C**lubs = 3.

### Bid Examples

| Bid-Cards                    | Calculation | Bid |
|------------------------------|-------------|-----|
| Diamond, Diamond, Diamond    | 0 + 0 + 0  | 0   |
| Spade, Diamond, Diamond      | 1 + 0 + 0  | 1   |
| Heart, Diamond, Diamond      | 2 + 0 + 0  | 2   |
| Heart, Spade, Diamond        | 2 + 1 + 0  | 3   |
| Club, Diamond, Diamond       | 3 + 0 + 0  | 3   |
| Heart, Heart, Diamond        | 2 + 2 + 0  | 4   |
| Club, Spade, Diamond         | 3 + 1 + 0  | 4   |
| Heart, Heart, Spade          | 2 + 2 + 1  | 5   |
| Club, Heart, Diamond         | 3 + 2 + 0  | 5   |
| Club, Spade, Spade           | 3 + 1 + 1  | 5   |
| Heart, Heart, Heart          | 2 + 2 + 2  | 6   |
| Club, Heart, Spade           | 3 + 2 + 1  | 6   |
| Club, Club, Diamond          | 3 + 3 + 0  | 6   |
| Club, Heart, Heart           | 3 + 2 + 2  | 7   |
| Club, Club, Spade            | 3 + 3 + 1  | 7   |
| Club, Club, Heart            | 3 + 3 + 2  | 8   |
| Club, Club, Club             | 3 + 3 + 3  | 9   |

Multiple suit combinations can produce the same bid value. The player chooses which cards to discard based on both the desired bid and which cards they can afford to lose from their playing hand.

---

## Premium Bids

After all players have set aside their bid-cards, players may optionally make a **premium bid** for bonus points. There are two types:

- **Declare:** The player turns their three bid-cards face up, revealing their target to all opponents.
- **Reveal:** The player turns their bid-cards face up **and** places their entire playing hand face up on the table, visible to all opponents for the duration of the deal.

### Premium Bid Rules

1. **Only one player may hold a premium bid per deal.**
2. Starting with the player to the dealer's left and proceeding left, each player states one of: **Pass**, **Declare**, or **Reveal**.
3. A **Reveal** overcalls a prior **Declare**, regardless of position.
4. **Each player may only call once.** There is no raising.
5. If no player calls Declare or Reveal, there is no premium bid for the deal.

### Priority Example

- Player A (left of dealer): Declares
- Player B: May Pass (A keeps the Declare) or Reveal (overcalls A)
- Player C (dealer): May Pass or Reveal (overcalls A's Declare, but cannot overcall B's Reveal)

If Player B Reveals, Player A's Declare is cancelled. Player A does not get a second chance.

---

## Trump Determination

- **First deal of a game:** No trump (all tricks are won by the highest card of the led suit).
- **Every subsequent deal:** The trump suit is determined by how many players fulfilled their contract in the **previous** deal:

| Players Who Succeeded | Trump Suit |
|-----------------------|------------|
| 0                     | Diamonds   |
| 1                     | Spades     |
| 2                     | Hearts     |
| 3                     | Clubs      |

> **Note:** The trump suit order matches the bid suit values — Diamonds (0), Spades (1), Hearts (2), Clubs (3).

---

## Play

1. The player to the **dealer's left** leads the first trick by playing any card from their hand.
2. Play proceeds to the left. Each subsequent player must **follow suit** (play a card of the same suit as the led card) if able.
3. If a player cannot follow suit, they may play **any card**, including a trump.
4. The trick is won by:
   - The **highest trump** played to the trick, if any trumps were played.
   - Otherwise, the **highest card of the led suit**.
5. The winner of a trick leads the next trick.
6. Play continues until all nine tricks have been played.

### Play Constraints (Digital Enforcement)

The game enforces legal plays. A player with cards of the led suit in hand **must** play one of them. The UI will only present legal card options.

---

## End of Deal

After all nine tricks are played:

1. Each player's trick count is compared to their bid.
2. A player whose trick count **exactly matches** their bid has **succeeded** (fulfilled their contract).
3. A player who succeeded **must** reveal their bid-cards to prove it.
4. A player who failed **may** keep their bid-cards hidden.
5. Scores are calculated and added to each player's cumulative total.

---

## Scoring

Scoring has three components, all cumulative across deals.

### 1. Trick Points

Every player scores **1 point per trick won**, regardless of whether they fulfilled their contract.

### 2. Contract Bonus

Awarded only to players who fulfilled their contract. The bonus depends on how many players succeeded this deal:

| Players Who Succeeded | Bonus Per Successful Player |
|-----------------------|-----------------------------|
| 0                     | 0 (no one succeeded)        |
| 1                     | 30                          |
| 2                     | 20                          |
| 3                     | 10                          |

Players who failed their contract receive no contract bonus.

### 3. Premium Bonus

Applies only when a player made a premium bid (Declare or Reveal) this deal.

| Premium Type | If Premium Bidder Succeeded     | If Premium Bidder Failed              |
|--------------|---------------------------------|---------------------------------------|
| Declare      | Premium bidder gets **+30**     | Each opponent gets **+30**            |
| Reveal       | Premium bidder gets **+60**     | Each opponent gets **+60**            |

The opponents receive the premium bonus when the premium bidder fails **regardless of whether the opponents themselves succeeded**.

### Score Summary Per Deal

A player's score for a single deal = (tricks won) + (contract bonus, if succeeded) + (premium bonus, if applicable).

### Maximum Score in a Single Deal

A player who wins all 9 tricks, is the only player to succeed, and successfully Reveals scores: 9 + 30 + 60 = **99 points**.

### Minimum Score in a Single Deal

A player who wins 0 tricks and no bonuses apply scores **0 points**.

---

## Game Modes

### Mode 1: First to 100

- Play continues deal after deal until at least one player's cumulative score reaches **100 or more**.
- The deal in progress is always completed (scores are tallied after all nine tricks).
- The player with the highest cumulative score wins.
- If multiple players cross 100 on the same deal, the one with the higher total wins.
- See [Tiebreaking](#tiebreaking) if scores are tied.

### Mode 2: Round-Based

- Players choose a fixed number of rounds before the game begins: **3**, **6**, or **9**.
- After the chosen number of rounds, the player with the highest cumulative score wins.
- See [Tiebreaking](#tiebreaking) if scores are tied.

---

## Tiebreaking

If two or three players are tied for first place at the end of a game (in either mode):

1. All players play **one additional tiebreaker round**.
2. The tiebreaker round follows all standard rules (including trump determination based on the previous deal's results).
3. After the tiebreaker round, the tied players compare their new cumulative scores.
4. If still tied after the tiebreaker, the game is a **draw** between the tied players.

> **Note:** A draw result is the final outcome. No further tiebreaker rounds are played.

---

## Variants

> The game supports a variant system. When playing against bots, players may enable or disable variants from a variants menu. Online multiplayer uses the fixed base ruleset with no variants.

The following variants are planned or under consideration:

| Variant                    | Status        | Description |
|----------------------------|---------------|-------------|
| Declarer Chooses Trump     | Planned       | In the first deal (or when no one has a premium bid), the premium bidder names the trump suit instead of using the default no-trump / success-based formula. |
| 2-Player Mode              | Planned       | Adaptation of the base game for two players, likely using a dummy third hand. |
| 4-Player Mode              | Planned       | Adaptation for four players using an expanded deck. |
| Additional Tiebreaker Rounds | Under Review | Instead of declaring a draw after one tiebreaker round, continue playing tiebreaker rounds until the tie is broken. |

---

## Glossary

| Term           | Definition |
|----------------|------------|
| **Bid**        | The number of tricks a player intends to win, encoded by their bid-cards. |
| **Bid-cards**  | The three cards a player sets aside face down before play. Their suits determine the bid. |
| **Contract**   | The obligation to win exactly the number of tricks bid. |
| **Declare**    | A premium bid where the player reveals their bid-cards (but not their hand) at the start of play. |
| **Deal**       | One complete round of play: dealing, bidding, playing nine tricks, and scoring. Also called a "round." |
| **Follow suit**| Play a card of the same suit as the card that led the trick. |
| **Lead**       | Play the first card of a trick. |
| **No trump**   | A deal played without a trump suit. Tricks are won only by the highest card of the led suit. |
| **Premium bid**| A Declare or Reveal call, made for bonus points at additional risk. |
| **Reveal**     | A premium bid where the player reveals both their bid-cards and their entire playing hand at the start of play. |
| **Round**      | Synonymous with "deal" in this ruleset. |
| **Succeed**    | Win exactly the number of tricks bid (fulfill the contract). |
| **Trump**      | The suit that beats all other suits for the current deal. A trump card beats any non-trump card. |

---

## Design Notes (For Development)

> This section is not part of the player-facing rules. It captures implementation considerations.

- **Extensibility for player counts:** The core game loop (deal → bid → premium → play → score) is the same across 2, 3, and 4 player variants. Differences are in deck size, cards per hand, trump determination, and scoring tables. Design the game engine around a configurable player count with variant-specific overrides for these parameters.
- **Variant system:** Variants should be toggleable flags that modify specific rules. The base game logic should check variant flags at decision points rather than having separate codepaths per variant.
- **Card enforcement:** The digital game must enforce legal plays (follow suit when able). The player should never be presented with an illegal move.
- **Bid secrecy:** Bid-cards must remain hidden from other players until the end of the deal (or until a Declare/Reveal is made). In an online multiplayer context, bid information must be server-authoritative — clients should never receive other players' hidden bid data.
- **Premium bid timing:** The premium bid round happens after all players have selected their bid-cards but before any cards are played. In the UI, this should be a distinct phase.
- **Trump visibility:** The current trump suit (or "no trump") must be clearly visible to all players at all times during play.
- **Score history:** Maintain a full per-deal score breakdown (tricks, contract bonus, premium bonus) for each player, not just cumulative totals. This supports post-game review and debugging.
