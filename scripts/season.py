#!/usr/bin/env python3
"""Season bookkeeping: which Sleeper league is which year, moving to next year's
league by itself, and the current season's sections that only change as it is
played (head-to-head, player stats, draft, champion, rules).

data/leagues.json maps season -> Sleeper league id; the newest one is current.
Same file in all four league repos.   Self-check: python3 scripts/season.py
"""
import json
import os
from datetime import date

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
API = "https://api.sleeper.app/v1"


def path(*parts):
    return os.path.join(ROOT, "data", *parts)


def leagues():
    with open(path("leagues.json")) as f:
        return json.load(f)


def nfl_season(today=None):
    """The NFL season being played or last played; it turns over on July 1."""
    today = today or date.today()
    return today.year - (today.month < 7)


def read_json(year, name, default):
    try:
        with open(path(year, name)) as f:
            return json.load(f)
    except FileNotFoundError:
        return default


def write_json(year, name, value):
    """Write data/<year>/<name>; True if that changed it."""
    new = json.dumps(value)
    p = path(year, name)
    if os.path.exists(p):
        with open(p) as f:
            if f.read() == new:
                return False
    os.makedirs(os.path.dirname(p), exist_ok=True)
    with open(p, "w") as f:
        f.write(new)
    return True


def roll(fetch):
    """Once this season is over and the league has been renewed on Sleeper, record
    next season's league. Returns the new year, or None."""
    ids = leagues()
    year = max(ids)
    nxt = str(int(year) + 1)
    if (fetch(f"{API}/league/{ids[year]}") or {}).get("status") != "complete":
        return None
    for r in fetch(f"{API}/league/{ids[year]}/rosters") or []:
        if not r.get("owner_id"):
            continue
        for lg in fetch(f"{API}/user/{r['owner_id']}/leagues/nfl/{nxt}") or []:
            if lg.get("previous_league_id") == ids[year]:
                ids[nxt] = lg["league_id"]
                with open(path("leagues.json"), "w") as f:
                    json.dump(ids, f, indent=2)
                    f.write("\n")
                return nxt
    return None


def head_to_head(matchups, last_week):
    """name -> {opponent: record} over the finished weeks up to last_week."""
    out = {}
    for wk, games in matchups.items():
        if int(wk) > last_week:
            continue
        for g in games:
            if g["matchup_id"] is None or len(g["teams"]) != 2:
                continue
            a, b = g["teams"]
            for me, opp in ((a, b), (b, a)):
                r = out.setdefault(me["owner"], {}).setdefault(
                    opp["owner"], {"wins": 0, "losses": 0, "ties": 0, "pf": 0.0, "pa": 0.0})
                pf, pa = me["points"] or 0, opp["points"] or 0
                r["wins" if pf > pa else "losses" if pf < pa else "ties"] += 1
                r["pf"] = round(r["pf"] + pf, 2)
                r["pa"] = round(r["pa"] + pa, 2)
    return out


def all_time(seasons):
    out = {}
    for season in seasons.values():
        for a, opps in season.items():
            for b, d in opps.items():
                t = out.setdefault(a, {}).setdefault(b, dict.fromkeys(d, 0))
                for k, v in d.items():
                    t[k] = round(t[k] + v, 2)
    return out


def player_stats(raw, players):
    """player id -> {position, pts_half_ppr, rank within position}."""
    rows, by_pos = {}, {}
    for pid, st in raw.items():
        if st.get("pts_half_ppr") is None:
            continue
        pos = players.get(str(pid), {}).get("position")
        rows[str(pid)] = {"position": pos, "pts_half_ppr": st["pts_half_ppr"]}
        by_pos.setdefault(pos, []).append(str(pid))
    for pids in by_pos.values():
        pids.sort(key=lambda p: (-rows[p]["pts_half_ppr"], p))
        for i, p in enumerate(pids):
            rows[p]["rank"] = i + 1
    return rows


def draft_picks(draft, picks, rid_to_name, uid_to_name, players):
    slot_rid = {int(k): v for k, v in (draft.get("slot_to_roster_id") or {}).items() if k.isdigit()}
    slot_uid = {slot: uid for uid, slot in (draft.get("draft_order") or {}).items()}
    out = []
    for pk in picks:
        meta, p = pk.get("metadata") or {}, players.get(str(pk.get("player_id")), {})
        slot = pk.get("draft_slot")
        # The slot says whose pick it was; the pick's own roster says who used it.
        owner = rid_to_name.get(slot_rid.get(slot)) or uid_to_name.get(slot_uid.get(slot)) or "Unknown"
        by = rid_to_name.get(pk.get("roster_id")) or owner
        out.append({
            "pick_no": pk.get("pick_no"), "round": pk.get("round"),
            "player": f"{meta.get('first_name', '')} {meta.get('last_name', '')}".strip()
                      or p.get("full_name") or str(pk.get("player_id")),
            "position": meta.get("position") or p.get("position"),
            "team": meta.get("team") or p.get("team"),
            "picked_by": by, "original_owner": owner, "traded": by != owner,
            "is_keeper": bool(pk.get("is_keeper")), "birth_date": p.get("birth_date"),
        })
    return sorted(out, key=lambda x: x["pick_no"] or 0)


def bracket(raw, first_week, matchups, rid_to_name):
    out = []
    for m in raw:
        pts = {t["roster_id"]: t["points"]
               for g in matchups.get(str(first_week + m["r"] - 1), []) for t in g["teams"]}
        row = {"match": m["m"], "round": m["r"],
               "team1": rid_to_name.get(m.get("t1")), "team2": rid_to_name.get(m.get("t2")),
               "winner": rid_to_name.get(m.get("w")), "loser": rid_to_name.get(m.get("l")),
               "team1_pts": pts.get(m.get("t1")), "team2_pts": pts.get(m.get("t2"))}
        if m.get("p") is not None:
            row["place"] = m["p"]
        out.append(row)
    return sorted(out, key=lambda x: (x["round"], x["match"]))


RULES = ("type", "num_teams", "playoff_teams", "playoff_week_start", "playoff_round_type",
         "trade_deadline", "waiver_type", "waiver_budget", "pick_trading", "draft_rounds",
         "max_keepers", "taxi_slots", "taxi_years", "reserve_slots", "trade_review_days",
         "veto_votes_needed", "divisions")


def renamed(value, names):
    """value with every string (or key) that is an old manager name made the new one."""
    if isinstance(value, dict):
        return {names.get(k, k): renamed(v, names) for k, v in value.items()}
    if isinstance(value, list):
        return [renamed(v, names) for v in value]
    return names.get(value, value) if isinstance(value, str) else value


def apply_renames(data, users):
    """A manager who changes their Sleeper name keeps their history: carry the new
    name through every earlier season, or the site counts them as two people."""
    now = {u["user_id"]: u.get("display_name") for u in users}
    names = {u["username"]: now[u["user_id"]] for u in data["league_users"]
             if now.get(u["user_id"]) and now[u["user_id"]] != u["username"]}
    if not names:
        return False
    print("  renamed:", names)
    for key in ("league_users", "draft", "transactions", "standings", "head_to_head",
                "season_history", "divisions", "keepers"):
        if key in data:
            data[key] = renamed(data[key], names)
    for year in leagues():
        for f in ("matchups.json", "rosters.json"):
            old = read_json(year, f, None)
            if old is not None:
                write_json(year, f, renamed(old, names))
    return True


def update(data, fetch, league_id, year, rosters_raw, rid_to_name, players):
    """Bring the current season's sections of data.js and data/<year>/ up to date.
    Each part is skipped, not blanked, if Sleeper doesn't answer. True if a file
    under data/ changed (the caller compares data.js itself)."""
    changed = False
    league = fetch(f"{API}/league/{league_id}")
    if not league:
        return False
    settings = league.get("settings") or {}
    first_playoff = settings.get("playoff_week_start") or 15
    users = fetch(f"{API}/league/{league_id}/users") or []
    changed |= apply_renames(data, users)
    matchups = read_json(year, "matchups.json", {})

    finished = settings.get("last_scored_leg") or 0
    data["finished_week"] = finished
    h2h = data["head_to_head"]
    h2h["seasons"][year] = head_to_head(matchups, min(finished, first_playoff - 1))
    h2h["all_time"] = all_time(h2h["seasons"])

    # The league's name is left out on purpose: the site has its own.
    changed |= write_json(year, "rules.json", {
        "settings": {k: settings[k] for k in RULES if k in settings},
        "roster_positions": league.get("roster_positions") or [],
        "scoring": {k: v for k, v in sorted((league.get("scoring_settings") or {}).items()) if v},
    })

    raw = fetch(f"{API}/stats/nfl/regular/{year}")
    if raw or not os.path.exists(path(year, "player_season_stats.json")):
        changed |= write_json(year, "player_season_stats.json", player_stats(raw or {}, players))

    if users:
        known = {u["user_id"]: u for u in data["league_users"]}
        now = {u["user_id"] for u in users}
        for u in users:
            row = known.get(u["user_id"])
            if row is None:
                row = known[u["user_id"]] = {"user_id": u["user_id"], "avatar_url": None}
                data["league_users"].append(row)
            row["username"] = u.get("display_name", "Unknown")
            if u.get("avatar"):
                row["avatar_url"] = f"https://sleepercdn.com/avatars/thumbs/{u['avatar']}"
        for u in data["league_users"]:
            u["is_active"] = u["user_id"] in now

    if year not in data["draft"]:
        done = [d for d in fetch(f"{API}/league/{league_id}/drafts") or [] if d.get("status") == "complete"]
        # Only the draft's own page says whose slot was whose; the list leaves it out.
        draft = fetch(f"{API}/draft/{done[0]['draft_id']}") if done else None
        picks = fetch(f"{API}/draft/{done[0]['draft_id']}/picks") if draft else None
        if picks:
            data["draft"][year] = draft_picks(draft, picks, rid_to_name,
                                              {u["user_id"]: u.get("display_name") for u in users}, players)

    names = data["player_name_map"]
    for r in rosters_raw:
        for pid in r.get("players") or []:
            if players.get(str(pid), {}).get("full_name"):
                names[players[str(pid)]["full_name"]] = str(pid)

    data["divisions"][year] = {
        rid_to_name[r["roster_id"]]: r["settings"]["division"]
        for r in rosters_raw if (r.get("settings") or {}).get("division")}

    # The season is over once the title game has a winner.
    if not (data["season_history"].get(year) or {}).get("champion"):
        wb = fetch(f"{API}/league/{league_id}/winners_bracket") or []
        final = next((m for m in wb if m.get("p") == 1 and m.get("w")), None)
        if final:
            lb = fetch(f"{API}/league/{league_id}/losers_bracket") or []
            data["season_history"][year] = {
                "champion": rid_to_name.get(final["w"]),
                "standings": [dict(row, rank=i + 1) for i, row in enumerate(data["standings"][year])],
                "winners_bracket": bracket(wb, first_playoff, matchups, rid_to_name),
                "losers_bracket": bracket(lb, first_playoff, matchups, rid_to_name),
            }

    data["years"] = sorted(leagues())
    data["completed_years"] = sorted(y for y, h in data["season_history"].items() if h.get("champion"))
    return changed


if __name__ == "__main__":
    assert nfl_season(date(2027, 1, 10)) == 2026 and nfl_season(date(2027, 9, 10)) == 2027
    side = lambda o, p: {"owner": o, "roster_id": 1, "points": p}
    games = {"1": [{"matchup_id": 1, "teams": [side("a", 9), side("b", 5)]}],
             "2": [{"matchup_id": None, "teams": [side("a", 9), side("b", 5)]}],   # byes
             "3": [{"matchup_id": 1, "teams": [side("a", 1), side("b", 0)]}]}      # still being played
    h = head_to_head(games, 2)
    assert h["a"]["b"] == {"wins": 1, "losses": 0, "ties": 0, "pf": 9.0, "pa": 5.0}
    assert all_time({"x": h, "y": h})["b"]["a"]["losses"] == 2
    assert renamed({"a": ["b", {"a": 1}]}, {"a": "z"}) == {"z": ["b", {"z": 1}]}
    print("season.py: ok")
