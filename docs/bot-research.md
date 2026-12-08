# Trick-Taking Bot Architectures: A Survey of Hand Evaluation, Bidding, Card Play, Inference and Exact-Bid Handling, Mapped to Ninety-Nine

The strongest trick-taking bots that have been published (GIB in Bridge, Kermit in Skat, NeuralPlay's top Oh Hell levels) share one architecture: a fast static evaluator for bidding, plus determinized search for card play over sampled hidden deals, weighted by inference from the bidding and play so far. Exact-bid games add one requirement on top of this: the evaluator and the search must model the whole distribution of trick counts (P(exactly k)), not just the expected or maximum number of tricks. This report surveys how each technique family does this. Per your instructions, it ends with a comparison table and makes no build recommendation.

## TL;DR
- **The dominant approach is a split architecture.** Bidding uses a static evaluator: hand-written point counts, or learned regressors/classifiers trained on human or simulated games, as in Kermit's logistic-regression "10+2" evaluator and Spades BIS's learned success curves. Card play uses Perfect Information Monte Carlo (PIMC) or MCTS over sampled deals, made stronger by inference. Fixes for PIMC's known flaws (αμ, Recursive IIMC, ISMCTS) and learned approaches (self-play RL, CFR, transformer planning) are the research frontier. Deep RL has so far succeeded mainly in simpler exact-bid games like Wizard.
- **Exact-match games have been handled in five ways:**
  - predicting a distribution over trick counts and bidding the best expected score;
  - simulating P(bid made) for each candidate bid (NeuralPlay's "Analyze bid");
  - fixed thresholds on success probability (Kermit, Spades nil);
  - suit-independent probability tables for zero-trick bids (Spades nil, Skat null);
  - end-to-end RL on the deal score, from which ducking (deliberately losing tricks) emerges.

  Bots that ignore the exact-match goal fail badly: in Amend & Zach's Temple University CIS5603 project (2021), a tree-search Oh Hell bot that always bid the maximum hand size averaged 18 points in a 9-round game, versus 44 for a random player.
- **Ninety-Nine has no published bot or AI analysis.** The only strategic source is Parlett's own advice ("if in doubt, bid three"; discard middling cards; keep A/K as winners and 7/6 as losers). Its small size (27 played cards, 9 tricks, at most 220 discards) makes exhaustive per-discard evaluation and full-depth determinized search cheap compared with Bridge or Skat. The hard parts are specific to this game:
  - choosing the bid and shaping the hand happen in one action (the discard);
  - three independent players, so it is not a two-sided zero-sum game;
  - six hidden, never-played opponent bid-cards that encode the opponents' targets;
  - premium bids that align both opponents against the premium bidder.

## Framing: What Makes Ninety-Nine Different (my analysis, not from a source)

- **Coupled bid/hand decision.** In Bridge, Spades, Oh Hell and Wizard the bid is a number chosen *about* a fixed hand. In Ninety-Nine the bid is the suit-sum of the three discards, so each of the C(12,3)=220 discards produces both a bid value and a different 9-card playing hand. The evaluator therefore has to score (hand, bid) pairs, not hands. Skat's discard-and-declare step, where Kermit evaluates the hand together with the discarded cards and the game type, is the closest published analogue.
- **The size of the hidden-information space.** From one seat, 24 cards are unknown: 9+9 in opponents' playing hands and 3+3 in opponents' bid-cards. Ignoring inference, that is 24!/(9!·9!·3!·3!) ≈ 1.3×10^11 consistent layouts (my arithmetic).
  - Sampling an opponent's 3 bid-cards fully determines that opponent's bid.
  - So every sampled world also contains the opponents' targets.
  - The prior over worlds should therefore be weighted by how likely each opponent was to choose that discard from that 12-card hand. This is policy-based inference, discussed below.
- **Three independent players with a general-sum payoff.**
  - The contract bonus of 30/20/10 shrinks as more players succeed, so causing *any* opponent to fail is worth points (objective b).
  - Premium-bid bonuses go to *each* opponent when the premium bidder fails. This turns the two opponents into a natural coalition against a Declarer or Revealer.
  - Next deal's trump depends on how many players succeeded, which links deals together (objective c).
- **Small perfect-information subproblem.** With 27 cards and 9 tricks, a full perfect-information solve of one sampled world is far cheaper than a 52-card Bridge double-dummy solve. For a game this small, full-depth determinized search, and even recursive or αμ-style corrections, are computationally plausible. This is my inference; it has not been measured.

---

## Approach 1: Hand-Written Point-Count and Trick-Count Evaluators

**Origin:** Bridge (Milton Work 4-3-2-1 high-card points, distributional points, Losing-Trick Count dating to 1910–1930s, quick tricks), Spades bidding books, Parlett's Ninety-Nine strategy notes.

**How it works:**
- **Additive card values.** Each card gets a weight (A=4, K=3, Q=2, J=1), with adjustments: unsupported honours count less (e.g. a singleton K counts 2 instead of 3), and short suits add points (doubleton 1, singleton 2, void 3).
- **Losing-Trick Count.** Count the losers in each suit (at most 3 per suit, fewer for each A/K/Q held). Expected tricks for a partnership ≈ 24 − combined losers. It is mainly valid when a trump fit exists.
- **Rule-based Spades bidders.** Examples are the Master Spades "simple bidding" scheme and Cardgames.io's bidder: Aces, non-singleton Kings and the Q♠ count one trick each; each spade beyond the third counts a trick; adjustments for voids and singletons.
- **Parlett's Ninety-Nine heuristics** (the only Ninety-Nine-specific source found):
  - "There are three players and nine tricks. Therefore: if in doubt, bid three."
  - Diamonds and spades are more likely to be discarded as bid-cards, so clubs and hearts usually go round at least twice without being ruffed.
  - Middling cards are unreliable either way: discard Jacks, Tens and Nines, keep Aces and Kings as winners and Sevens and Sixes as losers.
  - If no sensible bid exists, discard cards whose absence "is most likely to upset everyone else", such as the top trumps.
  - Lead a middling card early "to clarify the situation".
  - Declare at no-trump only if you have the lead or a "cast-iron bid of zero".

**Strengths:** No compute; interpretable; a sensible baseline and good input features for learned models.

**Weaknesses:**
- They estimate an expected or likely trick count, not a distribution.
- They ignore card interactions and the opponents' likely holdings.
- Weights are tuned for 52-card, 4-player partnership games.
- In the Spades BIS study, the book-based "Master Spades" bidder lost about two-thirds of games to the learned bidder: BIS's win rate against it was 66.9–67.7%.

**Applicability to Ninety-Nine:**
- (a) Contract probability: weak alone. A hand with high expected tricks but high variance is penalised only through ad hoc rules. Parlett's "keep extremes, discard middles" rule is effectively a variance-reduction heuristic that matches the exact-match objective.
- (b) Expected points: cannot represent setting opponents or premium bonuses.
- (c) Game win: none.
- What must change: rescale card weights for a 36-card, 9-trick, 3-player deck, and model trump survival when diamonds/spades are likely discarded. Best used as features for Approach 2.

**Sources:** Wikipedia "Honor point count" and "Losing-Trick Count"; Cohensius, Meir, Oved & Stern, "Bidding in Spades" (ECAI 2020, arXiv 1912.11323), appendix F; Parlett, "Ninety-Nine: an original card game" (parlettgames.uk).

---

## Approach 2: Learned Static Evaluators (Regression and Classification on Hand Features)

**Origin:** Skat (Kermit's "10+2" evaluator, Buro, Long, Furtak & Sturtevant, IJCAI 2009), Spades (BIS success curves), Bridge (neural double-dummy trick estimation, Mossakowski & Mańdziuk), Wizard (supervised trick-count predictors).

**How it works:**
- **Kermit (Skat).**
  - The bidding evaluator scores the soloist's 10 cards plus 2 discards plus the game type, using a generalized linear model over table-based features.
  - It outputs a **winning probability via logistic regression**, trained on human games from a Skat server.
  - During bidding it enumerates the 231 possible skats and all discard/declaration choices, evaluating "up to 92,862 leaf nodes … in a fraction of a second".
  - It bids if and only if the maximised root value meets a fixed threshold B. Kermit uses B = 0.6, and "lowering B leads to riskier bidding".
- **BIS (Spades).** A heuristic "nilValue" feature, built from Monte Carlo per-suit probability tables, is fed into a **logistic regression with one success curve per previous-bid sequence** (2,955 curves), trained on 2 million rounds. The nil decision compares expected nil score, P·100 + (1−P)(−100), against a threshold (25 points by default).
- **Double-dummy trick regression (Bridge).** Mossakowski & Mańdziuk's feed-forward networks (ICAISC 2004), trained on fully revealed deals, predicted declarer's tricks exactly in more than one third of deals, within one trick in about 80%, and erred by more than 2 tricks in under 5%. Their later IEEE TNN 2009 network, tested on 100,000 suit-contract deals, was exactly right in 53.11% of cases and off by more than one trick in only 3.52%.
- **Wizard.** Rule-based baselines sum per-card win probabilities; learned bidders map hand + seat + trump + previous bids to a bid (see Approach 11).

**Strengths:** Microseconds per evaluation, so all 220 Ninety-Nine discards can be scored exhaustively. Calibrated probabilities can be learned directly. Kermit's paper credits its bidding strength to this evaluator, which "outperforms other existing bidding methods".

**Weaknesses:**
- Needs training data: human logs or self-generated simulations.
- Accuracy is bounded by the features chosen.
- A model trained on win/loss predicts P(success), not the full trick distribution, unless it is trained as a multi-class model.
- Kermit's hand-game branch lets the soloist "know" the skat, which "can cause the hand-game evaluation to be overly optimistic".

**Applicability to Ninety-Nine:**
- (a) Very good fit if the target is changed to a **10-class distribution P(tricks = k | 9-card hand, trump, seat, 3 discarded cards)**. Score each of the 220 discards as P(tricks = bid implied by its suits).
- Training labels can come from self-play or from PIMC rollouts, since no human Ninety-Nine database is known.
- (b) For expected points, add heads predicting the number of opponents who succeed, then combine trick points, the 30/20/10 bonus and premium terms into an expected value per discard.
- (c) Add score-state inputs, or apply a win-probability transform on top.
- Premium decision: train separate heads for P(success | declared) and P(success | revealed); the opponents' play changes once the target is public.

**Sources:** Buro et al., "Improving State Evaluation, Inference, and Search in Trick-Based Card Games" (IJCAI 2009); Long, MSc thesis (Alberta 2011); Cohensius et al., arXiv 1912.11323; Mossakowski & Mańdziuk, "Artificial Neural Networks for Solving Double Dummy Bridge Problems" (ICAISC 2004) and "Learning Without Human Expertise" (IEEE TNN 2009).

---

## Approach 3: Rule-Based / Expert-System Card Play

**Origin:** Every commercial trick-taking app. Documented examples: the Spades "SRP" strong rule-based player, NeuralPlay Oh Hell level 3, the Wizard rule-based baseline, AI-Factory Spades.

**How it works:**
- Hand-coded decision lists keyed on seat, led suit, whether the bot still "wants tricks" (bid minus tricks won), and card counting.
- NeuralPlay's level-3 Oh Hell rules include "In first seat, lead low when I do not want tricks" and "In fourth seat, play just high enough to take the trick when I want tricks."
- The Wizard baseline plays "based on the difference of its bid and trick count and its chances to win the current trick".
- SRP classifies each Spades round into 10 types (for example "strong under", "opponents nil") and changes goals by type: setting the nil bidder, setting the nil bidder's partner, avoiding bags. It also computes "sure future takes" with a worst-case analysis.

**Strengths:** Fast, predictable, easy to adjust for human-like behaviour. SRP with rule-based bidding won 54% of games against recreational humans.

**Weaknesses:** Brittle, labour-intensive and weaker than search. In the BIS paper, UCT beat SRP when applied to the last 3–5 tricks.

**Applicability to Ninety-Nine:** Useful as (i) a rollout or default policy inside search, (ii) an opponent model for inference, and (iii) a baseline. "Want/avoid trick" state machines map directly onto exact-bid play. Setting opponents and premium-disruption goals can be coded as SRP-style round types. Objectives (b) and (c) are only as good as the hand-coded goals.

**Sources:** Cohensius et al. (appendix D–E); NeuralPlay Oh Hell help page; Schumacher & Pleines (arXiv 2205.13834).

---

## Approach 4: Perfect-Information Solvers (Alpha-Beta, Transposition Tables, Partition Search, Multiplayer Max^n/Paranoid)

**Origin:** Bridge double-dummy solvers (Ginsberg's partition search, Haglund's DDS); multiplayer search by Sturtevant & Korf in Hearts and Spades.

**How it works:**
- **Double-dummy solving.** Solve the fully revealed deal with alpha-beta plus transposition tables, zero-window search and move ordering.
- **Partition search** stores transposition entries for *sets* of positions that differ only in cards whose exact rank is irrelevant (equivalent cards). This shrinks both the branching factor and the table size without losing exactness.
- **Max^n** (more than two players): each node returns a score vector, and the player to move maximises their own component.
- **Paranoid** assumes all opponents minimise the root player's score. This turns the tree into a two-player tree, allowing alpha-beta pruning and deeper search.
- **Sturtevant's experiments:**
  - In perfect-information Hearts, paranoid outperformed max^n "by a lesser amount" than in Chinese Checkers.
  - In Spades the two were "evenly matched".
  - Under some settings, average Hearts scores were nearly identical between the two.

**Strengths:** Exact in the perfect-information case; the core building block for PIMC; sure-trick counting falls out for free.

**Weaknesses:**
- Assumes all cards are visible.
- Max^n prunes poorly.
- Paranoid is pessimistic when opponents are not actually aligned.

**Applicability to Ninety-Nine:**
- A 27-card, 9-trick, 3-player perfect-information solve is small.
- But the leaf value is not "tricks for my side". It is a 3-vector of trick counts, mapped through the exact-match scoring.
- So a Ninety-Nine solver must be **max^n over the full scoring function**, with each player's bid known in the sampled world, and with a tie-breaking rule. Bridge-style two-sided solvers do not fit directly.
- **Paranoid is unusually well justified against a Declarer or Revealer**, because both opponents gain +30/+60 when the premium bidder fails (my inference).
- For objective (b) the vector payoff is natural. Objective (c) needs leaf values in win-probability terms.

**Sources:** Ginsberg, "GIB: Imperfect Information in a Computationally Challenging Game" (JAIR 2001); Sturtevant, "A Comparison of Algorithms for Multi-Player Games" (CG 2002); Sturtevant, "Last-Branch and Speculative Pruning Algorithms for Max^n" (IJCAI 2003); Sturtevant PhD thesis (UCLA).

---

## Approach 5: Perfect Information Monte Carlo (PIMC) / Determinization

**Origin:** Proposed by Levy (1989) for Bridge; made practical by GIB (Ginsberg 1999/2001); the basis of Kermit (Skat), NeuralPlay Oh Hell levels 4–6, and most strong card bots.

**How it works:**
- Repeat N times: sample a full deal consistent with what the bot knows (and inference), solve or roll out each legal move in that perfect-information world, and add up the scores per move. Play the move with the best average.
- GIB's algorithm: "For each move m ∈ M and each deal d ∈ D, evaluate the double dummy result of making the move m." It used a sample of 50 deals in most cases and 100–500 in competition, and filtered deals using hand-written explanations of the opponents' bids and opening leads.
- GIB also used Monte Carlo for *bidding*: simulate the auction's continuations and evaluate the final contracts double-dummy.
- NeuralPlay Oh Hell: randomly deal the unknown cards, try each legal card, play the deal to the end, repeat, and pick the best average. It shows a per-card "AI points estimate" under whichever scoring rule is selected.

**Known failure modes:**
- **Strategy fusion:** PIMC "believes it can use a different strategy in each world" when in fact it cannot tell the worlds apart.
- **Non-locality:** it ignores how opponents' private information shaped how play reached this node.
- Long, Sturtevant, Buro & Furtak (AAAI 2010) show that PIMC's success depends on game-tree properties: leaf correlation, bias, and the disambiguation factor (how fast hidden information is revealed). They find trick-taking games score well on these, which is why PIMC "will not suffer large losses in comparison to a game-theoretic solution" in many such games.
- PIMC also undervalues information-gathering and information-hiding moves.

**Strengths:** Simple, any-time, easy to run in parallel, state of the art in practice for Bridge and Skat card play. It directly optimises whatever leaf scoring is plugged in.

**Weaknesses:**
- Strategy fusion.
- It assumes opponents play double-dummy.
- Quality depends heavily on how well the sampled deals are weighted.
- Cost is (number of samples) × (solver cost).

**Applicability to Ninety-Nine:**
- Excellent fit for card play under all three objectives: put the exact Ninety-Nine scoring (or a score-state win-probability function) at the leaves.
- For bidding, run PIMC per candidate discard to estimate the trick distribution, or reuse it to generate training labels for Approach 2.
- Sampling must place the 6 hidden bid-cards and should weight worlds by plausible opponent discards.
- When an opponent Reveals, that hand is known and the disambiguation factor rises sharply. When the bot Reveals, the opponents are effectively double-dummy against it, so PIMC's "opponents see everything" assumption becomes nearly correct (my inference).
- Strategy fusion matters most early in the deal and in ducking decisions where the bot cannot tell the worlds apart.

**Sources:** Ginsberg, "GIB: Steps Toward an Expert-Level Bridge-Playing Program" (IJCAI 1999) and JAIR 2001; Long et al., "Understanding the Success of Perfect Information Monte Carlo Sampling in Game Tree Search" (AAAI 2010); NeuralPlay Oh Hell help page.

---

## Approach 6: Card-Location Inference (Constraint Dealing, Bayesian Weighting, Policy-Based Inference)

**Origin:** GIB (bid explanations), Kermit (table-based inference), Rebstock, Solinas, Buro & Sturtevant ("Policy Based Inference in Trick-Taking Card Games", IEEE CoG 2019), Solinas et al. (history filtering), AI-Factory Spades, BIS probability tables.

**How it works:**
- **Hard constraints:** voids revealed by failing to follow suit; played cards; known premium hands.
- **Soft constraints from bidding:**
  - Kermit uses "a table-based procedure that takes opponent bids or declarations into account in order to infer the likelihood of states."
  - BIS precomputes Monte Carlo probability tables of card holdings.
  - Spades data shows that P(4th seat holds A♠) falls as the sum of earlier bids rises.
- **Policy-based inference:** weight each sampled world by the product, over all observed opponent actions, of P(action | that world) under a learned opponent policy, typically trained on human data. The authors report that it "vastly improves the inference as compared to previous work" and improves Kermit's play.
- **History filtering:** Solinas et al. prove that building consistent histories is generally intractable and give an MCMC generator for trick-taking games.

**Strengths:** The largest single lever on determinized search quality. Kermit's authors measured its gain from inference, "which has not generally been done in other card-playing programs".

**Weaknesses:** Needs a decent opponent model; can be exploited by deceptive play; adds cost per sample.

**Applicability to Ninety-Nine:**
- Critical. The discard is the opponent's most informative action, and it fixes their bid.
- Weight worlds by P(opponent chose these 3 bid-cards | their 12 cards), using the bot's own discard evaluator (Approach 2) as the opponent model.
- Update the weights from play: a player who ducks or overtakes reveals their remaining need.
- A Declare makes the opponent's bid-card suits sum public, a strong constraint. A Reveal makes their hand fully known.
- A player who failed keeps their bid-cards hidden, so post-deal learning from human games only partly observes them.
- Serves objectives (a), (b) and (c) equally.

**Sources:** Rebstock et al., CoG 2019 (arXiv 1905.10911); Buro et al., IJCAI 2009; Solinas et al., "History Filtering in Imperfect Information Games"; Cohensius et al.

---

## Approach 7: Corrections to PIMC (αμ, Recursive IIMC, EPIMC, Single-Dummy Search)

**Origin:** Cazenave & Ventos (Bridge, 2019; "Optimizing αμ", CoG 2021); Furtak & Buro (Skat, CIG 2013); EPIMC (arXiv 2408.02380, 2024); GIB's single-dummy solver.

**How it works:**
- **αμ:**
  - Search M moves deep for the Max side. At Max nodes the *same* move must be played in all worlds still possible, which removes strategy fusion for Max.
  - Min (the opponents) may choose a best reply per world, a conservative assumption that opponents have perfect information.
  - Each node holds a **Pareto front of win/loss vectors** over the sampled worlds.
  - At M=0 it reduces to PIMC; deeper M fixes more fusion. It is "an anytime solution… that solves the strategy fusion problem when given enough time".
  - Cazenave & Ventos report that it outperforms PIMC in Bridge.
- **Recursive IIMC (RecPIMC):** the top-level player samples worlds, but rollouts are played by a lower-level *imperfect-information* player (itself PIMC) rather than a double-dummy solver. Furtak & Buro report that RecPIMC "performs considerably better than PIMC search" in synthetic games and in Skat, where PIMC was the state-of-the-art cardplay algorithm. A University of Alberta thesis reports it selects actions about 20× slower than PIMC, and Cazenave et al. note it "takes much more time to complete than PIMC."
- **EPIMC:** postpones the perfect-information leaf evaluator to deeper levels to reduce strategy fusion.

**Strengths:** Fixes PIMC's main theoretical flaw while keeping its sampling-based structure.

**Weaknesses:** Cost grows quickly with depth. αμ as published assumes win/loss (binary) outcomes for a two-sided game.

**Applicability to Ninety-Nine:**
- (a) Binary success maps well onto αμ's win/loss vectors. αμ was designed for Bridge contracts, which are threshold goals; exact-match is a two-sided threshold (I'll add here: this is my inference).
- (b, c) Points or win-probability need αμ generalised to real-valued vectors, or Pareto fronts over score vectors, with 3-player max^n at Min nodes.
- The small 9-trick game makes RecPIMC's 20× overhead more affordable than in Skat.
- Most valuable for ducking and "clarify" plays like Parlett's "lead a middling card early", where PIMC's assumption of later perfect knowledge is most misleading.

**Sources:** Cazenave & Ventos, "The αμ Search Algorithm for the Game of Bridge" (arXiv 1911.07960); Cazenave, Legras & Ventos, "Optimizing αμ" (CoG 2021); Furtak & Buro, "Recursive Monte Carlo Search for Imperfect Information Games" (CIG 2013); Furtak PhD thesis (Alberta 2013); arXiv 2408.02380.

---

## Approach 8: MCTS / UCT and Information Set MCTS (SO-ISMCTS, MO-ISMCTS)

**Origin:** UCT (Kocsis & Szepesvári 2006). Used in Spades (Sturtevant 2008; BIS's UCT module; AI-Factory), Doppelkopf (Sievers & Helmert, par-human), Jass (JassTheRipper, determinized MCTS), and Dou Di Zhu, where Cowling, Powley & Whitehouse introduced ISMCTS (IEEE TCIAIG 2012).

**How it works:**
- **Determinized UCT:** run UCT in each sampled world and combine the root statistics.
- **SO-ISMCTS** (single observer): build one tree whose nodes are the *root player's information sets*. Each iteration samples one determinization and restricts selection, expansion and simulation to the branches consistent with it.
- **MO-ISMCTS** (multiple observer): keeps one tree per player, so opponents' moves are chosen from *their* information sets, which helps against partially observable opponent moves.
- **UCB1 selection:** x̄ + C√(ln n / n_i).
- **BIS's Spades UCT:** each iteration deals the unseen cards, plays heuristic rollouts, and backs up the points gap between the two sides.

**Strengths:**
- No solver needed.
- Any reward can be used, including a score-state win probability.
- Reduces strategy fusion by sharing statistics across worlds.
- Any-time.

**Weaknesses:**
- Information leakage: playout opponents adapt to the sampled world (Furtak & Buro's critique).
- Needs many iterations.
- In Spades, UCT only beat rule-based play in the last 3–5 tricks under a 3-second limit.
- AI-Factory found "Monte Carlo Tree Search is poor at making bidding decisions".
- With 1,600 node expansions per move, MCTS won only 16.7% of Chinese Checkers games against paranoid (from a Maastricht study of multi-player search).

**Applicability to Ninety-Nine:**
- Good for play under objectives (a), (b) and (c): backpropagate the exact per-deal score, the contract-success indicator, or a win-probability estimate.
- The bid/discard step could be the root of an ISMCTS (220 actions), but the evidence suggests static evaluators bid better.
- MO-ISMCTS fits the premium phase, where opponents act on different information.

**Sources:** Cowling, Powley & Whitehouse, "Information Set Monte Carlo Tree Search" (IEEE TCIAIG 4(2), 2012); Whitehouse et al., Dou Di Zhu (CIG 2011); Browne et al., MCTS survey (2012); Cohensius et al. (appendix F.3); Niklaus, JassTheRipper MSc thesis (Fribourg 2019); Sievers & Helmert, "A Doppelkopf Player Based on UCT" (2015).

---

## Approach 9: Game-Theoretic Equilibrium Methods (CFR, MCCFR, Online Outcome Sampling, Deep CFR, ReBeL / Student of Games)

**Origin:** Poker (Zinkevich et al. 2007; Libratus/Pluribus). Applied to card games mostly in small variants (e.g. Pasur via GPU CFR).

**How it works:**
- At each information set, keep a cumulative counterfactual regret R(I,a). The next strategy is regret matching: σ(I,a) ∝ max(R(I,a),0).
- The *average* strategy converges to Nash equilibrium in two-player zero-sum games at a rate of O(1/√T).
- MCCFR samples chance outcomes and actions.
- **Online Outcome Sampling** is an online search version of MCCFR that "preserves its convergence to Nash equilibrium" and "can overcome the problem of non-locality".
- Deep CFR, ReBeL and Student of Games replace tables with neural networks and combine CFR with search.

**Strengths:**
- The only family with theoretical guarantees against non-locality and exploitation.
- Mixed strategies naturally randomise discards or bids, so the bot is hard to read.

**Weaknesses:**
- Guarantees apply only to two-player zero-sum games. Ninety-Nine is 3-player and general-sum.
- Large information sets: a Skat first decision can have about 4.3×10^9 states.
- The Skat outer-learning paper (2025) states that "applying game theory with Nash equilibria or backward analyzes like regret minimization currently seem either inaccurate or computationally infeasible" for early play.

**Applicability to Ninety-Nine:** Weak to moderate.
- Promising for small subgames: the premium-bid call (Pass/Declare/Reveal) given abstracted hand strength, and endgames.
- Against a Revealer the game is effectively two-vs-one and close to zero-sum (bidder vs coalition), where CFR-style reasoning is more justified (my inference).
- Not demonstrated in any exact-bid game I found.

**Sources:** Lanctot/Lisý et al., "Online Monte Carlo Counterfactual Regret Minimization for Search in Imperfect Information Games" (AAMAS 2015); Brown et al., "Deep Counterfactual Regret Minimization" (arXiv 1811.00164); Schmid et al., "Student of Games" (Science Advances 2023); Edelkamp et al., outer-learning Skat paper (arXiv 2512.15435).

---

## Approach 10: Supervised Imitation from Human Game Logs

**Origin:** Skat (Rebstock, Solinas & Buro, "Learning Policies from Human Data for Skat", CoG 2019; Solinas et al., AAAI 2019), Spades (Baier et al., "Emulating Human Play in a Leading Mobile Card Game", IEEE ToG 2018, trained on human gameplay data from 27,592 AI Factory Spades games), Doppelkopf (Obenaus LSTM thesis), Batak.

**How it works:**
- Train policy networks on (state, human action) pairs.
- **Skat:** pre-cardplay networks for bid / pickup / declare / discard. Naively taking the maximum-value action did poorly. "Max-likelihood-value" variants worked better, and MLV.85 was the best bidder against Kermit.
- Solinas et al. used networks to improve the evaluations inside Kermit's search.
- **Spades:** a human-move prediction network reached 67.8% accuracy.
- **Doppelkopf:** an LSTM next-card predictor reached human-level prediction, but "did not improve the UCT player significantly".

**Strengths:** Human-like play; provides the opponent models that inference needs.

**Weaknesses:**
- Needs large logs; no Ninety-Nine corpus is known.
- Copies human errors.
- Failed players' bid-cards are never revealed in Ninety-Nine, so logs label targets only partially.

**Applicability to Ninety-Nine:** Possible only after the user's platform collects games. In the meantime, bot self-play logs can stand in. Neutral across the three objectives, since it copies the behaviour of the humans in the data.

**Sources:** Rebstock et al. (arXiv 1905.10907); Rebstock MSc thesis (Alberta 2019); Solinas, Rebstock & Buro (arXiv 1903.09604); Baier et al. (2018); Obenaus (FU Berlin 2017).

---

## Approach 11: Deep Reinforcement Learning and Self-Play

**Origin:** Wizard (Backhus et al. 2013; Schumacher & Pleines DQN, CoG 2022; meRLin PPO; wizard-rl REINFORCE), Hearts (Sturtevant & White TD), Dou Dizhu (DouZero), Bridge bidding (Yeh, Hsieh & Lin; Rong, Qin & An), Judgement/Oh Hell (NFSP+MCTS hobby repo), Doppelkopf (linear-regression RL).

**How it works:**
- **Wizard DQN (Schumacher & Pleines):**
  - Two interleaved POMDPs. Bidding is a one-step decision (one network per round mapping hand + seat + trump + previous bids to Q-values over bids). Playing is a multi-step decision with tricks-won as input and illegal cards masked.
  - **The only reward is the round score scaled to [0,1], shared by both phases**, so no hand-written ducking logic is needed.
  - γ=1.0; ε decays from 1.0 to 0.01; replay buffers 300k/600k; batch 1024; learning rate 5e-4.
  - Results: bid accuracy (bid = tricks taken) of about 66–87% in self-play, U-shaped across rounds. Above 55% against three rule-based agents with no retraining. Over 10,000 games, one DQN against three rule-based agents won 80% of games.
  - Adding an LSTM over the card history, or sampling hidden cards and then searching, did *not* beat the basic DQN.
- **wizard-rl (REINFORCE self-play):** the RL bidding policy collapsed (it stopped distinguishing hands). It was replaced by a supervised trick-count predictor plus an "expected-value bidding rule" because "the bid is a prediction, not a control problem". Prediction error at bid time fell from 6.5 to 1.4 tricks.
- **meRLin:** PPO for play plus a separate neural trick predictor. The README claims it "significantly outperforms" rule-based bots, but humans adapted and won most later games.
- **Hearts:** TD(λ) with a linear function approximator over automatically combined atomic features.
- **DouZero:** Deep Monte Carlo with action encoding and parallel actors. It "outperformed all the existing DouDizhu AI programs in days of training" on one server with four GPUs, and ranked first of 344 agents on Botzone.
- **Bridge bidding DRL:** learns bidding from raw cards and compares favourably with Wbridge5.

**Strengths:**
- Optimises the true objective end to end, including exact-match scoring, setting opponents and (with score-state inputs) game win probability.
- Very cheap per decision once trained.

**Weaknesses:**
- Large training cost and sensitivity to hyperparameters.
- Bidding collapse.
- Exploitable by adapting humans.
- In trick-taking games with longer horizons, deep networks "have shown only marginal impact in complex card games such as Bridge or Skat" (outer-learning paper, citing Sychrovský et al. 2025).

**Applicability to Ninety-Nine:**
- Strong fit for objectives (b) and (c): the reward can be the exact deal score, or the final game result with score-state features.
- The 220-way discard action and the coupled bid/hand problem make RL-learned bidding risky given the Wizard collapse. The documented fix is a supervised distribution predictor plus a decision rule.
- Self-play creates its own data, so no human corpus is needed.

**Sources:** Schumacher & Pleines, arXiv 2205.13834 (code jonas-schumacher/drl-pomdp); Backhus et al., IEEE GCCE 2013; GitHub cmwaters/wizard_rl_agent and JonathanSierks/wizard-rl; Sturtevant & White, "Feature Construction for Reinforcement Learning in Hearts" (CG 2006); Zha et al., "DouZero" (ICML 2021, arXiv 2106.06135); Yeh, Hsieh & Lin (IEEE ToG 2018); Rong, Qin & An (AAMAS 2019); GitHub Jotunn9025/Trick-Taking-Card-Games.

---

## Approach 12: Generative Observation-Space Planning (GO-MCTS, Transformers)

**Origin:** Rebstock, Solinas, Sturtevant & Buro (arXiv 2404.13150, 2024); tested on Hearts, Skat and The Crew.

**How it works:**
- A transformer, trained by population-based neural fictitious self-play, models the next observation given the observation history and an action.
- MCTS then searches over generated *observation sequences*, never sampling full hidden states.
- Tree nodes are observation histories; UCT selection is used.

**Strengths:** Avoids explicit determinization, so there is no strategy fusion from solving open worlds. Inference is built into the generative model.

**Weaknesses:** Heavy training; the authors report that bootstrapping from a weak rule-based policy produced a player worse than the baseline; still a research method.

**Applicability to Ninety-Nine:** Promising for the bid-to-play link: the model can learn what a given opponent discard or declaration implies about later play. Supports any objective as the MCTS return. Unproven in exact-bid games.

**Sources:** Rebstock et al., "Transformer Based Planning in the Observation Space with Applications to Trick Taking Card Games" (arXiv 2404.13150).

---

## Approach 13: Opponent Modelling and Adaptive Thresholds

**Origin:** Spades / multiplayer (Sturtevant & Bowling's soft-max^n; Sturtevant, Zinkevich & Bowling's prob-max^n, AAAI 2006); Skat (Long & Buro, "Real-Time Opponent Modelling in Trick-Taking Card Games", IJCAI 2011).

**How it works:**
- **Soft-max^n** and **prob-max^n** replace max^n's single assumed opponent reply with sets of plausible replies or probabilistic opponent models.
- **Long & Buro's adaptive Skat bot:** after each hand it post-processes card play to estimate opponents' mistake rates, then adjusts its bidding threshold. In one setting it exceeded Kermit's average by 57 points.

**Strengths:** Exploits weaker opponents; tunes risk to the actual table.

**Weaknesses:** Needs observation history; can be exploited in turn.

**Applicability to Ninety-Nine:** Directly useful for objective (b): setting weak opponents is worth more, and the success thresholds for Declare or Reveal depend on how well opponents disrupt. Human-vs-bot settings benefit most.

**Sources:** Long & Buro, IJCAI 2011; Sturtevant, Zinkevich & Bowling, AAAI 2006; Cohensius et al. (related work).

---

## Approach 14: Score-State / Win-Probability-Aware Layers

**Origin:** Spades BIS end-of-game rules; Bridge scoring forms (matchpoints vs IMPs change GIB's objective); Skat outer-learning statistics.

**How it works:**
- BIS notes that "maximizing the expected points in the round is a good approximation to maximizing the winning probability" except when a side can win the game this round.
- It then becomes risk-seeking when opponents are about to win: for example, it bids so the sum of all bids is 14 (one more than the 13 tricks), guaranteeing someone fails, even though "this modification may yield negative expected points". It becomes risk-averse when ahead: it bids one less, or avoids nil.
- With end-game rules, BIS won 52% of games against itself without them, while scoring *fewer* average points. With a 1-point game goal, its win rate rose further while average points fell.

**Strengths:** Cheap; captures most of the gap between points and wins.

**Weaknesses:** Hand-crafted; a principled version needs a win-probability model V(score vector, deals remaining, dealer, trump).

**Applicability to Ninety-Nine:**
- Essential for objective (c).
- Implementable as a lookup table or regression of P(win | cumulative scores, mode, deals left, next trump), estimated by simulating whole games with a fixed bot.
- Use it as the leaf utility in PIMC/MCTS, or rank discards by expected Δ(win probability) rather than expected points.
- Ninety-Nine adds two specifics:
  - The next deal's trump depends on how many succeed this deal.
  - First-to-100 ends only after the current deal, with the highest total winning. So late-game Reveals (+60) can be the right risk-seeking play (my inference).

**Sources:** Cohensius et al., Sec. 4.4, App. E and G.1; Ginsberg JAIR 2001.

---

## Exact-Match-Specific Techniques (Research Question 5)

What has been tried in exact-bid and trick-avoidance games:

1. **A full trick-count distribution, then an expected-score decision.**
   - The range-bidding Oh Hell simulator randomly deals the unseen cards 40 times to estimate the trick-count distribution, bids the option with the highest expected score, then plays to win or shed tricks to hit its target.
   - wizard-rl's final design pairs a supervised predictor with an expected-value bidding rule.
   - Exact analysis of one-card Oh Hell under 10+tricks scoring gives a closed form: bid 1 if and only if P(win) > 1/2.
2. **Simulated P(bid made).** NeuralPlay's "Analyze bid" estimates the success chance of each bid. Its levels 4–6 Monte Carlo play maximises expected score under the selected rules, so ducking comes out of the simulation rather than from rules.
3. **Thresholds on success probability.** Kermit's B=0.6, and BIS's nil-versus-regular comparison with a 25-point threshold.
4. **Suit-independent zero-trick calculus.**
   - BIS approximates Pr(nil | hand) ≈ ∏ over suits of Pr(nil(suit) | cards held in that suit), using 100K-deal Monte Carlo tables per suit holding and treating only the three lowest cards per suit as dangerous.
   - It notes that the same relaxation was used for Skat null games (Edelkamp's AND-OR belief-space search for the Nullspiel).
   - Spades also counts "sure takes" by worst-case analysis to avoid unwanted tricks ("bags").
5. **End-to-end RL on the deal score** (the Wizard DQN), which learns ducking implicitly. Prediction accuracy is U-shaped by hand size, and perfect information during play raises late-round accuracy to about 99%. So the remaining error comes mainly from imperfect bidding.
6. **Negative evidence.** In Amend & Zach's Temple University CIS5603 project (2021), the tree search "always bids maximum hand size" and averaged 18 points in a 9-round game versus 44 for a random player, the clearest illustration of why maximise-tricks evaluators fail in exact-bid games.

**Implementable Ninety-Nine adaptation (my inference, not from a source):**
- Estimate each card's win probability p_i, conditioned on trump, suit lengths and likely discards.
- Combine them by Poisson-binomial dynamic programming: P_k ← P_k·(1−p_i) + P_{k−1}·p_i over the 9 cards, giving P(tricks = k).
- Score each discard d as P_d(tricks = bid(d)).
- This assumes independence between cards; PIMC rollouts or a learned 10-class head correct for that.
- Parlett's advice to keep extremes (A/K, 7/6) and discard middles is precisely variance reduction on this distribution.

---

## Cross-Cutting Answers to the Five Research Questions

1. **Hand evaluation.** In rough order of strength:
   - additive point counts and LTC;
   - per-card survival-probability tables (BIS);
   - learned GLM or logistic evaluators over hand features (Kermit);
   - neural trick regressors (Mossakowski & Mańdziuk; Wizard predictors);
   - simulation-based evaluation (GIB/NeuralPlay rollouts).
2. **Bid selection.**
   - Threshold on P(success) (Kermit).
   - Expected-utility comparison across bids (BIS, range-bidding simulator).
   - Monte Carlo simulation of the auction (GIB).
   - Learned policies, either imitation (Skat MLV) or RL (Wizard DQN, Bridge DRL).
   - Score-state modifications on top (BIS end-game rules).
3. **Card play.**
   - Rule-based decision lists.
   - Perfect-information search inside PIMC.
   - PIMC corrections (αμ, RecPIMC).
   - MCTS/ISMCTS.
   - Learned policies (DQN/PPO), and transformer planning (GO-MCTS).
   - The strongest documented Skat and Bridge players use PIMC-family search.
4. **Reasoning under uncertainty.**
   - Uniform sampling with hard constraints (voids).
   - Table-based or Bayesian weighting from bids.
   - Policy-based inference.
   - MCMC history generation.
   - Implicit inference inside learned models (LSTM/transformer).
   - Equilibrium methods (CFR family) in principle, but not at trick-taking scale.
5. **Exact match.** See the section above. The most directly reusable published mechanisms are the distribution-plus-expected-score bidding rule, BIS's suit-independent zero-trick tables and logistic success curves, and scoring-faithful leaf values in Monte Carlo play.

---

## Summary Comparison Table

Cost figures are the published numbers where available; otherwise they are relative judgements. "Exact-bid suitability" is my assessment.

| Approach | Phase(s) | Compute per decision | Training cost | Published accuracy/strength evidence | Implementation complexity | Exact-bid suitability | Objectives (a/b/c) |
|---|---|---|---|---|---|---|---|
| 1. Point/trick counts (HCP, LTC, Parlett rules) | Eval, bid | Negligible | None | Book Spades bidder lost about 2/3 of games to BIS | Low | Low (no distribution) | a: weak; b, c: none |
| 2. Learned static evaluator (Kermit GLM, BIS logistic, neural DDBP) | Eval, bid, premium | Microseconds; Kermit scores up to 92,862 leaves in a fraction of a second | Moderate (logs or simulations) | Kermit bidding beat other bidders; DDBP net within 1 trick in about 80% of deals (2004), exact in 53.11% of 100,000 suit deals (TNN 2009) | Medium | High if trained as P(k) | a: strong; b, c: with extra heads/inputs |
| 3. Rule-based play (SRP, NeuralPlay L3) | Play | Negligible | None (hand-tuning) | SRP won 54% vs recreational humans | Medium–high (labour) | Medium (want/avoid logic) | a: ok; b: hand-coded; c: hand-coded |
| 4. Perfect-info solvers (DDS, partition search, max^n/paranoid) | Subroutine | Milliseconds per world for small decks (Ninety-Nine: tiny, my estimate) | None | Exact under open cards; paranoid ≥ max^n in Hearts, equal in Spades | Medium | High if leaves use exact scoring | All, as leaf utility |
| 5. PIMC / determinization (GIB, Kermit, NeuralPlay L4–6) | Play, also bid | Samples × solver (GIB: 50–500 deals) | None | State of the art in Bridge/Skat play | Medium | High (scoring-faithful leaves) | All |
| 6. Inference (constraints, tables, policy-based, MCMC) | Feeds 5/7/8 | Adds per-sample weighting | Low–moderate (opponent model) | PI "vastly improves" inference and Kermit's play | Medium | High (discards reveal bids) | All |
| 7. αμ / RecPIMC / EPIMC | Play | High (RecPIMC about 20× PIMC) | None | αμ beats PIMC in Bridge; RecPIMC "considerably better than PIMC" in Skat | High | High for (a); needs generalising for (b, c) | a: native; b, c: extension |
| 8. MCTS / ISMCTS | Play (bid weak) | Iterations × rollout | None | Par-human Doppelkopf; Spades UCT beats rules only late in the deal under 3 s | Medium | High (any reward) | All |
| 9. CFR / OOS / Deep CFR / ReBeL | Subgames, premium | Very high | Very high | Guarantees only for 2-player zero-sum; judged infeasible for early Skat play | Very high | Unproven | Theoretical fit for 1-vs-coalition premium play |
| 10. Supervised imitation | Bid, play, opponent model | Low (network inference) | High (needs logs) | Skat MLV bidding competitive with Kermit; 67.8% Spades move prediction | Medium | Medium | Mirrors the humans in the data |
| 11. Deep RL / self-play (DQN, PPO, DMC, TD) | Bid, play | Low after training | High (GPU-days; DouZero: 4 GPUs, days) | Wizard DQN 80% game wins vs rule-based; bid accuracy 66–87% | High | High for play; RL bidding prone to collapse | b, c native via reward |
| 12. GO-MCTS (transformer observation planning) | Play (+ implicit inference) | High | Very high | Promising in Hearts/Skat/The Crew | Very high | Unproven | All, as return |
| 13. Opponent modelling (soft/prob-max^n, adaptive thresholds) | Bid, play | Low–moderate | Online | Adaptive Skat bot +57 points vs Kermit in one setting | Medium | Medium–high | Mainly b |
| 14. Score-state / win-probability layers | Bid, premium, play | Negligible (lookup) | Moderate (game simulations) | BIS end-game rules: 52% vs no end-game rules, with fewer points | Low–medium | Neutral | c (essential) |

## Caveats

- **Ninety-Nine-specific evidence is essentially nil.**
  - No paper, thesis, open-source bot or published AI analysis of Parlett's Ninety-Nine was found.
  - Board Game Arena's "99 (trick taking game)" page lists a human-vs-human implementation by QuasarDuke, "available since Dec 1st 2020", with 11,135 games played; bots are not documented.
  - Parlett links an iPhone version (sistalabs) whose AI, if any, is undocumented.
  - Searches for "Ninety-Nine" bots mostly return the unrelated addition game "99".
  - Every applicability statement above is my inference, labelled where not obvious.
- **Rule differences.** Parlett's published scoring and trump rules match the user's ruleset closely, but the first version (1974, in Games & Puzzles magazine; invented 1967) "included a Joker to randomly determine a trump suit". Parlett's strategy notes partly assume the joker-free version.
- **Evaluation quality varies.** Wizard, meRLin, Oh Hell hobby repos and the NeuralPlay claims are self-reported against their own baselines. Commercial claims (NeuralPlay "our tests show", Callbreak apps) give no numbers. The Wizard DQN paper is peer-reviewed (CoG 2022), but its rule-based opponents are the authors' own.
- **Some cited facts come from secondary descriptions.** The Backhus et al. (2013) method is known here only through the CoG 2022 paper's related-work section. The wizard-rl details come from the repository summary, not its code.
- **Unspecified by the user:** target opponents (humans vs bots), hardware, and the per-move latency budget. Per the user's instruction, costs are reported but not judged against any platform constraint.