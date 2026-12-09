#!/usr/bin/env bash
#
# eval_results.sh - calibration report for Ninety-Nine bot simulation CSVs
#
# Usage:   ./eval_results.sh <data_dir> [out_dir]
#          TOP_N=100 ./eval_results.sh ./results/001
#          CONFIG_GROUPS="0,2/1" ./eval_results.sh ./results/001
#
# <data_dir> must contain: games.csv rounds.csv decisions.csv plan_cards.csv scored_moves.csv
#            and may contain config.json (the eval config; used to group players by configuration)
# Writes:  <out_dir>/report.txt          all players pooled, plus a head-to-head section when configs differ
#          <out_dir>/report_<X>.txt      the same report restricted to configuration X (only when configs differ)
#          <out_dir>/plan_breaks*.csv    the TOP_N largest single-trick drops in P(match), for reading by hand
#
# Players with identical configuration are pooled into one group (A, B, ...).
# CONFIG_GROUPS overrides the grouping: player indices, comma-separated, groups split by "/".
#
# Needs only bash and python3 (standard library, no pip packages).
#
set -euo pipefail

if [ "${1:-}" = "-h" ] || [ "${1:-}" = "--help" ] || [ $# -lt 1 ]; then
  sed -n '3,18p' "$0" | sed 's/^# \{0,1\}//'
  exit 0
fi

DATA_DIR="$1"
OUT_DIR="${2:-$DATA_DIR/analysis}"
TOP_N="${TOP_N:-50}"

command -v python3 >/dev/null 2>&1 || { echo "error: python3 is required" >&2; exit 1; }
for f in games rounds decisions plan_cards scored_moves; do
  [ -f "$DATA_DIR/$f.csv" ] || { echo "error: $DATA_DIR/$f.csv not found" >&2; exit 1; }
done
mkdir -p "$OUT_DIR"
# clear this script's own per-configuration outputs from an earlier run, so stale ones can't be misread
rm -f "$OUT_DIR/groups.tsv" "$OUT_DIR"/report_[A-H].txt "$OUT_DIR"/plan_breaks_[A-H].csv

# run_report <players> <label>: players = "" for everyone, or e.g. "0,2"; label = "" or the group letter
run_report() {
python3 - "$DATA_DIR" "$OUT_DIR" "$TOP_N" "$1" "$2" "${CONFIG_GROUPS:-}" <<'PYCODE'
import csv, json, math, os, re, sys
from collections import Counter, defaultdict

data_dir, out_dir, TOP_N = sys.argv[1], sys.argv[2], int(sys.argv[3])
ONLY = sys.argv[4] if len(sys.argv) > 4 else ""
LABEL = sys.argv[5] if len(sys.argv) > 5 else ""
GROUPS_OVERRIDE = sys.argv[6] if len(sys.argv) > 6 else ""
PLAYERS = sorted(int(x) for x in ONLY.split(",") if x.strip() != "") if ONLY else [0, 1, 2]
POOLED = not ONLY
EPS = 1e-9

# ----------------------------------------------------------------------------
# Reference values from the design doc (section D), printed beside measurements
# ----------------------------------------------------------------------------
DESIGN_SUIT_BIAS = {"d": 1.40, "s": 1.10, "h": 0.85, "c": 0.65}
DESIGN_RANK_BIAS = {"A": 0.70, "K": 0.70, "Q": 1.00, "J": 1.25, "10": 1.25,
                    "9": 1.25, "8": 1.00, "7": 0.90, "6": 0.90}
SUIT_VALUE = {"d": 0, "s": 1, "h": 2, "c": 3}
SUIT_NAME = {"c": "clubs", "h": "hearts", "s": "spades", "d": "diamonds", None: "none"}
RANKS = ["A", "K", "Q", "J", "10", "9", "8", "7", "6"]
RANK_POS = {r: i for i, r in enumerate(RANKS)}          # lower index = higher rank
SUIT_ALIASES = {"c": "c", "h": "h", "s": "s", "d": "d",
                "♣": "c", "♥": "h", "♠": "s", "♦": "d"}

# ----------------------------------------------------------------------------
# Helpers
# ----------------------------------------------------------------------------
def load(name):
    with open(os.path.join(data_dir, name + ".csv"), newline="", encoding="utf-8-sig") as f:
        return list(csv.DictReader(f))

def norm_suit(x):
    x = (x or "").strip().lower()
    return SUIT_ALIASES.get(x[0]) if x else None

def parse_card(text):
    """Returns a normalised key such as 'Ah' or '10d'. Accepts 'Ah', 'ah', 'Th', 'hA', 'A♥'."""
    c = (text or "").strip()
    if ":" in c:                       # tolerate 'player-1:Ah'
        c = c.split(":")[-1].strip()
    if not c:
        return None
    for rank, suit in ((c[:-1], c[-1]), (c[1:], c[0])):
        rank = rank.upper()
        if rank == "T":
            rank = "10"
        s = SUIT_ALIASES.get(suit.lower())
        if s and rank in RANK_POS:
            return rank + s
    raise ValueError("cannot parse card %r" % text)

def cards(text):
    return [k for k in (parse_card(t) for t in re.split(r"[;,\s|]+", text or "")) if k]

def suit_of(card): return card[-1]
def rank_of(card): return card[:-1]

def num(x):
    try:
        return float(x)
    except (TypeError, ValueError):
        return None

def truthy(x): return str(x).strip().lower() in ("true", "1", "yes", "t")

def pidx(player_id):
    m = re.search(r"(\d+)\s*$", player_id or "")
    if not m:
        raise ValueError("cannot read player index from %r" % player_id)
    return int(m.group(1))

def id_key(x):
    v = num(x)
    return (0, v, "") if v is not None else (1, 0.0, str(x))

def mean(xs):
    xs = list(xs)
    return sum(xs) / len(xs) if xs else float("nan")

def median(xs):
    xs = sorted(xs)
    if not xs:
        return float("nan")
    m = len(xs) // 2
    return xs[m] if len(xs) % 2 else (xs[m - 1] + xs[m]) / 2

def moe(p, n):
    """95% margin of error for a rate (Wilson half-width, so it stays honest at 0% and 100%)."""
    if not n:
        return float("nan")
    z = 1.96
    return z * math.sqrt(max(p * (1 - p), 0.0) / n + z * z / (4.0 * n * n)) / (1 + z * z / n)

def pct(x): return "n/a" if x != x else "%.1f%%" % (100 * x)
def pp(x):  return "n/a" if x != x else "%+.1f" % (100 * x)       # percentage points
def f3(x):  return "n/a" if x is None or x != x else "%.3f" % x
def f2(x):  return "n/a" if x is None or x != x else "%.2f" % x

def table(headers, rows):
    rows = [[str(c) for c in r] for r in rows]
    widths = [max(len(h), *(len(r[i]) for r in rows)) if rows else len(h) for i, h in enumerate(headers)]
    line = "  ".join(h.ljust(w) for h, w in zip(headers, widths))
    print(line)
    print("  ".join("-" * w for w in widths))
    for r in rows:
        print("  ".join(c.ljust(w) for c, w in zip(r, widths)))
    if not rows:
        print("(no rows)")

def poisson_binomial(probs):
    dist = [1.0]
    for p in probs:
        nxt = [0.0] * (len(dist) + 1)
        for k, v in enumerate(dist):
            nxt[k] += v * (1 - p)
            nxt[k + 1] += v * p
        dist = nxt
    return dist

def section(title, fn):
    print()
    print("=" * 78)
    print(title)
    print("=" * 78)
    try:
        fn()
    except KeyError as e:
        print("SKIPPED: column not found in the CSV: %s" % e)
    except Exception as e:                                  # keep the rest of the report alive
        print("SKIPPED: %s: %s" % (type(e).__name__, e))

def calib_rows(items, pred, hit, label_fn, order=None):
    """Group items by label; one row per group: n, mean predicted, actual rate, gap, margin."""
    groups = defaultdict(list)
    for it in items:
        groups[label_fn(it)].append(it)
    keys = order if order is not None else sorted(groups, key=lambda k: (str(type(k)), k))
    out = []
    for k in keys:
        g = groups.get(k)
        if not g:
            continue
        p = mean(pred(x) for x in g)
        a = mean(1.0 if hit(x) else 0.0 for x in g)
        out.append([k, len(g), f3(p), f3(a), pp(a - p), "+/-" + ("%.1f" % (100 * moe(a, len(g))))])
    return out

CALIB_HEAD = ["group", "n", "predicted", "actual", "gap (pts)", "95% margin"]

def bin_label(p):
    b = min(int(p * 10), 9)
    return "%.1f-%.1f" % (b / 10, (b + 1) / 10)
BIN_ORDER = ["%.1f-%.1f" % (b / 10, (b + 1) / 10) for b in range(10)]

# ----------------------------------------------------------------------------
# Load
# ----------------------------------------------------------------------------
games = load("games")
rounds = load("rounds")
decisions = load("decisions")
plan_cards = load("plan_cards")
scored_moves = load("scored_moves")

print("Ninety-Nine bot simulation - calibration report")
print("data: %s" % os.path.abspath(data_dir))
print("rows: games=%d rounds=%d decisions=%d plan_cards=%d scored_moves=%d"
      % (len(games), len(rounds), len(decisions), len(plan_cards), len(scored_moves)))
print()
print("Reading guide: 'gap' is actual minus predicted, in percentage points. A negative gap")
print("means the bot was over-confident. Ignore any gap smaller than its 95% margin.")

# ----------------------------------------------------------------------------
# Configurations: players with identical settings are pooled into one group
# ----------------------------------------------------------------------------
def flatten(d, prefix=""):
    out = {}
    for k, v in (d or {}).items():
        if isinstance(v, dict):
            out.update(flatten(v, prefix + str(k) + "."))
        else:
            out[prefix + str(k)] = v
    return out

def load_seat_configs():
    """Returns {player index: config dict} or None. Accepts {"seats": [...]} or {"botConfigs": {"player-0": {...}}}."""
    path = os.path.join(data_dir, "config.json")
    if not os.path.isfile(path):
        return None
    try:
        with open(path) as f:
            cfg = json.load(f)
    except Exception as e:
        print("\nWARNING - config.json could not be read (%s); players are not grouped." % e)
        return None
    seats = {}
    if isinstance(cfg, dict) and isinstance(cfg.get("seats"), list):
        for i, sc in enumerate(cfg["seats"][:3]):
            seats[i] = sc if isinstance(sc, dict) else {"type": str(sc)}
    elif isinstance(cfg, dict) and isinstance(cfg.get("seats"), dict):
        for k, v in cfg["seats"].items():
            try:
                seats[pidx(k)] = v if isinstance(v, dict) else {"type": str(v)}
            except ValueError:
                pass
    elif isinstance(cfg, dict) and isinstance(cfg.get("botConfigs"), dict):
        for k, v in cfg["botConfigs"].items():
            try:
                seats[pidx(k)] = v if isinstance(v, dict) else {"value": v}
            except ValueError:
                pass
    return seats or None

SEAT_CFG = load_seat_configs()

def build_groups():
    if GROUPS_OVERRIDE.strip():
        gs = [sorted(int(x) for x in part.split(",") if x.strip() != "") for part in GROUPS_OVERRIDE.split("/")]
        gs = [g for g in gs if g]
    elif SEAT_CFG:
        by_sig = defaultdict(list)
        for i in range(3):
            by_sig[json.dumps(SEAT_CFG.get(i, {}), sort_keys=True)].append(i)
        gs = sorted(by_sig.values())
    else:
        gs = [[0, 1, 2]]
    return [("ABCDEFGH"[i], g) for i, g in enumerate(sorted(gs))]

GROUPS = build_groups()                       # [(letter, [player indices])]
GROUP_OF = {p: lab for lab, ps in GROUPS for p in ps}

def group_name(lab, ps):
    return "%s (%s)" % (lab, ", ".join("player-%d" % p for p in ps))

def describe(p):
    if not SEAT_CFG:
        return "no config.json"
    flat = flatten(SEAT_CFG.get(p, {}))
    typ = flat.pop("type", None)
    short = lambda k: k.replace("botConfig.", "").replace("scoringConstants.", "")
    rest = ", ".join("%s=%s" % (short(k), flat[k]) for k in sorted(flat))
    return ((str(typ) + ": ") if typ else "") + (rest if rest else "defaults")

if not POOLED:
    print()
    print("RESTRICTED TO CONFIGURATION %s: %s" % (LABEL or "?", ", ".join("player-%d" % p for p in PLAYERS)))
    print("Sections 0 and 10 still cover every player; everything else covers only these players.")
if SEAT_CFG or len(GROUPS) > 1:
    print()
    print("Configurations (players with identical settings are pooled):")
    table(["group", "players", "settings"],
          [[lab, ", ".join("player-%d" % p for p in ps), describe(ps[0])] for lab, ps in GROUPS])
if POOLED and len(GROUPS) > 1:
    with open(os.path.join(out_dir, "groups.tsv"), "w") as f:
        for lab, ps in GROUPS:
            f.write("%s\t%s\n" % (lab, ",".join(str(p) for p in ps)))

# ----------------------------------------------------------------------------
# Shared structures. Built once; sections below report on them.
# ----------------------------------------------------------------------------
build_errors = []

rounds_by = {}                       # (game, round) -> row
try:
    for r in rounds:
        rounds_by[(r["game_id"], r["round_number"])] = r
except KeyError as e:
    build_errors.append("rounds.csv: missing column %s" % e)

def round_player(r, n, field):
    return r["p%d_%s" % (n, field)]

plan_by = defaultdict(list)          # (game, decision) -> [(card, p_try, p_forced, p_win, classification)]
try:
    for row in plan_cards:
        plan_by[(row["game_id"], row["decision_id"])].append(
            (parse_card(row["card"]), num(row["p_try"]), num(row["p_forced"]),
             num(row["p_win"]), row.get("classification", "")))
except (KeyError, ValueError) as e:
    build_errors.append("plan_cards.csv: %s" % e)

moves_by = defaultdict(list)         # (game, decision) -> [(card, score, p_match_bid)]
try:
    for row in scored_moves:
        moves_by[(row["game_id"], row["decision_id"])].append(
            (parse_card(row["card"]), num(row["score"]), num(row["p_match_bid"])))
except (KeyError, ValueError) as e:
    build_errors.append("scored_moves.csv: %s" % e)

bidding = {}                         # (game, round, player) -> info about the bidding decision
plays = defaultdict(list)            # (game, round) -> playing decisions in play order
try:
    for d in decisions:
        g, r = d["game_id"], d["round_number"]
        phase = (d.get("phase") or "").strip().lower()
        action = (d.get("action_type") or "").strip()
        if phase == "bidding" or action == "selectBidCards":
            p = pidx(d["player_id"])
            discards = cards(d.get("chosen_bid_cards") or d.get("my_bid_cards") or "")
            hand12 = list(dict.fromkeys(cards(d.get("my_hand", "")) + discards))
            kept = [c for c in hand12 if c not in discards]
            bidding[(g, r, p)] = {"row": d, "discards": discards, "hand12": hand12, "kept": kept}
        elif phase == "playing" or action == "playCard":
            plays[(g, r)].append(d)
    for k in plays:
        plays[k].sort(key=lambda d: id_key(d["decision_id"]))
except (KeyError, ValueError) as e:
    build_errors.append("decisions.csv: %s" % e)

# Rebuild every trick from the playing decisions (assumes decision_id order = play order).
tricks = defaultdict(list)           # (game, round) -> [{"num", "plays":[(player, card)], "leader", "winner", "win_card"}]
card_won = {}                        # (game, round, card) -> bool
play_info = {}                       # (game, round, card) -> how and when the card was played
try:
    for (g, r), rows in plays.items():
        trump = norm_suit(rounds_by[(g, r)].get("trump", "")) if (g, r) in rounds_by else None
        by_trick = defaultdict(list)
        for d in rows:
            t_num = int(float(d["trick_number"]))
            card = parse_card(d["chosen_card"])
            pos = len(by_trick[t_num])
            by_trick[t_num].append((pidx(d["player_id"]), card))
            sc = [x for _, x, _ in moves_by.get((g, d["decision_id"]), []) if x is not None]
            play_info[(g, r, card)] = {
                "trick": t_num, "pos": pos, "player": pidx(d["player_id"]),
                "dead": (max(sc) <= 1e-12) if sc else False,      # every legal move scored 0: bid already lost
                "hand": cards(d.get("my_hand", "")), "trump": trump}
        for t in sorted(by_trick):
            seq = by_trick[t]
            led = suit_of(seq[0][1])
            def strength(card):
                if trump and suit_of(card) == trump:
                    return (2, -RANK_POS[rank_of(card)])
                if suit_of(card) == led:
                    return (1, -RANK_POS[rank_of(card)])
                return (0, 0)
            winner, win_card = max(seq, key=lambda pc: strength(pc[1]))
            tricks[(g, r)].append({"num": t, "plays": seq, "leader": seq[0][0],
                                   "winner": winner, "win_card": win_card})
            for _, c in seq:
                card_won[(g, r, c)] = (c == win_card)
                play_info[(g, r, c)]["led"] = led
except (KeyError, ValueError) as e:
    build_errors.append("trick reconstruction: %s" % e)

# One record per player per round, joining the bidding decision to the outcome.
PR_FULL = []                         # every player
PR_ALL_KEYS = set()
try:
    for (g, r, p), info in sorted(bidding.items(), key=lambda kv: (id_key(kv[0][0]), id_key(kv[0][1]), kv[0][2])):
        rr = rounds_by.get((g, r))
        if rr is None:
            continue
        PR_ALL_KEYS.add((g, r, p))
        d = info["row"]
        bid = int(float(round_player(rr, p, "bid")))
        won = int(float(round_player(rr, p, "tricks_won")))
        trump = norm_suit(rr.get("trump", ""))
        plan = {c: (pt, pf, pw, cl) for c, pt, pf, pw, cl in plan_by.get((g, d["decision_id"]), [])
                if c in info["kept"] or not info["kept"]}
        probs = [v[2] for v in plan.values() if v[2] is not None]
        pmf = poisson_binomial(probs) if probs else None
        suit_len = Counter(suit_of(c) for c in info["kept"])
        PR_FULL.append({
            "g": g, "r": r, "p": p, "bid": bid, "won": won,
            "ok": truthy(round_player(rr, p, "succeeded")),
            "seat": rr.get("p%d_seat_position" % p, ""),
            "score": num(rr.get("p%d_total_round_score" % p)),
            "trump": trump, "kept": info["kept"], "discards": info["discards"], "hand12": info["hand12"],
            "plan": plan, "pmf": pmf,
            "pmatch": (pmf[bid] if pmf and 0 <= bid < len(pmf) else None),
            "exp": num(d.get("plan_expected_tricks")), "var": num(d.get("plan_variance")),
            "longest": max(suit_len.values()) if suit_len else 0, "suit_len": suit_len,
            "uncertain": sum(1 for v in probs if 0.15 < v < 0.85),
        })
except (KeyError, ValueError) as e:
    build_errors.append("joining bidding decisions to rounds: %s" % e)
PR = [x for x in PR_FULL if x["p"] in PLAYERS]      # the players this report covers

if build_errors:
    print()
    print("WARNING - some inputs could not be read as expected; affected sections will be thin or skipped:")
    for e in build_errors:
        print("  - " + e)

# ----------------------------------------------------------------------------
# 0. Sanity checks
# ----------------------------------------------------------------------------
def s0():
    rows = []
    n = bad_range = bad_order = 0
    for lst in plan_by.values():
        for c, pt, pf, pw, cl in lst:
            n += 1
            if any(v is None or v < -EPS or v > 1 + EPS for v in (pt, pf, pw)):
                bad_range += 1
            elif pf > pt + 1e-6:
                bad_order += 1
    rows.append(["plan_cards probabilities outside 0..1 (or blank)", bad_range, n])
    rows.append(["plan_cards with p_forced > p_try", bad_order, n])

    n = not_top = missing = 0
    n9 = bad9 = 0
    for rows_ in plays.values():
        seen = Counter()
        for d in rows_:
            t_num = int(float(d["trick_number"]))
            pos = seen[t_num]                 # 0 = led, 1 = second, 2 = last to play
            seen[t_num] += 1
            mv = moves_by.get((d["game_id"], d["decision_id"]))
            if not mv:
                continue
            n += 1
            chosen = parse_card(d["chosen_card"])
            scores = [s for _, s, _ in mv if s is not None]
            if not scores:
                continue
            best = max(scores)
            mine = [s for c, s, _ in mv if c == chosen and s is not None]
            if not mine:
                missing += 1
            elif mine[0] < best - 1e-9:
                not_top += 1
            if t_num == 9 and pos == 2:
                n9 += 1
                if any(pm is None or min(abs(pm), abs(pm - 1)) > 1e-6 for _, _, pm in mv):
                    bad9 += 1
    rows.append(["playing decisions where the chosen card was not top-scored", not_top, n])
    rows.append(["playing decisions where the chosen card has no scored_moves row", missing, n])
    rows.append(["trick-9 decisions by the last player where p_match_bid is not exactly 0 or 1", bad9, n9])

    n = bad = 0
    for (g, r), ts in tricks.items():
        rr = rounds_by.get((g, r))
        if rr is None:
            continue
        got = Counter(t["winner"] for t in ts)
        for p in range(3):
            n += 1
            if got.get(p, 0) != int(float(round_player(rr, p, "tricks_won"))):
                bad += 1
    rows.append(["player-rounds where rebuilt trick counts differ from rounds.csv", bad, n])

    n = badbid = badkept = 0
    diffs = []
    for x in PR_FULL:
        n += 1
        if len(x["discards"]) == 3 and sum(SUIT_VALUE[suit_of(c)] for c in x["discards"]) != x["bid"]:
            badbid += 1
        if len(x["kept"]) != 9:
            badkept += 1
        if x["exp"] is not None and x["plan"]:
            diffs.append(abs(x["exp"] - sum(v[2] for v in x["plan"].values() if v[2] is not None)))
    rows.append(["player-rounds where discard suits do not add up to the recorded bid", badbid, n])
    rows.append(["player-rounds where the kept hand is not 9 cards", badkept, n])
    table(["check", "failures", "out of"], rows)
    if diffs:
        print()
        print("Bidding plan_expected_tricks vs sum of p_win: mean absolute difference %.4f (expect ~0)" % mean(diffs))
    print()
    print("If 'rebuilt trick counts differ' is not 0, decision_id order is not play order (or the")
    print("card/trump format was misread), and sections 4-6 below should not be trusted.")

# ----------------------------------------------------------------------------
# 1. Is P(match) calibrated at bidding?
# ----------------------------------------------------------------------------
def s1():
    items = [x for x in PR if x["pmatch"] is not None]
    if not items:
        print("No bidding decisions with plan_cards rows were found.")
        return
    p = mean(x["pmatch"] for x in items)
    a = mean(1.0 if x["ok"] else 0.0 for x in items)
    print("P(match) is rebuilt from the bidding-time p_win values with the Poisson-binomial recurrence.")
    print()
    print("Overall: predicted %.3f, actual %.3f, gap %s pts (95%% margin +/-%.1f), n=%d"
          % (p, a, pp(a - p), 100 * moe(a, len(items)), len(items)))
    pred, hit = (lambda x: x["pmatch"]), (lambda x: x["ok"])
    print("\nBy predicted P(match):")
    table(CALIB_HEAD, calib_rows(items, pred, hit, lambda x: bin_label(x["pmatch"]), BIN_ORDER))
    print("\nBy bid:")
    table(CALIB_HEAD, calib_rows(items, pred, hit, lambda x: x["bid"], list(range(10))))
    print("\nBy trump:")
    table(CALIB_HEAD, calib_rows(items, pred, hit, lambda x: "trump deal" if x["trump"] else "no trump"))
    print("\nBy player (fixed identity, tied to bot config):")
    table(CALIB_HEAD, calib_rows(items, pred, hit, lambda x: "player-%d" % x["p"], ["player-%d" % i for i in PLAYERS]))
    print("\nBy seat (1 leads the first trick):")
    table(CALIB_HEAD, calib_rows(items, pred, hit, lambda x: "seat " + str(x["seat"])))
    print("\nBy longest suit in the kept hand:")
    table(CALIB_HEAD, calib_rows(items, pred, hit, lambda x: "%d cards" % x["longest"]))
    print("\nBy number of uncertain cards (p_win between 0.15 and 0.85):")
    def unc(x):
        u = x["uncertain"]
        return "0-1" if u <= 1 else "2-3" if u <= 3 else "4+"
    table(CALIB_HEAD, calib_rows(items, pred, hit, unc, ["0-1", "2-3", "4+"]))
    print()
    print("Reading: a similar gap in every row suggests a flat correction. A gap that grows with")
    print("suit length or with uncertain cards points at the per-card independence assumption.")

# ----------------------------------------------------------------------------
# 2. Which way does the bot miss?
# ----------------------------------------------------------------------------
def s2():
    obs = []
    for r in rounds:
        for p in PLAYERS:
            obs.append((int(float(round_player(r, p, "bid"))), int(float(round_player(r, p, "tricks_won"))),
                        num(r.get("p%d_total_round_score" % p))))
    def row(label, g):
        n = len(g)
        made = sum(1 for b, w, _ in g if w == b) / n
        under = sum(1 for b, w, _ in g if w < b) / n
        over = sum(1 for b, w, _ in g if w > b) / n
        sc = [s for _, _, s in g if s is not None]
        return [label, n, pct(made), pct(under), pct(over), "%+.2f" % mean(w - b for b, w, _ in g),
                f2(mean(sc)) if sc else "n/a"]
    rows = [row(b, [o for o in obs if o[0] == b]) for b in range(10) if any(o[0] == b for o in obs)]
    rows.append(row("all", obs))
    table(["bid", "n", "made", "too few", "too many", "mean tricks-bid", "mean round score"], rows)
    print("\nBy player:")
    p_rows = [row("player-%d" % p,
                  [(int(float(round_player(r, p, "bid"))), int(float(round_player(r, p, "tricks_won"))),
                    num(r.get("p%d_total_round_score" % p))) for r in rounds])
              for p in PLAYERS]
    table(["player", "n", "made", "too few", "too many", "mean tricks-bid", "mean round score"], p_rows)
    print()
    print("Reading: 'too many' dominant -> p_forced is too low (ENDPLAY, UNDERPLAY_RATE).")
    print("         'too few' dominant  -> p_try is too high (HONOUR_BOOST, ENTRY, ruff constants).")
    print("'mean round score' by bid shows what maximising P(match) costs in points.")

# ----------------------------------------------------------------------------
# 3. Is the spread right?
# ----------------------------------------------------------------------------
def s3():
    items = [x for x in PR if x["pmf"] is not None]
    if not items:
        print("No bidding plans found.")
        return
    def stats(g):
        exp = [x["exp"] if x["exp"] is not None else sum(k * v for k, v in enumerate(x["pmf"])) for x in g]
        var = [x["var"] if x["var"] is not None
               else sum(v[2] * (1 - v[2]) for v in x["plan"].values() if v[2] is not None) for x in g]
        err = [x["won"] - e for x, e in zip(g, exp)]
        mse = mean(e * e for e in err)
        return [len(g), "%+.3f" % mean(err), f3(mean(var)), f3(mse),
                f2(mse / mean(var)) if mean(var) > 0 else "n/a"]
    spread_headers = ["group", "n", "mean error (actual-expected)", "predicted variance", "actual squared error", "ratio"]
    rows = [["all"] + stats(items)]
    for lab, g in (("no trump", [x for x in items if not x["trump"]]),
                   ("trump deal", [x for x in items if x["trump"]])):
        if g:
            rows.append([lab] + stats(g))
    table(spread_headers, rows)
    print("\nBy player:")
    table(spread_headers, [["player-%d" % p] + stats([x for x in items if x["p"] == p])
                           for p in PLAYERS if any(x["p"] == p for x in items)])
    print()
    print("Reading: ratio near 1 is good. Well above 1 means outcomes are more spread out than the")
    print("model believes, the signature of cards in one suit winning or losing together.")
    print()
    print("Trick-count distribution, predicted vs actual (player-rounds):")
    exp_counts = [0.0] * 10
    act = Counter()
    for x in items:
        for k, v in enumerate(x["pmf"][:10]):
            exp_counts[k] += v
        act[x["won"]] += 1
    table(["tricks", "predicted", "actual", "difference"],
          [[k, "%.1f" % exp_counts[k], act.get(k, 0), "%+.1f" % (act.get(k, 0) - exp_counts[k])] for k in range(10)])

# ----------------------------------------------------------------------------
# 4. Per-card calibration
# ----------------------------------------------------------------------------
def s4():
    items = []
    for x in PR:
        for c, (pt, pf, pw, cl) in x["plan"].items():
            key = (x["g"], x["r"], c)
            if pw is None or key not in card_won:
                continue
            if pt is not None and pf is not None and abs(pt - pf) < 1e-9:
                role = "either (p_try = p_forced)"
            elif pt is not None and abs(pw - pt) < 1e-9:
                role = "planned winner (p_try)"
            else:
                role = "planned loser (p_forced)"
            kind = ("no-trump deal" if not x["trump"] else
                    "trump card" if suit_of(c) == x["trump"] else "side suit in trump deal")
            n_suit = x["suit_len"][suit_of(c)]
            info = play_info.get(key, {})
            items.append({"role": role, "p": pw, "won": card_won[key], "rank": rank_of(c), "kind": kind,
                          "len": "5+" if n_suit >= 5 else str(n_suit), "cls": cl,
                          "alive": not info.get("dead", False), "info": info, "card": c})
    if not items:
        print("No cards could be joined to trick outcomes.")
        return
    print("Each kept card at bidding time: its assigned p_win against whether it later won its trick.")
    print("Roles are fixed at bidding; the bot re-plans during play, so some drift is expected.")
    pred, hit = (lambda i: i["p"]), (lambda i: i["won"])
    for role in ("planned winner (p_try)", "planned loser (p_forced)", "either (p_try = p_forced)"):
        g = [i for i in items if i["role"] == role]
        if not g:
            continue
        print("\n--- %s, n=%d ---" % (role, len(g)))
        print("By assigned probability:")
        table(CALIB_HEAD, calib_rows(g, pred, hit, lambda i: bin_label(i["p"]), BIN_ORDER))
        print("\nBy rank:")
        table(CALIB_HEAD, calib_rows(g, pred, hit, lambda i: i["rank"], RANKS))
        print("\nBy card type:")
        table(CALIB_HEAD, calib_rows(g, pred, hit, lambda i: i["kind"]))
        print("\nBy number of cards held in that suit:")
        table(CALIB_HEAD, calib_rows(g, pred, hit, lambda i: i["len"], ["1", "2", "3", "4", "5+"]))
        alive = [i for i in g if i["alive"]]
        print("\nSame cards, leaving out any played after the bid was already lost (%d of %d kept)."
              % (len(alive), len(g)))
        print("These rows are the ones to tune against: dead-bid play is arbitrary and distorts the rest.")
        print("By rank, bid still alive:")
        table(CALIB_HEAD, calib_rows(alive, pred, hit, lambda i: i["rank"], RANKS))
        print("\nBy number of cards held in that suit, bid still alive:")
        table(CALIB_HEAD, calib_rows(alive, pred, hit, lambda i: i["len"], ["1", "2", "3", "4", "5+"]))
        print("\nBy card type, bid still alive:")
        table(CALIB_HEAD, calib_rows(alive, pred, hit, lambda i: i["kind"]))

    tl = [i for i in items if i["role"] == "planned loser (p_forced)" and i["kind"] == "trump card"]
    if tl:
        how = Counter()
        for i in tl:
            if not i["won"]:
                continue
            inf = i["info"]
            trump = inf.get("trump")
            other_suit = any(suit_of(c) != trump for c in inf.get("hand", []) if c != i["card"])
            if inf.get("pos") == 0:
                k = ("led it, with another suit in hand (chosen)" if other_suit
                     else "led it, holding only trumps (no choice)")
            elif inf.get("led") == trump:
                k = "followed a trump lead (had to play a trump)"
            elif other_suit:
                k = "ruffed, with a non-trump card it could have thrown (chosen)"
            else:
                k = "ruffed, holding only trumps (no choice)"
            how[(k, "bid already lost" if inf.get("dead") else "bid still alive")] += 1
        wins = sum(how.values())
        print("\n--- Trump cards planned as losers: %d, of which %d won (%s) ---" % (len(tl), wins, pct(wins / len(tl))))
        print("How the winners won:")
        table(["how", "bid state when played", "cards", "share of wins"],
              [[k[0], k[1], v, pct(v / wins)] for k, v in sorted(how.items(), key=lambda kv: -kv[1])] if wins else [])
        print("Reading: 'no choice' and 'followed a trump lead' are genuine forced wins (a p_forced gap).")
        print("'Chosen' with the bid alive means the bot decided to win with it: the plan changed, and")
        print("p_forced is not at fault. 'Chosen' with the bid lost is arbitrary dead-bid play.")
    cls = [i for i in items if i["cls"]]
    if cls:
        print("\nBy logged classification (all roles):")
        table(CALIB_HEAD, calib_rows(cls, pred, hit, lambda i: i["cls"]))
    print()
    print("Where to look: K/Q/J winners -> HONOUR_BOOST. Low cards in 4+ suits -> ENTRY.")
    print("Trump cards and side suits in trump deals -> RUFF_* constants and the not-ruffed term.")
    print("Planned losers that win too often -> ENDPLAY and UNDERPLAY_RATE.")

# ----------------------------------------------------------------------------
# 5. The cost of ignoring the lead
# ----------------------------------------------------------------------------
def s5():
    obs = []
    for r in rounds:
        for p in PLAYERS:
            obs.append((str(r.get("p%d_seat_position" % p, "")), truthy(round_player(r, p, "succeeded")),
                        num(r.get("p%d_total_round_score" % p))))
    rows = []
    for seat in sorted(set(o[0] for o in obs)):
        g = [o for o in obs if o[0] == seat]
        a = mean(1.0 if o[1] else 0.0 for o in g)
        sc = [o[2] for o in g if o[2] is not None]
        rows.append(["seat " + seat, len(g), pct(a), "+/-%.1f" % (100 * moe(a, len(g))), f2(mean(sc)) if sc else "n/a"])
    print("Success by seat position (0 = dealer, 1 = leads the first trick, 2 = second to play):")
    table(["seat", "n", "made bid", "95% margin", "mean round score"], rows)
    print("\nSuccess by player (fixed identity):")
    p_rows = []
    for p in PLAYERS:
        g = [(truthy(round_player(r, p, "succeeded")), num(r.get("p%d_total_round_score" % p))) for r in rounds]
        a = mean(1.0 if ok else 0.0 for ok, _ in g)
        sc = [s for _, s in g if s is not None]
        p_rows.append(["player-%d" % p, len(g), pct(a), "+/-%.1f" % (100 * moe(a, len(g))), f2(mean(sc)) if sc else "n/a"])
    table(["player", "n", "made bid", "95% margin", "mean round score"], p_rows)

    reached = held = 0
    bust_led = bust_followed = 0
    bust_trick = Counter()
    zero = {"leads first": [0, 0], "does not lead first": [0, 0]}
    for (g, r), ts in tricks.items():
        rr = rounds_by.get((g, r))
        if rr is None or len(ts) != 9:
            continue
        for p in PLAYERS:
            bid = int(float(round_player(rr, p, "bid")))
            cum, at = 0, (0 if bid == 0 else None)
            for i, t in enumerate(ts):
                if at is None:
                    cum += 1 if t["winner"] == p else 0
                    if cum == bid and i < 8:
                        at = i + 1
            if at is None:
                continue
            later = [t for t in ts[at:] if t["winner"] == p]
            if bid == 0:
                k = "leads first" if ts[0]["leader"] == p else "does not lead first"
                zero[k][0] += 1
                zero[k][1] += 0 if later else 1
            else:
                reached += 1
                held += 0 if later else 1
            if later:
                first = later[0]
                bust_trick[first["num"]] += 1
                if first["leader"] == p:
                    bust_led += 1
                else:
                    bust_followed += 1
    print()
    print("After reaching the bid exactly with tricks still to play (bids of 1 or more; the player")
    print("has just won a trick and so is on lead):")
    if reached:
        print("  reached %d times, then avoided every remaining trick %d times (%s)"
              % (reached, held, pct(held / reached)))
    else:
        print("  no cases")
    print()
    print("Bids of 0, by who leads the first trick:")
    table(["situation", "n", "took no tricks"],
          [[k, v[0], pct(v[1] / v[0]) if v[0] else "n/a"] for k, v in zero.items()])
    tot = bust_led + bust_followed
    if tot:
        print()
        print("First unwanted trick after being on target: won while leading %d (%s), while following %d (%s)"
              % (bust_led, pct(bust_led / tot), bust_followed, pct(bust_followed / tot)))
        print("By trick number: " + ", ".join("trick %d: %d" % (k, bust_trick[k]) for k in sorted(bust_trick)))
    print()
    print("Reading: a low hold rate, with most unwanted tricks won while leading, is the failure the")
    print("missing lead model predicts. It argues for the exit-card lookahead in the win branch.")

# ----------------------------------------------------------------------------
# 6. Where the plan breaks
# ----------------------------------------------------------------------------
def s6():
    seqs = defaultdict(list)             # (g, r, p) -> [(trick, decision row, chosen card, chosen p_match)]
    for (g, r), rows_ in plays.items():
        for d in rows_:
            mv = moves_by.get((g, d["decision_id"]))
            if not mv:
                continue
            if pidx(d["player_id"]) not in PLAYERS:
                continue
            chosen = parse_card(d["chosen_card"])
            pm = [m for c, _, m in mv if c == chosen and m is not None]
            if pm:
                seqs[(g, r, pidx(d["player_id"]))].append((int(float(d["trick_number"])), d, chosen, pm[0]))
    if not seqs:
        print("No scored moves found for playing decisions.")
        return
    final_ok = {(x["g"], x["r"], x["p"]): x["ok"] for x in PR}
    by_trick = defaultdict(lambda: {True: [], False: []})
    drops = []
    for key, seq in seqs.items():
        seq.sort(key=lambda s: s[0])
        ok = final_ok.get(key)
        for t, d, c, pm in seq:
            if ok is not None:
                by_trick[t][ok].append(pm)
        for (t, d, c, pm), (t2, d2, c2, pm2) in zip(seq, seq[1:]):
            drops.append({"delta": pm2 - pm, "game_id": key[0], "round_number": key[1], "player": key[2],
                          "trick": t, "decision_id": d["decision_id"], "card_played": c,
                          "card_won_trick": card_won.get((key[0], key[1], c), ""),
                          "bid": d.get("my_bid", ""), "tricks_won_before": d.get("my_tricks_won", ""),
                          "p_match_at_this_trick": pm, "p_match_at_next_trick": pm2,
                          "round_succeeded": "" if ok is None else ok})
    print("Mean P(match) of the chosen move, by trick, split by how the round ended:")
    table(["trick", "rounds that made the bid", "rounds that failed"],
          [[t, f3(mean(by_trick[t][True])), f3(mean(by_trick[t][False]))] for t in sorted(by_trick)])
    drops.sort(key=lambda x: x["delta"])
    worst = drops[:TOP_N]
    cols = ["delta", "game_id", "round_number", "player", "trick", "decision_id", "card_played",
            "card_won_trick", "bid", "tricks_won_before", "p_match_at_this_trick",
            "p_match_at_next_trick", "round_succeeded"]
    path = os.path.join(out_dir, "plan_breaks.csv" if POOLED else "plan_breaks_%s.csv" % (LABEL or "subset"))
    with open(path, "w", newline="") as f:
        w = csv.DictWriter(f, fieldnames=cols)
        w.writeheader()
        for x in worst:
            w.writerow({k: ("%.4f" % x[k] if isinstance(x[k], float) else x[k]) for k in cols})
    print()
    print("Largest single-trick drops in P(match) (top 15 shown; top %d written to %s):" % (len(worst), path))
    table(["drop", "game", "round", "player", "trick", "card", "won trick", "bid", "won before", "before", "after"],
          [["%+.3f" % x["delta"], x["game_id"], x["round_number"], x["player"], x["trick"], x["card_played"],
            x["card_won_trick"], x["bid"], x["tricks_won_before"], f3(x["p_match_at_this_trick"]),
            f3(x["p_match_at_next_trick"])] for x in worst[:15]])
    big = [x for x in drops if x["delta"] <= -0.3]
    if big:
        won = sum(1 for x in big if x["card_won_trick"] is True)
        print()
        print("Drops of 0.3 or more: %d. The card played had won its trick in %d (%s) and lost it in %d."
              % (len(big), won, pct(won / len(big)), len(big) - won))
        print("By trick: " + ", ".join("trick %d: %d" % (k, v) for k, v in sorted(Counter(x["trick"] for x in big).items())))
    print()
    print("Reading: 'won its trick' dominant means the bot keeps winning tricks it expected to lose;")
    print("'lost it' dominant means planned winners are failing. Drops into trick 9 are the final")
    print("resolution: a high value at trick 8 that ends at 0 is a late surprise worth replaying.")
    print("Open plan_breaks.csv and replay the worst cases by hand.")

# ----------------------------------------------------------------------------
# 7. Dead bids and decision margins
# ----------------------------------------------------------------------------
def s7():
    n = dead = tie = 0
    dead_by_trick = Counter()
    margins = []
    first_dead = {}
    for (g, r), rows_ in plays.items():
        for d in rows_:
            if pidx(d["player_id"]) not in PLAYERS:
                continue
            mv = [s for _, s, _ in moves_by.get((g, d["decision_id"]), []) if s is not None]
            if len(mv) < 2:
                continue
            n += 1
            mv.sort(reverse=True)
            margins.append(mv[0] - mv[1])
            t = int(float(d["trick_number"]))
            if mv[0] <= 1e-12:
                dead += 1
                dead_by_trick[t] += 1
                key = (g, r, pidx(d["player_id"]))
                first_dead[key] = min(first_dead.get(key, 99), t)
            elif mv[0] - mv[-1] <= 1e-12:
                tie += 1
    if not n:
        print("No playing decisions with two or more legal moves.")
        return
    print("Playing decisions with a real choice (2+ legal moves): %d" % n)
    print("  every move scores 0 (bid already lost, choice is arbitrary): %d (%s)" % (dead, pct(dead / n)))
    print("  every move scores the same non-zero value:                  %d (%s)" % (tie, pct(tie / n)))
    print("  margin between best and second-best move: median %.4f; under 0.01 in %s of decisions"
          % (median(margins), pct(sum(1 for m in margins if m < 0.01) / len(margins))))
    if dead:
        print()
        print("Dead decisions by trick: " + ", ".join("trick %d: %d" % (k, dead_by_trick[k]) for k in sorted(dead_by_trick)))
        left, took = [], []
        for (g, r, p), t0 in first_dead.items():
            ts = tricks.get((g, r), [])
            left.append(sum(1 for t in ts if t["num"] >= t0))
            took.append(sum(1 for t in ts if t["num"] >= t0 and t["winner"] == p))
        print("Player-rounds that went dead: %d of %d (%s)" % (len(first_dead), len(PR) or 1, pct(len(first_dead) / (len(PR) or 1))))
        print("From the first dead decision on: %.2f tricks left on average, of which the bot took %.2f"
              % (mean(left), mean(took)))
    print()
    print("Reading: this sizes the open dead-bid question. Each trick is worth 1 point, and a failing")
    print("opponent raises the contract bonus for the others, so arbitrary play here has a cost.")

# ----------------------------------------------------------------------------
# 8. Discard bias (what the bot itself discards)
# ----------------------------------------------------------------------------
def s8():
    held, disc = Counter(), Counter()
    for x in PR:
        if len(x["hand12"]) != 12 or len(x["discards"]) != 3:
            continue
        rel = lambda c: ("no-trump deal" if not x["trump"] else
                         "trump suit" if suit_of(c) == x["trump"] else "side suit")
        for c in x["hand12"]:
            for key in (("all",), ("suit", suit_of(c)), ("rank", rank_of(c)), ("rel", rel(c)),
                        ("cell", suit_of(c), rank_of(c)),
                        ("suit_nt" if not x["trump"] else "suit_t", suit_of(c))):
                held[key] += 1
                if c in x["discards"]:
                    disc[key] += 1
    if not held[("all",)]:
        print("No complete 12-card hands found (need my_hand plus chosen_bid_cards at the bidding decision).")
        return
    base = disc[("all",)] / held[("all",)]
    rel_bias = lambda k: (disc[k] / held[k] / base) if held[k] else float("nan")
    print("Relative bias = discard rate for the group / overall discard rate (%.3f). 1.00 = average." % base)
    print("The 'design' column is the guessed constant from the design doc.")
    print("\nBy suit:")
    table(["suit", "held", "discarded", "measured bias", "design", "no-trump deals", "trump deals"],
          [[SUIT_NAME[s], held[("suit", s)], disc[("suit", s)], f2(rel_bias(("suit", s))),
            f2(DESIGN_SUIT_BIAS[s]), f2(rel_bias(("suit_nt", s))), f2(rel_bias(("suit_t", s)))] for s in "dshc"])
    print("\nBy rank:")
    table(["rank", "held", "discarded", "measured bias", "design"],
          [[rk, held[("rank", rk)], disc[("rank", rk)], f2(rel_bias(("rank", rk))), f2(DESIGN_RANK_BIAS[rk])]
           for rk in RANKS])
    print("\nBy relation to trump:")
    table(["group", "held", "discarded", "measured bias"],
          [[k, held[("rel", k)], disc[("rel", k)], f2(rel_bias(("rel", k)))]
           for k in ("trump suit", "side suit", "no-trump deal") if held[("rel", k)]])
    print("\nSuit x rank (measured bias; cells with under 30 cards held are marked *):")
    table(["suit"] + RANKS,
          [[SUIT_NAME[s]] + [f2(rel_bias(("cell", s, rk))) + ("*" if held[("cell", s, rk)] < 30 else "")
                             for rk in RANKS] for s in "dshc"])
    print()
    print("Reading: the design multiplies a suit factor by a rank factor and ignores trump. If the")
    print("trump-suit row or the suit x rank grid departs from that product, tabulate by all three.")

# ----------------------------------------------------------------------------
# 9. Prior bid and table pressure
# ----------------------------------------------------------------------------
def s9():
    bids = []
    rows_ = []
    for r in rounds:
        b = [int(float(round_player(r, p, "bid"))) for p in range(3)]
        ok = [truthy(round_player(r, p, "succeeded")) for p in PLAYERS]
        bids.extend(b[p] for p in PLAYERS)
        rows_.append((b, ok))
    c = Counter(bids)
    print("Bid distribution (mean %.2f):" % mean(bids))
    table(["bid", "count", "share"], [[b, c[b], pct(c[b] / len(bids))] for b in range(10) if c[b]])
    gm = mean(bids)
    e_flat, e_mine, e_mean = [], [], []
    for b, _ in rows_:
        for p in PLAYERS:
            opp = (sum(b) - b[p]) / 2
            e_flat.append(abs(opp - 3))
            e_mine.append(abs(opp - (9 - b[p]) / 2))
            e_mean.append(abs(opp - gm))
    print()
    print("Predicting the opponents' average bid - mean absolute error (lower is better):")
    table(["predictor", "mean abs error"],
          [["flat 3 (PRIOR_BID)", f3(mean(e_flat))],
           ["(9 - my bid) / 2", f3(mean(e_mine))],
           ["overall mean bid (%.2f)" % gm, f3(mean(e_mean))]])
    print()
    print("Table pressure - sum of the three bids against the 9 tricks available:")
    out = []
    for lab, test in (("under 9", lambda s: s < 9), ("exactly 9", lambda s: s == 9), ("over 9", lambda s: s > 9)):
        g = [(b, ok) for b, ok in rows_ if test(sum(b))]
        if g:
            out.append([lab, len(g), pct(mean(sum(ok) / len(PLAYERS) for _, ok in g)), f2(mean(sum(ok) for _, ok in g))])
    table(["bids sum (all three players)", "rounds", "covered players making bid", "their successes per round"], out)
    print()
    print("Reading: a large gap between 'under 9' and 'over 9' means trick pressure matters and the")
    print("opponent-desire model should respond to it.")

# ----------------------------------------------------------------------------
# 10. Lower priority: trump, premium bids, game level
# ----------------------------------------------------------------------------
def s10():
    by_trump = defaultdict(list)
    sc = Counter()
    for r in rounds:
        ok = sum(1 for p in range(3) if truthy(round_player(r, p, "succeeded")))
        by_trump[norm_suit(r.get("trump", ""))].append(ok)
        sc[ok] += 1
    print("Trump frequency and success (the success count sets the next round's trump):")
    table(["trump", "rounds", "share", "players making bid"],
          [[SUIT_NAME[t], len(v), pct(len(v) / len(rounds)), pct(mean(v) / 3)]
           for t, v in sorted(by_trump.items(), key=lambda kv: -len(kv[1]))])
    print("\nPlayers succeeding per round:")
    table(["successes", "rounds", "share"], [[k, sc[k], pct(sc[k] / len(rounds))] for k in range(4)])

    prem = defaultdict(lambda: [0, 0])
    for r in rounds:
        t = (r.get("premium_type") or "").strip().lower()
        h = (r.get("premium_holder") or "").strip()
        if t and h:
            prem[t][0] += 1
            prem[t][1] += 1 if truthy(round_player(r, pidx(h), "succeeded")) else 0
    print("\nPremium bids:")
    table(["type", "rounds", "share of rounds", "holder made bid"],
          [[t, v[0], pct(v[0] / len(rounds)), pct(v[1] / v[0])] for t, v in sorted(prem.items())] or
          [["none", 0, pct(0), "n/a"]])
    print("Caution: disruption is not implemented, so nobody plays against a premium bid in this")
    print("data. These success rates are inflated and should not be used to tune premium decisions.")

    if games:
        rp = [num(g.get("rounds_played")) for g in games if num(g.get("rounds_played")) is not None]
        wins = Counter((g.get("winner_id") or "").strip() or "draw" for g in games)
        tb = sum(1 for g in games if truthy(g.get("is_tiebreaker", "")))
        print("\nGames: %d. Rounds per game: mean %.1f, min %d, max %d. Tiebreakers: %d."
              % (len(games), mean(rp), min(rp), max(rp), tb))
        table(["winner", "games", "share", "95% margin"],
              [[k, v, pct(v / len(games)), "+/-%.1f" % (100 * moe(v / len(games), len(games)))]
               for k, v in sorted(wins.items())])

# ----------------------------------------------------------------------------
# 0A. Head to head by configuration (pooled report only, when configurations differ)
# ----------------------------------------------------------------------------
def h2h():
    pr_by = {(x["g"], x["r"], x["p"]): x for x in PR_FULL}
    # metric name -> (kind, function of (round row, player index, bidding record or None))
    def m_made(r, p, x):  return 1.0 if truthy(round_player(r, p, "succeeded")) else 0.0
    def m_over(r, p, x):  return 1.0 if int(float(round_player(r, p, "tricks_won"))) > int(float(round_player(r, p, "bid"))) else 0.0
    def m_under(r, p, x): return 1.0 if int(float(round_player(r, p, "tricks_won"))) < int(float(round_player(r, p, "bid"))) else 0.0
    def m_low(r, p, x):   return 1.0 if int(float(round_player(r, p, "bid"))) <= 1 else 0.0
    def m_bid(r, p, x):   return float(round_player(r, p, "bid"))
    def m_won(r, p, x):   return float(round_player(r, p, "tricks_won"))
    def m_score(r, p, x): return num(r.get("p%d_total_round_score" % p))
    def m_pred(r, p, x):  return x["pmatch"] if x else None
    def m_gap(r, p, x):   return (m_made(r, p, x) - x["pmatch"]) if x and x["pmatch"] is not None else None
    def m_exp(r, p, x):   return x["exp"] if x else None
    metrics = [("made bid", "rate", m_made), ("took too many", "rate", m_over), ("took too few", "rate", m_under),
               ("bids of 0 or 1", "rate", m_low), ("mean bid", "num", m_bid), ("mean tricks won", "num", m_won),
               ("expected tricks at bidding", "num", m_exp), ("mean round score", "num", m_score),
               ("predicted P(match)", "rate", m_pred), ("calibration gap (actual - predicted)", "pts", m_gap)]

    def per_round(ps, fn):
        out = {}
        for key, r in rounds_by.items():
            vals = [fn(r, p, pr_by.get((key[0], key[1], p))) for p in ps]
            vals = [v for v in vals if v is not None]
            if vals:
                out[key] = sum(vals) / len(vals)
        return out

    print("Each row compares two configurations over the same rounds. 'margin' is a 95% margin on the")
    print("difference, paired by round. A difference smaller than its margin is noise. Rounds within")
    print("a game are not fully independent, so treat margins as slightly optimistic.")
    for i in range(len(GROUPS)):
        for j in range(i + 1, len(GROUPS)):
            (la, pa), (lb, pb) = GROUPS[i], GROUPS[j]
            print("\n%s  versus  %s" % (group_name(la, pa), group_name(lb, pb)))
            rows = []
            for name, kind, fn in metrics:
                a, b = per_round(pa, fn), per_round(pb, fn)
                keys = [k for k in a if k in b]
                if len(keys) < 2:
                    rows.append([name, "n/a", "n/a", "n/a", "n/a", ""])
                    continue
                d = [a[k] - b[k] for k in keys]
                md = mean(d)
                sd = math.sqrt(sum((v - md) ** 2 for v in d) / (len(d) - 1))
                mg = 1.96 * sd / math.sqrt(len(d))
                ma, mb = mean(a[k] for k in keys), mean(b[k] for k in keys)
                if kind == "pts":
                    cells = [pp(ma) + " pts", pp(mb) + " pts", pp(md) + " pts", "+/-%.1f" % (100 * mg)]
                elif kind == "rate":
                    cells = [pct(ma), pct(mb), pp(md) + " pts", "+/-%.1f" % (100 * mg)]
                else:
                    cells = [f2(ma), f2(mb), "%+.2f" % md, "+/-%.2f" % mg]
                rows.append([name] + cells + ["beyond noise" if abs(md) > mg else "within noise"])
            table(["metric", la, lb, "%s - %s" % (la, lb), "margin", "verdict"], rows)

    print("\nBid distribution by configuration (share of that configuration's bids):")
    dist = {lab: Counter(int(float(round_player(r, p, "bid"))) for r in rounds for p in ps) for lab, ps in GROUPS}
    tot = {lab: sum(c.values()) or 1 for lab, c in dist.items()}
    table(["bid"] + [lab for lab, _ in GROUPS],
          [[b] + [pct(dist[lab][b] / tot[lab]) for lab, _ in GROUPS]
           for b in range(10) if any(dist[lab][b] for lab, _ in GROUPS)])

    if games:
        wins = Counter()
        for g in games:
            w = (g.get("winner_id") or "").strip()
            if w:
                try:
                    wins[GROUP_OF.get(pidx(w))] += 1
                except ValueError:
                    pass
        print("\nGames won (an equal table would give each bot %s):" % pct(1 / 3))
        table(["group", "bots", "games won", "per bot", "share per bot", "95% margin"],
              [[lab, len(ps), wins[lab], f2(wins[lab] / len(ps)), pct(wins[lab] / len(ps) / len(games)),
                "+/-%.1f" % (100 * moe(wins[lab] / len(ps) / len(games), len(games)))] for lab, ps in GROUPS])
        print("Game wins need far more games than round-level measures; prefer the table above.")
    print()
    print("Full per-configuration reports (every section restricted to one configuration) are written")
    print("beside this file as report_<group>.txt. Use those for the per-card rows in section 4.")

section("0. SANITY CHECKS (fix any failures before reading further)", s0)
if POOLED and len(GROUPS) > 1:
    section("0A. HEAD TO HEAD BY CONFIGURATION", h2h)
section("1. IS P(MATCH) CALIBRATED AT BIDDING?", s1)
section("2. WHICH WAY DOES THE BOT MISS?", s2)
section("3. IS THE SPREAD RIGHT? (independence check)", s3)
section("4. PER-CARD CALIBRATION", s4)
section("5. THE COST OF IGNORING THE LEAD", s5)
section("6. WHERE THE PLAN BREAKS", s6)
section("7. DEAD BIDS AND DECISION MARGINS", s7)
section("8. DISCARD BIAS (opponent model: what this bot discards)", s8)
section("9. PRIOR BID AND TABLE PRESSURE (opponent model)", s9)
section("10. TRUMP, PREMIUM BIDS, GAME LEVEL (lower priority)", s10)

# ----------------------------------------------------------------------------
# 11. Post-bid play: does the bot shed its highest safe loser?
# ----------------------------------------------------------------------------
def s11():
    def cstrength(card, led_suit, trump_suit):
        if trump_suit and suit_of(card) == trump_suit:
            return (2, -RANK_POS[rank_of(card)])
        if suit_of(card) == led_suit:
            return (1, -RANK_POS[rank_of(card)])
        return (0, 0)

    pos_stats = {0: [0, 0], 1: [0, 0], 2: [0, 0]}
    pos2_cases = []

    for (g, r), rows_ in plays.items():
        rr = rounds_by.get((g, r))
        if rr is None:
            continue
        trump = norm_suit(rr.get("trump", ""))

        for d in rows_:
            p = pidx(d["player_id"])
            if p not in PLAYERS:
                continue
            bid = num(d.get("my_bid"))
            won_so_far = num(d.get("my_tricks_won"))
            if bid is None or won_so_far is None:
                continue
            if int(won_so_far) != int(bid):
                continue

            chosen = parse_card(d.get("chosen_card"))
            if chosen is None:
                continue
            info = play_info.get((g, r, chosen))
            if info is None:
                continue
            pos = info["pos"]
            won_trick = card_won.get((g, r, chosen), False)
            pos_stats[pos][0] += 1
            if won_trick:
                pos_stats[pos][1] += 1

            if pos != 2:
                continue

            trick_cards = cards(d.get("current_trick", ""))
            if len(trick_cards) != 2:
                continue
            led_suit = suit_of(trick_cards[0])
            best_so_far = max(cstrength(c, led_suit, trump) for c in trick_cards)

            hand = cards(d.get("my_hand", ""))
            if not hand:
                continue
            in_suit = [c for c in hand if suit_of(c) == led_suit]
            legal = in_suit if in_suit else hand

            losers = [c for c in legal if cstrength(c, led_suit, trump) <= best_so_far]
            losers.sort(key=lambda c: RANK_POS[rank_of(c)])

            if not losers:
                cat = "forced_win"
            elif RANK_POS[rank_of(chosen)] == RANK_POS[rank_of(losers[0])]:
                cat = "highest_loser"
            elif chosen in losers:
                cat = "lower_loser"
            else:
                cat = "chose_winner"

            pos2_cases.append({
                "cat": cat, "chosen": chosen,
                "best": losers[0] if losers else None,
                "losers": losers, "n_losers": len(losers),
                "trick": int(float(d["trick_number"])),
                "g": g, "r": r, "p": p, "trump": trump,
            })

    total = sum(v[0] for v in pos_stats.values())
    if not total:
        print("No playing decisions found where the bot had already hit its bid.")
        return

    print("Playing decisions where the bot has already hit its bid (need = 0).")
    print()
    print("By position in trick - how often the bot accidentally wins:")
    table(["position", "decisions", "won trick", "win rate"],
          [["leads (pos 0)", pos_stats[0][0], pos_stats[0][1],
            pct(pos_stats[0][1] / pos_stats[0][0]) if pos_stats[0][0] else "n/a"],
           ["second (pos 1)", pos_stats[1][0], pos_stats[1][1],
            pct(pos_stats[1][1] / pos_stats[1][0]) if pos_stats[1][0] else "n/a"],
           ["third (pos 2)", pos_stats[2][0], pos_stats[2][1],
            pct(pos_stats[2][1] / pos_stats[2][0]) if pos_stats[2][0] else "n/a"],
           ["total", total, sum(v[1] for v in pos_stats.values()),
            pct(sum(v[1] for v in pos_stats.values()) / total)]])

    if not pos2_cases:
        print("\nNo position-2 decisions at need=0 for detailed analysis.")
        return

    cats = Counter(c["cat"] for c in pos2_cases)
    n = len(pos2_cases)
    choosable = n - cats.get("forced_win", 0)
    print()
    print("Position 2 (third to play, fully deterministic) - card choice quality:")
    table(["category", "count", "share of all", "share of choosable"],
          [["forced win (no losers available)", cats.get("forced_win", 0),
            pct(cats.get("forced_win", 0) / n), "-"],
           ["played highest loser (optimal)", cats.get("highest_loser", 0),
            pct(cats.get("highest_loser", 0) / n),
            pct(cats.get("highest_loser", 0) / choosable) if choosable else "n/a"],
           ["played a loser, but not highest", cats.get("lower_loser", 0),
            pct(cats.get("lower_loser", 0) / n),
            pct(cats.get("lower_loser", 0) / choosable) if choosable else "n/a"],
           ["played a winner when losers existed", cats.get("chose_winner", 0),
            pct(cats.get("chose_winner", 0) / n),
            pct(cats.get("chose_winner", 0) / choosable) if choosable else "n/a"]])

    by_trick = defaultdict(lambda: Counter())
    for c in pos2_cases:
        by_trick[c["trick"]][c["cat"]] += 1
    if by_trick:
        print()
        print("Position 2 at need=0, by trick number:")
        table(["trick", "total", "forced win", "highest loser", "lower loser", "chose winner"],
              [[t, sum(by_trick[t].values()), by_trick[t].get("forced_win", 0),
                by_trick[t].get("highest_loser", 0), by_trick[t].get("lower_loser", 0),
                by_trick[t].get("chose_winner", 0)] for t in sorted(by_trick)])

    multi = [c for c in pos2_cases if c["n_losers"] >= 2]
    if multi:
        multi_cats = Counter(c["cat"] for c in multi)
        nm = len(multi)
        print()
        print("Among cases with 2+ losers to choose from (n=%d):" % nm)
        table(["category", "count", "share"],
              [["played highest loser", multi_cats.get("highest_loser", 0),
                pct(multi_cats.get("highest_loser", 0) / nm)],
               ["played a lower loser", multi_cats.get("lower_loser", 0),
                pct(multi_cats.get("lower_loser", 0) / nm)]])

    suboptimal = [c for c in pos2_cases if c["cat"] in ("lower_loser", "chose_winner")]
    if suboptimal:
        print()
        print("Suboptimal cases (up to 20 shown):")
        table(["game", "round", "player", "trick", "played", "highest loser", "category", "losers available"],
              [[c["g"], c["r"], c["p"], c["trick"], c["chosen"],
                c["best"] or "-", c["cat"],
                " ".join(c["losers"])] for c in suboptimal[:20]])

    print()
    print("Reading: 'lower loser' means the bot shed a less dangerous card when a higher-ranked loser")
    print("was available. 'chose winner' means the bot took a trick it did not need. Both are places")
    print("where a simple 'play the highest loser' heuristic would do better.")

section("11. POST-BID PLAY: HIGHEST LOSER ANALYSIS", s11)

print()
print("=" * 78)
print("NOT MEASURABLE FROM THIS DATA")
print("=" * 78)
print("- Absolute playing strength. With differing configurations, section 0A compares them")
print("  against each other; that says which is better at this table, not how good either is.")
print("- The trick-outcome estimate: scored_moves.csv has no p_now / v_win / v_lose columns.")
print("- Bidding margin: only the chosen discard is logged, not the rejected candidates.")
PYCODE
}

run_report "" "" | tee "$OUT_DIR/report.txt"

echo
echo "Report written to $OUT_DIR/report.txt"
if [ -f "$OUT_DIR/groups.tsv" ]; then
  while IFS=$'\t' read -r label players; do
    [ -n "$label" ] || continue
    run_report "$players" "$label" > "$OUT_DIR/report_$label.txt"
    echo "Report for configuration $label (players $players) written to $OUT_DIR/report_$label.txt"
  done < "$OUT_DIR/groups.tsv"
fi