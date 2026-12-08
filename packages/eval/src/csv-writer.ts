import fs from "node:fs";
import path from "node:path";
import type { Card, Suit, PlayerId, TrickCard } from "@ninety-nine/types";
import { SUITS, PLAYER_COUNT } from "@ninety-nine/types";
import type { BotObservation } from "@ninety-nine/bot";
import type { SimulationResult, DecisionTrace, RoundTrace, GameTrace } from "./types.js";

/** Suit → single character for compact CSV display. */
const SUIT_ABBREV: Readonly<Record<Suit, string>> = {
  clubs: "c",
  hearts: "h",
  spades: "s",
  diamonds: "d",
};

/** Canonical player IDs matching the runner's convention. Derived from PLAYER_COUNT. */
const PLAYER_IDS: PlayerId[] = Array.from(
  { length: PLAYER_COUNT },
  (_, i) => `player-${i}`,
);

/** Serializes a Card to short notation: { suit: "hearts", rank: "A" } → "Ah". */
function cardStr(card: Card): string {
  return `${card.rank}${SUIT_ABBREV[card.suit]}`;
}

/** Serializes an array of Cards to semicolon-delimited short notation: "Ah;Ks;7d". */
function cardsStr(cards: readonly Card[]): string {
  return cards.map(cardStr).join(";");
}

/** Serializes trick cards with player IDs: "player-0:Ah;player-1:Ks". */
function trickCardsStr(cards: readonly TrickCard[]): string {
  return cards.map((tc) => `${tc.playerId}:${cardStr(tc.card)}`).join(";");
}

/** Escapes a value for CSV output. Handles commas, quotes, newlines, nulls, and booleans. */
function escapeCell(v: string | number | boolean | null | undefined): string {
  if (v === null || v === undefined) return "";
  if (typeof v === "boolean") return v ? "true" : "false";
  const s = String(v);
  if (s.includes(",") || s.includes('"') || s.includes("\n")) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

/** Joins values into a single CSV row string. */
function csvRow(values: (string | number | boolean | null | undefined)[]): string {
  return values.map(escapeCell).join(",");
}

/** Builds a complete CSV file string from column headers and pre-formatted row strings. */
function csvFile(headers: string[], rows: string[]): string {
  return [headers.join(","), ...rows].join("\n") + "\n";
}

/** Returns the two opponent IDs for a given player, sorted for deterministic opp1/opp2 ordering. */
function getOpponents(playerId: PlayerId): [PlayerId, PlayerId] {
  const opps = PLAYER_IDS.filter((id) => id !== playerId).sort();
  return [opps[0], opps[1]];
}

/** Derives a player's seat position from the dealer index. 0 = dealer, 1 = leads, 2 = middle. */
function seatPosition(playerIdx: number, dealerIndex: number): number {
  return (playerIdx - dealerIndex + PLAYER_COUNT) % PLAYER_COUNT;
}

/** Writes games.csv — one row per completed game with final scores and outcome. */
function writeGamesCsv(games: GameTrace[], outputDir: string): void {
  const headers = [
    "game_id",
    "winner_id",
    ...PLAYER_IDS.map((_, i) => `p${i}_final_score`),
    "rounds_played",
    "is_tiebreaker",
  ];

  const rows = games.map((g) =>
    csvRow([
      g.gameId,
      g.winnerId,
      ...PLAYER_IDS.map((id) => g.finalScores[id] ?? 0),
      g.roundsPlayed,
      g.isTiebreaker,
    ]),
  );

  fs.writeFileSync(path.join(outputDir, "games.csv"), csvFile(headers, rows));
}

/** Writes rounds.csv — one row per completed round with per-player score breakdown and seat positions. */
function writeRoundsCsv(rounds: RoundTrace[], outputDir: string): void {
  const perPlayerHeaders = PLAYER_IDS.flatMap((_, i) => {
    const p = `p${i}`;
    return [
      `${p}_bid`,
      `${p}_tricks_won`,
      `${p}_contract_bonus`,
      `${p}_premium_bonus`,
      `${p}_total_round_score`,
      `${p}_succeeded`,
      `${p}_seat_position`,
    ];
  });

  const headers = [
    "game_id",
    "round_number",
    "trump",
    "premium_holder",
    "premium_type",
    "success_count",
    ...perPlayerHeaders,
  ];

  const rows = rounds.map((r) => {
    const rr = r.roundResult;
    const perPlayer = PLAYER_IDS.flatMap((id, i) => {
      const entry = rr.scores.find((s) => s.playerId === id);
      if (!entry) return [null, null, null, null, null, null, null];
      return [
        entry.bid,
        entry.tricksWon,
        entry.contractBonus,
        entry.premiumBonus,
        entry.totalRoundScore,
        entry.succeeded,
        seatPosition(i, r.dealerIndex),
      ];
    });

    return csvRow([
      r.gameId,
      rr.roundNumber,
      rr.trump ?? "",
      rr.premiumBid.holder,
      rr.premiumBid.type,
      rr.successCount,
      ...perPlayer,
    ]);
  });

  fs.writeFileSync(path.join(outputDir, "rounds.csv"), csvFile(headers, rows));
}

/** Column headers for the flattened BotObservation portion of decisions.csv. */
const OBSERVATION_HEADERS = [
  "trump",
  "my_bid",
  "my_tricks_won",
  "tricks_remaining",
  "my_hand",
  "my_bid_cards",
  "cards_played",
  "current_trick",
  "opp1_id",
  "opp1_bid",
  "opp1_tricks_won",
  "opp1_cards_remaining",
  ...SUITS.flatMap((s) => [`opp1_void_${s}`]),
  "opp2_id",
  "opp2_bid",
  "opp2_tricks_won",
  "opp2_cards_remaining",
  ...SUITS.flatMap((s) => [`opp2_void_${s}`]),
  "premium_holder",
  "premium_type",
  ...PLAYER_IDS.map((_, i) => `p${i}_cumulative_score`),
];

/** Flattens a BotObservation into an array of CSV cell values matching OBSERVATION_HEADERS order. */
function flattenObservation(
  obs: BotObservation,
  playerId: PlayerId,
): (string | number | boolean | null)[] {
  const [opp1, opp2] = getOpponents(playerId);

  const opp1Bid = obs.opponentBids.get(opp1);
  const opp2Bid = obs.opponentBids.get(opp2);
  const opp1Voids = obs.knownVoids.get(opp1) ?? new Set<Suit>();
  const opp2Voids = obs.knownVoids.get(opp2) ?? new Set<Suit>();

  return [
    obs.trump ?? "",
    obs.myBid,
    obs.myTricksWon,
    obs.tricksRemaining,
    cardsStr(obs.myHand),
    obs.myBidCards ? cardsStr(obs.myBidCards) : "",
    cardsStr(obs.cardsPlayed),
    trickCardsStr(obs.currentTrick),
    opp1,
    opp1Bid?.bid ?? null,
    opp1Bid?.tricksWon ?? null,
    obs.cardsRemaining.get(opp1) ?? null,
    ...SUITS.map((s) => opp1Voids.has(s)),
    opp2,
    opp2Bid?.bid ?? null,
    opp2Bid?.tricksWon ?? null,
    obs.cardsRemaining.get(opp2) ?? null,
    ...SUITS.map((s) => opp2Voids.has(s)),
    obs.premiumBid.holder,
    obs.premiumBid.type,
    ...PLAYER_IDS.map((id) => obs.cumulativeScores[id] ?? 0),
  ];
}

/** Writes decisions.csv — one row per bot decision with flattened observation, plan summary, and chosen action. */
function writeDecisionsCsv(
  decisions: DecisionTrace[],
  outputDir: string,
): void {
  const headers = [
    "game_id",
    "round_number",
    "decision_id",
    "phase",
    "player_id",
    "trick_number",
    ...OBSERVATION_HEADERS,
    "plan_bid",
    "plan_expected_tricks",
    "plan_variance",
    "plan_trick_number",
    "action_type",
    "chosen_card",
    "chosen_bid_cards",
    "chosen_premium_call",
  ];

  const rows = decisions.map((d) => {
    const obs = d.decision.observation;
    const plan = d.decision.plan;
    const action = d.decision.action;

    let chosenCard: string | null = null;
    let chosenBidCards: string | null = null;
    let chosenPremiumCall: string | null = null;

    if (action.type === "playCard") {
      chosenCard = cardStr(action.card);
    } else if (action.type === "selectBidCards") {
      chosenBidCards = cardsStr(action.cards);
    } else if (action.type === "makePremiumCall") {
      chosenPremiumCall = action.call;
    }

    return csvRow([
      d.gameId,
      d.roundNumber,
      d.decisionId,
      d.phase,
      d.playerId,
      d.trickNumber,
      ...flattenObservation(obs, d.playerId),
      plan.bid,
      plan.expectedTricks,
      plan.variance,
      plan.trickNumber,
      action.type,
      chosenCard,
      chosenBidCards,
      chosenPremiumCall,
    ]);
  });

  fs.writeFileSync(
    path.join(outputDir, "decisions.csv"),
    csvFile(headers, rows),
  );
}

/** Writes plan_cards.csv — one row per card in a decision's plan, linked by decision_id. */
function writePlanCardsCsv(
  decisions: DecisionTrace[],
  outputDir: string,
): void {
  const headers = [
    "game_id",
    "decision_id",
    "card",
    "p_try",
    "p_forced",
    "p_win",
    "classification",
  ];

  const rows: string[] = [];
  for (const d of decisions) {
    for (const pc of d.decision.plan.cards) {
      rows.push(
        csvRow([
          d.gameId,
          d.decisionId,
          cardStr(pc.card),
          pc.pTry,
          pc.pForced,
          pc.pWin,
          pc.classification,
        ]),
      );
    }
  }

  fs.writeFileSync(
    path.join(outputDir, "plan_cards.csv"),
    csvFile(headers, rows),
  );
}

/** Writes scored_moves.csv — one row per scored move during the playing phase, linked by decision_id. */
function writeScoredMovesCsv(
  decisions: DecisionTrace[],
  outputDir: string,
): void {
  const headers = [
    "game_id",
    "decision_id",
    "card",
    "score",
    "p_match_bid",
    "p_disrupt_premium",
  ];

  const rows: string[] = [];
  for (const d of decisions) {
    const scoredMoves = d.decision.debug?.allScoredMoves;
    if (!scoredMoves) continue;
    for (const sm of scoredMoves) {
      rows.push(
        csvRow([
          d.gameId,
          d.decisionId,
          cardStr(sm.card),
          sm.score,
          sm.pMatchBid,
          sm.pDisruptPremium,
        ]),
      );
    }
  }

  fs.writeFileSync(
    path.join(outputDir, "scored_moves.csv"),
    csvFile(headers, rows),
  );
}

/** Writes config.json — the full simulation config and runtime metadata for reproducibility. */
function writeConfigManifest(
  result: SimulationResult,
  durationMs: number,
  outputDir: string,
): void {
  const manifest = {
    timestamp: new Date().toISOString(),
    durationMs,
    gameCount: result.config.gameCount,
    gameConfig: result.config.gameConfig,
    botConfigs: Object.fromEntries(
      PLAYER_IDS.map((id, i) => [id, result.config.botConfigs[i]]),
    ),
    seed: result.config.seed,
    concurrency: result.config.concurrency,
    totals: {
      games: result.games.length,
      rounds: result.rounds.length,
      decisions: result.decisions.length,
    },
  };

  fs.writeFileSync(
    path.join(outputDir, "config.json"),
    JSON.stringify(manifest, null, 2) + "\n",
  );
}

/** Writes all 5 CSVs and the config manifest to the output directory. Creates the directory if needed. */
export function writeResults(
  result: SimulationResult,
  durationMs: number,
): void {
  const outputDir = result.config.outputDir;
  fs.mkdirSync(outputDir, { recursive: true });

  writeGamesCsv(result.games, outputDir);
  writeRoundsCsv(result.rounds, outputDir);
  writeDecisionsCsv(result.decisions, outputDir);
  writePlanCardsCsv(result.decisions, outputDir);
  writeScoredMovesCsv(result.decisions, outputDir);
  writeConfigManifest(result, durationMs, outputDir);
}
