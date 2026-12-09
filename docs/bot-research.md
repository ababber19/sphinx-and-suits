# Trick-Taking Game Bots: Popularity, Where the Bot Research Is, and How the Bots Evaluate Hands and Choose Cards

Oh Hell (with its many regional names) is the most widely played trick-taking game that meets all of your properties, and Wizard and Skull King are the leading commercial versions of it. The strongest bot work, and all the rigorous human-vs-bot evidence, comes from games that break at least one property: Bridge, Skat, Spades and Hearts. The bots with the best documented results against humans are NukkAI's NooK (Bridge declarer play only), Kermit (Skat) and the Bidding-in-Spades algorithm. Almost all of them are hybrids. They sample the hidden cards, search each sample with a fast perfect-information solver or MCTS, and guide or calibrate that search with statistics or networks learned from large collections of human games.

## TL;DR

- **Most popular games that meet your properties:** Oh Hell is the clear leader. Pagat calls it "perhaps the most widely played game of the family." It goes by many names: Contract or Nomination Whist in the UK, Up and Down the River in Australia and New Zealand, Boerenbridge in the Netherlands, La Podrida and Pocha in the Spanish-speaking world, Kachuful or Judgement in India, Romanian Whist, and others. Wizard (publisher claim: more than 3 million copies sold) and Skull King (top-ranked on BoardGameGeek, and heavily played on Board Game Arena) are its proprietary descendants. Estimation, which is widely played in Egypt, also qualifies. I found no evidence that Ninety-Nine is widely played.
- **Where the bot work is:** Your premise is correct. Serious bot research is concentrated on Bridge, Skat, Hearts and Spades, with smaller bodies of work on Doppelkopf, Jass and Dou Dizhu (a climbing game, not trick-taking). Exact-bid games have only two peer-reviewed Wizard papers, a few theses, student projects and hobby repositories, plus one commercial engine (NeuralPlay). None of them has controlled results against humans.
- **What works against humans:**
  - **NooK (Bridge):** won 67 of 80 ten-deal sets (83%) in comparisons against 8 world champions. This covered declarer play only, with no bidding.
  - **Kermit (Skat):** in server games it played Ron Link and Eric Luz, members of the Canadian team that won the Skat world championships in 2006 and 2008. Over about 2,300 hands it averaged 836 points to Luz's 739, and over 408 hands 876 to Link's 898. Its authors (Buro et al., IJCAI 2009) conclude it "plays roughly at the level of human experts."
  - **BIS (Spades):** won 56% of games against recreational players. The paper's own baseline, the old rule-based bidder paired with the same playing module, won 54%, so BIS's edge is about 2 points.
  - **The common architecture:**
    - Card play uses PIMC/determinization or ISMCTS, with inference that biases which hidden hands are sampled.
    - Bidding and hand evaluation use a learned or simulated estimate of trick or win probability, not search.
  - **Pure self-play deep RL** has so far been tested in these games mostly against bots. Its one documented human test (a Wizard PPO agent) showed humans quickly exploiting it.

## Key Findings

### (a) Which games meeting your properties are actually the most popular

| Game (and names) | Meets: 3+ independent players | Meets: exact bid | Trumps | Popularity evidence | Evidence quality |
|---|---|---|---|---|---|
| **Oh Hell** (Contract Whist, Nomination Whist, Oh Pshaw, Blackout, Up and Down the River, Bust, Elevator/l'Ascenseur, Boerenbridge/10 op en neer, Stich Ansagen, La Podrida, Pocha, Kachuful/Judgement, Romanian Whist; Clag is a close British relative) | Yes (3–7) | Yes | Usually trump, by a turned-up card; many variants have no-trump rounds | Pagat calls it "perhaps the most widely played game of the family" and says it is played "in most English-speaking countries under various names"; Wikipedia notes a "variant popular worldwide." On Board Game Arena (BGA) it has about 474,000 cumulative plays since September 2016 (undated live counter). NeuralPlay's Oh Hell app has 100K+ Google Play downloads. BGA forum users from Bulgaria call it "one of the top 5 card games played" there. | Moderate. It is a public-domain folk game, so there are no sales figures; the evidence is breadth of names and regions, platform counters and anecdote. |
| **Wizard** (Ken Fisher, 1984; Amigo/U.S. Games) | Yes (3–6) | Yes | Yes, plus 4 Wizards (always win) and 4 Jesters (always lose) | Current packaging and retailers say "over 3 million copies worldwide." Older packaging said over 1 million, and a local news profile said about 2 million. BGA: about 1.4 million cumulative plays (since March 2021) and 21K plays in December 2025 alone. | Sales numbers are publisher claims and have not been independently audited. |
| **Skull King** (Grandpa Beck's, 2013) | Yes (2–8) | Yes, with simultaneous bidding | Black suit is trump, plus special cards (Pirates, Mermaids, Skull King, Escapes) | BoardGameGeek: about 17K ratings, rank 286 overall. BGA: 26K plays in December 2025, and a BGG blogger said it had "more plays than any other game so far in 2025" at one point. Cumulative BGA counter is about 410–443K, but it may reflect a relaunch. | Good for online play. The publisher's "over two million games sold" covers its whole catalogue, not Skull King alone. |
| **Estimation** (Egypt and the Middle East) | Yes, scored individually in most rule descriptions | Yes, plus "risk" bonuses | Yes; the declarer sets trump through an auction | The Egyptian Bridge Federation runs an Estimation committee and calls it one of the most popular card games in Egypt; Pagat lists it as Egypt's exact-bidding game. | Moderate and regional. One secondary site describes it as a team game, which conflicts with the individual scoring in other sources. |
| **Ninety-Nine** | Yes (3) | Yes | Yes | No popularity evidence found. | It should not be on a "most popular" list without evidence. |

One point of scale: the BGA monthly figures are small next to mainstream titles. Azul logged 511K plays in the same December 2025 month in which Skull King logged 26K and Wizard 21K. BGA had 100.9 million total plays in 2025.

**Close relatives that fail one property:**
- **Spades** usually has partnerships, and it rewards making *at least* your bid, with only a light penalty for overtricks ("bags").
- **Callbreak** (Nepal and North India) is an individual game, but as commonly played its bids are minimums, not exact targets.
- **Clag** is an Oh Hell relative with bonus and penalty phases.

### (b) Where the bot work is concentrated, and which properties each game breaks

| Game | 3+ independent players? | Exact bid? | Trumps? | Size of the bot literature (from what I found) |
|---|---|---|---|---|
| Contract Bridge | No: 4 players in fixed partnerships | No: you must make *at least* the contract | Trump or no-trump | Very large, from the 1990s to now: GIB, WBridge5, Jack, Ben, NooK/αμ, and annual computer championships. |
| Skat | 3 players, but in each hand 2 defenders team up against the soloist | No: the soloist needs 61+ of 120 card points | Yes (jacks plus a suit), or Grand or Null | Large and recent: Kermit and the Alberta group, Rebstock et al. 2019–2024, Edelkamp 2019–2025. |
| Hearts | Yes (3–6, usually 4) | No bidding at all (point avoidance) | No trumps | Moderate: Sturtevant's max^n, paranoid and UCT work, TD learning, and GO-MCTS (2024). |
| Spades | Usually partnerships | Partly: a minimum bid with an overtrick ("bag") penalty | Spades are trump | Moderate: AI Factory/York ISMCTS (a commercial app), BIS bidding (2020), and Alberta work on 3-player Spades. |
| Doppelkopf | 4 players with hidden 2-vs-2 teams | No | Yes | Small: UCT (Sievers and Helmert), neural-network-guided MCTS (Dockhorn et al. 2017), an LSTM thesis. |
| Jass (Swiss) | Partnerships (in the Schieber variant) | No | Yes | Small: DMCTS, ISMCTS, DNN and rule-based comparisons (Niklaus et al.). |
| Wizard | **Yes** | **Yes** | Yes | Small: Backhus et al. 2013 (RL), Schumacher and Pleines 2022 (DQN), hobby repositories (PPO, REINFORCE). |
| Oh Hell / Judgement | **Yes** | **Yes** | Yes or no-trump | Very small: a LIACS bachelor thesis (Monte Carlo/MCTS), a Temple course project, the PANES NFSP+MCTS repository, and the commercial NeuralPlay engine. |
| Skull King | **Yes** | **Yes** | Yes | Hobby only (for example, a self-play PPO/MCTS repository); no evaluations found. |

**Conclusion on the premise:** confirmed. The methods worth studying were developed mostly for Bridge, Skat, Hearts and Spades. The exact-bid literature mostly borrows them, especially PIMC/MCTS for card play and supervised or RL trick-count predictors for bidding.

### Which bots were most effective against humans

| Bot | Game | Type of evidence | Result |
|---|---|---|---|
| **NooK** (NukkAI, 2022) | Bridge, declarer play only, no bidding | Comparison against human world champions | 8 world champions each played 10 sets of 10 deals; NooK played the same 800 deals. Both sides played as declarer against the WBridge5 bot pair as defenders. NooK won 67 of 80 sets (83%). Caveats: NukkAI organized the event itself; bidding and defence were excluded; humans and NooK never played each other directly. |
| **Kermit** (Buro, Long, Furtak, Sturtevant, IJCAI 2009) | Skat (full game) | Server games against Ron Link and Eric Luz, members of the Canadian team that won the Skat world championships in 2006 and 2008, plus bot-vs-bot tournaments | The authors conclude it "plays roughly at the level of human experts." Server results: Kermit 836 vs Eric Luz 739 average points over about 2,300 hands; Kermit 876 vs Ron Link 898 over 408 hands. Averaging 950+ points per 36-game series counts as strong club play. |
| **BIS** (Cohensius, Meir, Oved, Stern, 2020) | Spades bidding, paired with a rule-based playing module | Online play against recreational humans on a major mobile app | BIS won 56% of games against humans, against 54% for the old rule-based bidder paired with the same playing module. It bid nil more often than humans (13.6% vs 12.6% of rounds) and succeeded more often (68.8% vs 63.2%). |
| **GIB** (Ginsberg, 1999/2001) | Bridge | Historical human competition (details not verified here) | Ginsberg's JAIR 2001 abstract says GIB "is currently believed to be of approximately expert caliber, and is currently the strongest computer bridge program in the world." He names bidding as its weakest part. I did not verify specific human-match numbers. |
| **meRLin** (PPO) | Wizard | Informal play against humans, no numbers | The README reports it "is often able to win in the first few games" but that humans "adapt fast to its playstyle and exploit it." |
| **Temple Oh Hell MCTS** (2021) | Oh Hell | The two student authors, a few games each | Anecdotal only: "MCTS was able to beat me slightly in the first game." A random strategy played manually beat all three AIs. |
| **Ben** (Lorand Dali, 2022–) | Bridge | Deployed on BBO and IntoBridge against humans | No superiority claimed: "not superior over human experts or even over other bots." |
| **AI Factory Spades ISMCTS** | Spades | Commercial deployment (more than 2.5 million downloads) | Judged stronger than the earlier knowledge-based AI in bot-vs-bot play. Human-facing evidence covers perceived quality and player preferences, not win rates. |

## Details: The Approaches

### 1. Hand-crafted rules and hand-evaluation point systems

**Name and origin.** This is the baseline in every game. Examples include XSkat (rule-based Skat, no search), the "rule-based agent" in the Wizard DQN paper, AI Factory's knowledge-based Spades bidder, and the hobby Oh Hell bots that count high cards and voids and adjust by seat position.

**How it works.**
- **Bidding:** add up an expected number of tricks per card.
  - In the Wizard baseline, the bot estimates a winning probability for each card in hand and sums them to get its bid.
  - During play it compares its tricks still needed (bid minus tricks taken) with its chance of winning the current trick, and plays high or low to match.
- **A concrete, published table for trump games (from BIS for Spades, reusable in any trump game):**
  - An off-suit Ace, King or Queen wins the 1st, 2nd or 3rd round of its suit only if no opponent can trump in by then.
  - Precompute P(both opponents hold more than 0, 1 or 2 cards in the suit) given how many cards of the suit you hold. Examples: holding 5 cards, the King's value is 0.678; holding 1 card, the Ace's value is 0.994.
  - A high trump counts as one trick if it is "protected" (you hold more trumps than there are unseen higher trumps). Every trump beyond the fourth counts as a trick.
  - Short side suits with spare trumps add the probability that nobody can overtrump.
  - Sum the values, adjust for the sum of earlier bids, then round.
- **Card play:** priority rules such as "duck if over target, win cheaply if under, dump the highest losers when void."

**Strengths.** Fast, transparent and easy to tune for difficulty levels. Rules also provide inference about which hands are consistent with an opponent's bid.

**Weaknesses.**
- Brittle and hard to scale.
- The Skat literature notes that rule bidders were usually designed by programmers "who may not be game experts."
- In the Wizard paper, the rule-based agent fell clearly behind DQN in self-play accuracy and full-game wins.

**Sources.** Schumacher and Pleines (arXiv 2205.13834); Cohensius et al., "Bidding in Spades" (arXiv 1912.11323); Buro et al. IJCAI 2009 (description of XSkat).

### 2. Perfect Information Monte Carlo (PIMC) / determinization with a double-dummy solver

**Name and origin.** Levy proposed it for Bridge in 1989. Ginsberg's GIB (IJCAI 1999; JAIR 2001) was the first strong implementation. It was later used in WBridge5 and Ben (Bridge), Kermit and KNNDDSS (Skat), Sturtevant's Hearts and Spades programs, NeuralPlay's Oh Hell engine (levels 4–6), and Monte Carlo agents for Oh Hell variants.

**How it works.**
1. **Sample worlds.** Deal the unseen cards to the opponents at random. Each deal must be consistent with everything known: cards already played, revealed voids (a player who failed to follow suit has none of that suit), hand sizes and any face-up trump card. Ideally, weight the sample using inference from bids (see approaches 3 and 4).
2. **Solve each world with full information.** Run minimax or alpha-beta for each legal move, with the hidden cards treated as visible. In Bridge this is "double-dummy" analysis.
   - GIB introduced *partition search*: transposition-table entries cover sets of equivalent positions, which sharply reduces the search.
   - Kermit uses transposition tables and shallow pre-searches for move ordering. Adding the "fastest-cut-first" ordering heuristic alone cut search effort by about 40% (Buro et al., IJCAI 2009).
   - Equivalent cards are merged: for example, 7 and 8 of the same suit, or 7 and 9 once the 8 has been played, as long as the current trick doesn't make them different.
3. **Aggregate.** Choose the move with the best average score, or the one most often best, across worlds. GIB typically used about 50 sampled deals per card-play decision.
4. **Bidding by simulation.** GIB and the Oh Hell "Monte Carlo Bidding Engine" deal many hands consistent with the bidding so far, solve or play them out, and pick the bid with the best expected score. NeuralPlay's "Analyze bid" feature estimates the chance that a given bid succeeds.
5. **Adapting to exact bids.** The perfect-information search must maximize the round's *score* (exact-bid payoff), not the number of tricks, because winning extra tricks hurts. Per-player payoffs make this a multi-player search (see approach 6). In the Oh Hell and DiminishingBridge thesis, the Monte Carlo agents needed "specifically developed evaluation methods" for this reason.

**Strengths.**
- It is the backbone of most expert-level card bots: GIB, WBridge5 and Kermit.
- It is simple and anytime (stop whenever time runs out).
- It works well when information is revealed quickly and late tricks dominate.

**Weaknesses.**
- **Strategy fusion:** the bot assumes it can play a different card in each sampled world, which is impossible when it doesn't know which world is real.
- **Non-locality.**
- It never plays to gather information, and it tends to defer guesses.
- Solving open-hand positions underestimates hidden-information effects. For example, double-dummy analysis predicts almost every unsafe Skat null game as lost, because the defenders "see" the weakness.
- It is expensive: thousands of solver calls per move. Kermit could run its bidding evaluator on only 160 states per second, too slow to weight hundreds of thousands of hands, which forced a cheaper, table-based approach to inference.

**Sources.** Ginsberg, JAIR 14 (2001) 303–358 (arXiv 1106.0669); Ginsberg IJCAI-99; Buro et al. IJCAI 2009; Cazenave and Ventos (arXiv 1911.07960, on PIMC's flaws); NeuralPlay Oh Hell help page; Snelleman, LIACS BSc thesis 2020 (DiminishingBridge / Oh Hell).

### 3. Learned table-based evaluation plus Bayesian inference over hidden hands (Kermit)

**Name and origin.** Kermit, for Skat, from the University of Alberta (Buro, Long, Furtak and Sturtevant, IJCAI 2009; Long's 2011 PhD thesis).

**How it works.**
- **Evaluation model (GLEM, the Generalized Linear Evaluation Model).** The evaluation is e(s) = l(Σ wᵢ·fᵢ(s)), using a logistic link function. Each feature is a lookup T[h₁(s)]…[hₙ(s)] into a multi-dimensional table indexed by cheap bit-operation functions of the cards.
- **Training data.** Tables and weights were fit on 22 million unfiltered human games from a German Skat server.
- **Bidding (the "10+2 evaluation").** It estimates the soloist's win probability for each game type, given the 10-card hand, the 2 discarded cards and the seat position.
  - **Null games:** a 256-entry table rates each suit's card pattern for safety, and the four suit values are multiplied together, assuming independence.
  - **Trump games:** logistic regression over four features: card points and tricks in side suits, and card points and tricks in trumps.
  - **Indexes behind those features:** each suit's card pattern (2⁷ or 2¹¹ patterns), a trump-length context (≤5 trumps or more), the number of opponents' Aces and Tens that could be trumped (capped at 3), and the number of the soloist's high cards vulnerable to trumping (capped at 2).
  - **Filling the tables:** each table entry is estimated by scanning human tricks. For example, holding ♥KQ and losing the ♥Q to an opponent's ♥A counts as −14 points, −1 trick and −1 high card for that pattern.
- **Bid decision.** An expectimax tree runs over the declarer's choices (pick up the skat or play hand, 6 game types, 66 possible discards) and over 231 possible skat deals: up to 92,862 leaves, in a fraction of a second. Kermit bids if the root win probability is at least B = 0.6, a value tuned in self-play.
- **Inference during play.**
  - Estimate P(world | move) ∝ Πᵢ P(fᵢ | move)/P(fᵢ), where the fᵢ are features of the hidden hand such as suit lengths and high-card counts, and the probabilities come from offline bidding data.
  - Sample worlds that are consistent with voids, then reweight them by these probabilities before running PIMC.
  - As a defender, it conditions on the announced contract, which says more than the bid did.
- **Results (bot vs bot).** Over 36-game series (the standard tournament length):
  - Card play only: Kermit with soloist and defender inference scored 996 vs 779 for Kermit with no inference; 1201 vs 519 against XSkat; 1012 vs 710 against KNNDDSS.
  - Full game: 1188 vs 629 against XSkat; 1031 vs 501 against KNNDDSS.
- **Results against humans:** see the table above.

**Strengths.**
- It evaluates hands with imperfect information directly (learned from real outcomes), avoiding the double-dummy optimism problem.
- Very fast, which makes heavy search affordable.
- Showed that "training on data from average human players can result in expert-level playing strength."

**Weaknesses.**
- Needs a large corpus of human games.
- The features must be designed by hand for each game.
- Inference assumes the features are independent.
- The "hand game" branch of the bidding tree lets the soloist "know" the skat, which makes it optimistic.

**Sources.** Buro, Long, Furtak and Sturtevant, IJCAI 2009, pp. 1407–1413; Furtak and Buro, recursive IIMC (2013); Long, PhD thesis (2011).

### 4. Supervised imitation policies and policy-based inference (Skat)

**Name and origin.** Rebstock, Solinas, Buro and Sturtevant (University of Alberta), IEEE CoG 2019: "Learning Policies from Human Data for Skat" (arXiv 1905.10907) and "Policy Based Inference in Trick-Taking Card Games" (arXiv 1905.10911). Solinas et al. added "Improving Search with Supervised Learning" (AAAI 2019).

**How it works.**
- **Imitation networks.** A separate deep network is trained, by supervised learning on human server games, for each decision before card play (bidding, pickup, game declaration, discard).
  - Simple strategies take the most probable human action (called DI.M).
  - A stronger expected-value variant ("MLV") lets the developers tune how aggressive the bidder is and declares games by expected value. It handles rarely seen state-action pairs. The authors report it as the new state of the art for pre-card-play decisions.
- **Card-play networks.** Six networks imitate human card play: soloist and defender versions for each of Grand, Suit and Null.
- **Policy Inference (PI).** Assume the opponents follow the human-trained policy π. For each sampled world, compute its reach probability as Π over history of π(observed action | the information state implied by that world). Use those weights to resample worlds for PIMC. This replaces Kermit's table-based inference and covers both bids and card plays.
- **Evaluation.** 5,000 matches per game type (suit, grand, null) against baselines, card play only, using bids and declarations taken from held-out human games. PI "vastly improves the inference" and makes Kermit stronger.

**Strengths.** A principled Bayesian treatment of beliefs that uses every observed action. It captures human tendencies, so it fits human opponents well.

**Weaknesses.**
- Requires large human datasets.
- Imitation caps strength near human level.
- PI is expensive: it scores many worlds through a network.
- Inference is only as good as the assumed opponent model.

**Sources.** arXiv 1905.10907; arXiv 1905.10911 / IEEE CoG 2019; Rebstock, MSc thesis, University of Alberta 2019.

### 5. MCTS for hidden information: determinized UCT and Information Set MCTS (ISMCTS)

**Name and origin.**
- UCT in multi-player games: Sturtevant 2008, with Hearts, Spades and Chinese Checkers.
- ISMCTS: Cowling, Powley and Whitehouse, IEEE TCIAIG 2012, with Dou Di Zhu, Lord of the Rings: The Confrontation, and Spades.
- Deployed commercially in AI Factory Spades (Whitehouse et al., AIIDE 2013).
- Also used for Doppelkopf (Sievers and Helmert), Jass (Niklaus et al.) and Oh Hell student projects.

**How it works.**
- **Determinized UCT** builds a separate UCT tree for each sampled deal and combines their statistics at the root. In Dou Di Zhu: 40 determinizations × 250 iterations.
- **ISMCTS (single-observer)** builds one tree whose nodes are the searching player's *information sets*. Each iteration:
  1. Sample a determinization consistent with the root information set.
  2. Descend the tree, restricted to actions that are legal in that determinization. The selection formula accounts for the fact that each action is only sometimes available: UCB uses the number of times the action was available, not the parent's visit count.
  3. Expand one node, run a random or heuristic playout, and back up the result.
- **Multiple-observer ISMCTS** keeps a tree for each player, which handles partially observable opponent moves.
- **Multi-player payoffs:** use vectors of rewards, with each player maximizing their own share, as in max^n.
- **Results.** In Dou Di Zhu, ISMCTS (10,000 iterations) and determinized UCT both significantly outperformed AI Factory's commercial flat Monte Carlo agent over 1,000 games each. When that agent was given 100× its commercial number of iterations, the differences disappeared.
- **Commercial Spades.** AI Factory used ISMCTS for its 4- and 5-star levels but kept knowledge-based *bidding*, because MCTS "is poor at making bidding decisions." They added heuristic knowledge to remove blunders that humans perceived as weak play.
- **Human-like play.** Baier et al. (IEEE ToG 2018) trained networks to predict human moves in Spades (67.8% accuracy) and used them to bias MCTS toward human-like play.
- **Hearts.** Sturtevant's UCT played "slightly better than existing programs in Hearts" and on a par in Spades. He showed that UCT in multi-player games computes a mixed-strategy equilibrium, whereas max^n computes a pure-strategy one. His free Hearts program used Monte Carlo sampling of opponents' hands with UCT.

**Strengths.**
- Anytime and needs little domain knowledge.
- ISMCTS shares statistics across worlds, which reduces (but does not eliminate) strategy fusion.
- Proven in a shipped commercial game.

**Weaknesses.**
- Weak at bidding. Every deployed system found used another method to bid.
- Playouts need heuristics to avoid blunders that look obvious to humans.
- Still assumes the hidden cards are sampled uniformly unless an inference model is added.
- No convergence guarantees in multi-player games.

**Sources.** Cowling, Powley and Whitehouse 2012 (IEEE TCIAIG 4(2):120–143); Whitehouse, Cowling, Powley and Rollason, AIIDE 2013; Whitehouse PhD thesis (York); Sturtevant, "An Analysis of UCT in Multi-Player Games" (CG 2008 / ICGA J.); Baier et al. 2018.

### 6. Multi-player minimax: max^n, paranoid and their pruning

**Name and origin.** Max^n (Luckhardt and Irani), paranoid (Sturtevant and Korf 2000), and speculative and last-branch pruning (Sturtevant, IJCAI 2003). Tested on Hearts and Spades.

**How it works.**
- **Max^n:** each leaf returns a payoff vector, and at each node the player to move picks the child that maximizes their own entry. Tie-breaking rules matter.
- **Paranoid:** assumes all opponents are working together against you. This reduces the game to two players, so ordinary alpha-beta pruning applies and the search goes deeper.
- In card games both are run on perfect-information samples, as the inner solver in PIMC.
- **Soft-max^n and prob-max^n** add opponent modelling: partial orderings of outcomes, or probabilities over opponent types.

**Strengths.** Clean theory. Max^n directly represents "everyone for themselves," which is the structure of exact-bid games. Paranoid gives deeper search.

**Weaknesses.**
- Max^n allows little pruning.
- Paranoid's assumption of a coalition is wrong in independent-play games.
- **Conflicting reported results:**
  - Sturtevant's comparison paper: paranoid outperforms max^n "by a lesser amount in Hearts" and they are "evenly matched in Spades."
  - His thesis tables for 4-player Hearts: paranoid averaged 8.81 points per game and speculative max^n 5.34. In Hearts fewer points is better, so max^n won there.
  - The setups differ, and I could not reconcile them. Treat the choice of opponent model as something to test empirically.
- In simplified 3-player Spades, both algorithms "barely" beat a hand-made heuristic.

**Sources.** Sturtevant, "A Comparison of Algorithms for Multi-Player Games" (CG 2002); Sturtevant, "Last-Branch and Speculative Pruning Algorithms for Max^n" (IJCAI 2003); Sturtevant, UCLA PhD thesis.

### 7. αμ search and the NooK neurosymbolic system (Bridge)

**Name and origin.** αμ: Cazenave and Ventos (NukkAI / Paris-Dauphine), arXiv 1911.07960 and IJCAI 2020, with Pareto-front optimizations at CoG 2021. NooK is NukkAI's hybrid system, demonstrated in March 2022.

**How it works.**
- **αμ:**
  - An anytime search over a set of sampled worlds, where M is the search depth in declarer moves.
  - At the declarer's (Max) nodes it **must play the same card in every world** that is still valid. This removes strategy fusion.
  - At defenders' (Min) nodes it lets them respond optimally in each world: a conservative assumption that the opponents can see everything.
  - Each node's value is a set of vectors (win or loss in each world), pruned to a Pareto front. Leaves at depth M are evaluated with a double-dummy solver.
  - With M=1 it reduces to PIMC, and larger M fixes more of PIMC's errors. Authors' result: it outperforms PIMC in Bridge card play.
- **NooK:**
  - Press accounts describe a "white box" hybrid: symbolic rules of the game plus learning from play.
  - Fortune reports that its neural networks are used "mostly to figure out the opening strategies." Co-founder Véronique Ventos says it could learn from about 200 examples. That is a developer claim and has not been verified.
  - NukkAI has not published a full architecture paper for NooK that I could verify. The αμ papers by its co-founder are the closest primary source.

**Strengths.**
- Fixes PIMC's best-known flaw.
- Explainable.
- Strongest documented human-comparison result in any trick-taking game.

**Weaknesses.**
- The cost grows quickly with depth.
- Assuming omniscient defenders is pessimistic.
- So far only declarer play has been shown. Bidding and defence were explicitly out of scope.

**Sources.** Cazenave and Ventos, arXiv 1911.07960; Cazenave, Legras and Ventos, CoG 2021; coverage of the NooK challenge in Fortune, The Guardian and Singularity Hub (April 2022).

### 8. Neural networks plus double-dummy solving (Ben, open-source Bridge)

**Name and origin.** Ben, by Lorand Dali (open source, GPL-3.0, 2022–; github.com/lorserker/ben). It is deployed as "Ben on BBO" and on IntoBridge.

**How it works.**
- Separate neural networks handle bidding (recurrent/LSTM over the auction), the opening lead, card play, and a "bid info" network.
- The bid-info network predicts the hidden hands' shapes and high-card points from the auction. It is used to deal *biased* samples for simulation.
- **Bidding:**
  - The network proposes candidate calls (its "insta_score").
  - Candidates above a threshold are checked by sampling deals consistent with the auction.
  - Each candidate is evaluated by double-dummy solving or by a neural double-dummy estimator.
- **Card play:**
  - Ben originally ran PIMC with the DDS solver.
  - The BBO version added a play engine that does not rely on double-dummy analysis. It uses double-dummy analysis only when the hidden hands are nearly known (late in the hand, after a revoke-free show-out, or after a very descriptive auction).
  - It also added "human-like play" trained on 100 million ACBL hands played by human pairs on BBO.
- The bidding model was first trained to imitate GIB, then retrained on Ben's own games (a form of bootstrapping).

**Strengths.** Fully open and reproducible. Shows how a learned belief model can feed a sampler.

**Weaknesses.** The author says it is "not superior over human experts or even over other bots." It is tied to bidding systems learned from other bots.

**Sources.** github.com/lorserker/ben; BBO news, "About Ben on BBO"; computerbridge.se Ben page.

### 9. Deep reinforcement learning from self-play (the main body of exact-bid work)

**Name and origin.**
- Wizard DQN: Schumacher and Pleines, IEEE CoG 2022, arXiv 2205.13834, code at github.com/jonas-schumacher/drl-pomdp.
- Wizard model-based RL: Backhus, Nonaka et al., IEEE GCCE 2013.
- meRLin (PPO, Wizard).
- wizard-rl (REINFORCE).
- PANES, which combines NFSP and MCTS (Judgement/Oh Hell).
- SkullKI (PPO and MCTS, Skull King).
- In non-exact-bid games, the Batak work (supervised bidding plus Monte Carlo RL for play) and RLCard environments (DQN, NFSP, Deep Monte Carlo) are cited as related work.

**How it works (Wizard DQN, 4 players, 15 rounds).**
- **Problem setup.** Each round is two interleaved partially observable decision problems:
  - Bidding is a one-step decision.
  - Play is a multi-step decision.
- **Observations.**
  - Bidding input (one-hot): own cards, seat position, trump suit, earlier bids.
  - Play input adds: tricks taken so far, position in the trick, the suit to follow, and the highest card in the current trick.
- **Networks.**
  - One pair of fully connected networks per round size (r = 1…15), each with three hidden layers.
  - Illegal cards are masked out.
  - Reward: the round's points (+20+10·bid if exact, −10·|bid−tricks| otherwise), normalized to [0,1] and shared by the bidding and play networks.
- **Training (self-play).**
  - All 4 seats share one network and one replay buffer.
  - The network is trained every 10 rounds, and 10% of the target network is replaced every 20 rounds.
  - Hyperparameters: γ=1.0; ε decayed exponentially from 1.0 to 0.01 over 90% of training; replay buffer 300k (bidding) or 600k (play); batch size 1024; Adam optimizer; learning rate 5e-4; ReLU activations.
  - The authors stress that large buffers and batches were vital.
- **Results (bot vs bot only).**
  - Exact-bid accuracy of 66–87% in self-play. The curve is U-shaped: 87% in round 1, about 65–67% in middle rounds, about 80% in round 15.
  - One DQN agent against three rule-based agents won 80% of 10,000 full games. Against random agents, DQN won more than 99.9%.
  - Bidding later in the order clearly helps, because the agent sees earlier bids.
- **Negative results.**
  - An LSTM summary of the game history did not help.
  - A tree search over sampled states (uniform, or from a learned state estimator with hidden layers [200, 200, 300]) did not beat plain DQN.
  - With the true state, accuracy reached up to 99% in late rounds, so the gap is the value of the hidden information.
  - Wizard is not strictly competitive: rule-based agents scored *better* when more DQN agents were at the table.

**Other systems.**
- **Backhus et al. 2013.** A multi-layer perceptron trained by supervised learning to predict tricks actually won, used for bidding. Play used model-based RL, with an MLP evaluating sampled next states. Reported win share rose from 0% to about 25.68% in 4-player games, against other agents.
- **wizard-rl (REINFORCE).** The bid policy collapsed: within a few hundred updates it stopped distinguishing hands and never bid above 6 tricks in 20-card rounds, where the expectation is 6.67. The fix was to treat the bid as a *prediction*: an expected-value bidding rule on top of a learned trick predictor. The developer reports self-play scores around 205–210.
- **PANES (Judgement).** NFSP combined with MCTS at decision time. It uses a 454-dimensional observation (hand bitmask, trump, bids, tricks, the current-trick slots, played-card history, phase, and hand-strength heuristics), the hook rule, and ±1 contract-hit rewards. The README reports no results against humans.
- **meRLin.** PPO for card play plus a separate trick-prediction network. It is the only RL agent found with any human test, and only a qualitative one.

**Strengths.** Needs no human data. Learns the exact-bid coupling between bidding and play end to end. Very fast once trained.

**Weaknesses.**
- Non-stationary multi-agent training.
- Bidding collapse.
- Separate networks per hand size.
- Evaluated only against weak baselines.
- The one human test showed rapid human adaptation and exploitation.
- No published exact-bid RL agent has shown strength against human experts.

**Sources.** arXiv 2205.13834; Backhus et al., GCCE 2013 (DOI 10.1109/GCCE.2013.6664846); github.com/JonathanSierks/wizard-rl; github.com/cmwaters/wizard_rl_agent; github.com/Jotunn9025/Trick-Taking-Card-Games (PANES); github.com/jAc0bll/SkullKI.

### 10. Monte Carlo heuristics with a supervised calibration layer for bidding (BIS, Spades)

**Name and origin.** Bidding-in-Spades (BIS), from Technion, Ben-Gurion University and PARC (Cohensius, Meir, Oved and Stern), arXiv 1912.11323.

**How it works.**
- **Regular bid ("regularTakes").** The rule-plus-probability-table count from approach 1, adjusted by the sum of earlier bids.
- **Nil value.**
  - Assume suits are almost independent: P(nil) ≈ Π over suits of P(no trick in that suit | cards held in that suit). Only the three lowest cards per suit are treated as dangerous.
  - Each suit holding's probability is precomputed by dealing the rest of that suit 100,000 times.
  - A factor of ×1.15 is applied for a void.
- **Calibration ("success curves").** A supervised model maps (nil value, earlier bids) to the actual nil success rate. It was learned from 2 million rounds of online games played in December 2018, each with three bots and one human, using only rounds where the agent bid nil.
- **Decision.** Bid nil if 100·p − 100·(1−p) exceeds a threshold (25 points by default, moved at the end of the game); otherwise bid regularTakes.
- **Results.** See the table above: 56% of games won against humans, against 54% for the old rule-based bidder paired with the same playing module.

**Strengths.** Turns a cheap heuristic into a calibrated probability using real outcomes. Treats bidding as a choice of goal, which matters directly in exact-bid games. Can be plugged into any playing module.

**Weaknesses.** Assumes suits are independent, which breaks when players are void. Needs gameplay logs. Focuses on the nil-or-not decision.

**Sources.** Cohensius, Meir, Oved and Stern, "Bidding in Spades" (ECAI 2020 / arXiv 1912.11323).

### 11. Neural networks guiding MCTS (Doppelkopf, Jass)

**Name and origin.**
- Doppelkopf: Sievers and Helmert (UCT with card-assignment generation); Dockhorn et al. 2017 (neural network decision heuristic); Obenaus (LSTM next-card prediction).
- Jass: Niklaus et al. (AAAI-20 RLG workshop and master's thesis).

**How it works.**
- **Doppelkopf.** A feed-forward network classifies expert moves.
  - Inputs: 384 dimensions (cards in hand, cards played and so on, over a 48-card deck).
  - Outputs: 24, one per card type.
  - Trained on moves recorded from an online Doppelkopf platform.
  - It replaces random rollouts inside UCT by predicting probable plays.
- **Jass.** A deep network is trained for three tasks: the action, the value, and the *card distribution* (which player holds which card).
  - P-DMCTS and P-ISMCTS draw their determinizations from that predicted distribution instead of uniformly.
  - The comparison covers DMCTS, ISMCTS, DNN-only, value-network and rule-based bots.

**Strengths.** Learned rollouts and belief sampling substantially improve plain MCTS at low cost.

**Weaknesses.** Needs expert game logs. The Jass authors note that "super-human performance has not yet been achieved" in card games of this type.

**Sources.** Dockhorn et al. 2017; Sievers and Helmert, "A Doppelkopf Player Based on UCT"; Niklaus et al., AAAI-20 RLG workshop paper; Schumacher and Pleines (on Obenaus).

### 12. Generative Observation MCTS with transformers (GO-MCTS)

**Name and origin.** Rebstock, Solinas, Sturtevant and Buro, arXiv 2404.13150 (2024). Tested on Hearts, Skat and The Crew.

**How it works.**
- A transformer is trained as a generative model of *the next observation*, given the agent's observation history. It treats game logs as sequences, much like language.
- MCTS then runs directly in observation space. The transformer generates opponents' moves and new observations, initial values, final outcomes and move legality, so no world ever needs to be determinized.
- Training uses iterative, population-based neural fictitious self-play, with no human data.
- The authors report results they describe as promising in all three games, against bots only.

**Strengths.** Avoids enumerating information sets and the strategy fusion that comes with sampled worlds. One framework works across several games.

**Weaknesses.** Heavy compute for training and for inference at decision time. The authors note implementation work is still needed before interplay with humans can be studied. No human evaluation.

**Sources.** arXiv 2404.13150.

### 13. Statistical "outer-learning" winning tables (Skat, generalizable)

**Name and origin.** Stefan Edelkamp (Charles University), "Outer-Learning Framework…: A Case Study in Skat," AAAI-format paper, arXiv 2512.15435 (December 2025). Builds on his 2019–2024 Skat work, which was later generalized to Belote, Schafkopf, Euchre, Tarot, Doppelkopf and Spades.

**How it works.**
- **Pick a question Q**, for example "what is the win probability of this game type with these 12 cards?" or "which card should a defender open with?"
- **Choose a small set of relevant winning features** (taken from Skat expert Gößl's book).
- **Hash games into buckets.** Pack each game's feature vector into an integer with a perfect hash, then keep (games won, games played) counts in each bucket.
- **Use layered tables.** A foreground table holds the full feature set; a background table with fewer features is used when a bucket is empty.
- **Outer-learning loop.**
  - The tables start from a corpus of human games.
  - The AI then plays millions of self-play games, which are recorded in a PGN-like notation and merged into the tables.
  - Quality is measured as agreement with an open-card solver's result.
  - No neural networks are involved.

**Strengths.** Cheap, interpretable and incremental. Aimed at the early-game decisions (bidding, game choice, discards, opening leads) where search is weakest.

**Weaknesses.**
- Features must be designed by hand.
- Tables can be sparse.
- Measured against a solver, not against humans.

**Sources.** arXiv 2512.15435.

### Approaches searched for but not found in this domain

- **Counterfactual regret minimization (CFR):** I found no CFR-based trick-taking bot. Niklaus et al. note that CFR's guarantees apply to two-player games and that it converges slowly compared with MCTS. Edelkamp calls equilibrium methods "inaccurate or computationally infeasible" for early-game play in these games.
- **Evolutionary or genetic methods:** none found in the sources reviewed. This is a gap in my search, not proof that they don't exist.
- **AlphaZero-style search with a policy and value network:** not found for exact-bid games. GO-MCTS is the closest example.
- **Very recent work:** a December 2026 Skat paper, "Mixed Canonical League Play for Skat" (arXiv 2612.10070), uses a search player as teacher, examiner and benchmark. I saw only its title and reference list, so its details are unverified.

## Summary Comparison

| Approach | Main games | Computational cost (runtime / training) | Accuracy / strength evidence | Complexity to implement |
|---|---|---|---|---|
| Hand-crafted rules and point-count evaluation | All (XSkat, Wizard baseline, Spades bidders) | Negligible / none | Weakest in every comparison: XSkat 519 vs Kermit 1201; Wizard rule agent loses about 80/20 to DQN | Low |
| PIMC + double-dummy solver | Bridge (GIB, WBridge5), Skat, Hearts, Oh Hell (NeuralPlay) | High at runtime (many solver calls per move) / none | Expert-level backbone (GIB, Kermit); known strategy-fusion errors | Medium (a fast solver is the hard part) |
| Learned tables (GLEM) + Bayesian inference (Kermit) | Skat | Low per evaluation, plus PIMC / offline fitting on 22M games | Expert-level against world-class humans; inference adds about 200 points per series | Medium–high (feature design, data) |
| Imitation policies + policy inference | Skat | High (network calls per world) / supervised training on server logs | State of the art for pre-card-play; improved Kermit's card play | High |
| ISMCTS / determinized UCT | Spades (commercial), Dou Di Zhu, Hearts, Doppelkopf, Jass | Medium–high, anytime / none | Beat commercial knowledge-based AIs; weak at bidding | Medium |
| max^n / paranoid | Hearts, Spades (research) | High (little pruning in max^n) / none | Barely beats heuristics in simplified Spades; mixed results in Hearts | Medium |
| αμ / NooK | Bridge declarer play | Very high (grows with depth M) / NooK's learning parts undisclosed | Best human-comparison result (83% of sets against 8 world champions), declarer only | High |
| NN + DDS hybrid (Ben) | Bridge | Medium–high / supervised training on GIB and human hands | Decent; developer says it is not superior to experts or other bots | High (but open source) |
| Self-play deep RL (DQN, PPO, REINFORCE, NFSP) | Wizard, Oh Hell, Skull King | Very low at inference / high training cost, unstable | 66–87% exact-bid accuracy in Wizard self-play; humans exploited the one tested agent | Medium (bidding collapse is a known pitfall) |
| Monte Carlo heuristic + supervised calibration (BIS) | Spades bidding | Low at runtime / precomputed tables plus logs | Won 56% against recreational humans (vs 54% for the old rule-based bidder with the same playing module) | Low–medium |
| NN-guided MCTS (rollouts and belief sampling) | Doppelkopf, Jass | Medium–high / supervised on expert logs | Better than plain MCTS; not superhuman | Medium–high |
| GO-MCTS (transformer) | Hearts, Skat, The Crew | Very high / large self-play training | Promising, bot-vs-bot only | Very high |
| Outer-learning winning tables | Skat (generalizable) | Very low at runtime / large self-play generation | Better agreement with solver results; no human test | Low–medium |

## Recommendations

- **Treat bidding and card play as separate problems with separate methods.** That is the most consistent lesson across Bridge, Skat, Spades and Wizard.
  - In every strong system, bidding comes from an evaluation of the hand's trick or win probability: learned tables (Kermit), Monte Carlo plus calibration (BIS), networks plus simulation (Ben, GIB), or a supervised trick predictor (Wizard).
  - Card play comes from sampling plus search. MCTS-style bidding failed in the deployed Spades engine, and pure RL bidding collapsed in a Wizard implementation.
- **For exact-bid games, predict a distribution over trick counts, then choose the bid.** The lesson from the REINFORCE "bidding collapse" fix and from BIS's expected-value rule: predict P(k tricks) for each k, then pick the bid that maximizes expected score given seat position and earlier bids (or, with the hook rule, the allowed bids). Don't learn the bid as a raw action.
- **Make card play maximize the round score, not tricks.** Use PIMC or ISMCTS whose leaf payoff is each player's exact-bid score, use max^n-style payoff vectors, and weight the sampled worlds by inference from bids and earlier plays. Kermit's gains from inference (996 vs 779 points per series) are the clearest measured payoff of any single component.
- **Expect to need human data or careful opponent modelling to beat humans.** Every bot with positive human results drew on human data, either to calibrate (Kermit, BIS, Ben) or to model opponents. The one pure self-play agent tested on humans was exploited after a few games.

## Caveats

- **Popularity data is weak for folk games.** Oh Hell has no sales channel. The BGA counters are undated live figures, and the monthly lists are one blogger's compilation. Wizard's "3 million" and Grandpa Beck's "two million games" are publisher marketing claims.
- **NooK's result is real but narrow, and was organized by its developer.** It covered declarer play only, with no bidding or defence, and humans and NooK were compared on the same deals rather than playing each other. No peer-reviewed NooK system paper was verified.
- **Kermit's human evidence comes mostly from its authors, plus one small outside test.** Their conclusion of "roughly expert level" rests on server averages with large standard deviations (for example ±101 points over 408 hands against Ron Link). The same paper reports that German expert Dr. Rainer Gößl (skatfox.com) averaged 751 to Kermit's 1218 over 49 games, which the authors call "not being statistically significant by itself."
- **No exact-bid bot has a controlled human evaluation.** Every human-vs-bot claim for Oh Hell, Wizard or Skull King found here is anecdotal or qualitative. Developer and README claims (NeuralPlay's "strong AI," wizard-rl's scores, PANES) are not independently verified.
- **The max^n vs paranoid results in Hearts conflict across Sturtevant's own publications**, as noted in approach 6.
- **Search coverage:** I could not open some sources in full (the full Backhus paper, the GO-MCTS results tables, the meRLin report). Details from them come from abstracts, snippets and secondary citations.