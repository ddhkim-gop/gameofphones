import { api, SEASONS, CURRENT } from "./dataService.js?v=202612240122";
import { renderNav } from "./components/nav.js?v=202612240122";

// Everything Sleeper knows comes from data/<season>/rules.json, which the auto-refresh
// keeps current. Only what the league agreed on by itself is written here.
export const FINANCE = [
    ["Entry Fee", "Year 1: $100 · Annually: $50"],
    ["Total Dues", "$600 / year"],
    ["Annual Payout", "$400"],
    ["Side Pot", "$200 / year"],
];
export const SIDE_POT = `Side pot is claimed when a manager wins the title <strong style="color:#fbbf24;">2× in any 3-year window</strong>. Pot then restarts at $0.`;
export const PAYOUT_NOTE = "* Seeds 5–8: winner of those games earns the higher draft pick. Consolation bracket is best-ball.";
export const PAYOUTS = [
    { bracket:"Playoff",     rank:"1st",  prize:"$250", pick:"12th" },
    { bracket:"Playoff",     rank:"2nd",  prize:"$100", pick:"11th" },
    { bracket:"Playoff",     rank:"3rd",  prize:"$50",  pick:"10th" },
    { bracket:"Playoff",     rank:"4th",  prize:"—",    pick:"9th" },
    { bracket:"Playoff",     rank:"5th–8th", prize:"—", pick:"5th–8th" },
    { bracket:"Consolation", rank:"9th",  prize:"—",    pick:"4th" },
    { bracket:"Consolation", rank:"10th", prize:"—",    pick:"3rd" },
    { bracket:"Consolation", rank:"11th", prize:"—",    pick:"2nd" },
    { bracket:"Consolation", rank:"12th", prize:"—",    pick:"1st" },
];
const HOUSE = [
    ["Money", FINANCE, SIDE_POT],
    ["Payouts and draft order", PAYOUTS.map(p => [`${p.rank} place`, `${p.prize === "—" ? "" : p.prize + " · "}${p.pick} pick`]), PAYOUT_NOTE],
];

const TYPES = { 0: "Redraft", 1: "Keeper", 2: "Dynasty" };
const CARRY = { 0: "Rosters reset each season", 1: "Everyone but keepers goes back in the draft", 2: "Rosters carry over each season" };
const count = (n, one, many = one + "s") => `${n} ${n === 1 ? one : many}`;

function playoffs(s) {
    const rounds = Math.ceil(Math.log2(s.playoff_teams));
    const extra = { 1: 1, 2: rounds }[s.playoff_round_type] || 0;   // two-week final, or two weeks a round
    const byes = 2 ** rounds - s.playoff_teams;
    return { weeks: `Weeks ${s.playoff_week_start}–${s.playoff_week_start + rounds - 1 + extra}`, byes };
}

function scoringName(rec) {
    return { 0: "Standard", 0.5: "Half-PPR", 1: "PPR" }[rec || 0] || `${rec} per catch`;
}

export function formatItems({ settings: s, scoring }) {
    return [
        ["League Type", TYPES[s.type]],
        ["Teams", String(s.num_teams)],
        ["Scoring", scoringName(scoring.rec)],
        ["Seasons", `Since ${SEASONS[0]}`],
        ["Playoffs", `${s.playoff_teams} teams · ${playoffs(s).weeks}`],
    ];
}

const SLOT = { SUPER_FLEX: "SUPERFLEX", REC_FLEX: "WR/TE", WRRB_FLEX: "RB/WR" };
export function lineup({ roster_positions: all }) {
    const starters = all.filter(p => p !== "BN");
    return { starters: starters.map(p => SLOT[p] || p), bench: all.length - starters.length };
}

// ── Scoring ───────────────────────────────────────────────────────────────────

const per = unit => v => v > 0 && v < 1 ? `1 per ${+(1 / v).toFixed(1)} ${unit}` : `${v} per ${unit.replace(/s$/, "")}`;
const SCORING = [
    ["Passing", {
        pass_yd: ["Yards", per("yards")], pass_td: ["Touchdown"], pass_2pt: ["2-point conversion"],
        pass_cmp_40p: ["Completion of 40+ yards"], pass_td_40p: ["Touchdown of 40+ yards, extra"],
        pass_int: ["Interception"], pass_int_td: ["Interception returned for a touchdown, extra"],
    }],
    ["Rushing", {
        rush_yd: ["Yards", per("yards")], rush_td: ["Touchdown"], rush_2pt: ["2-point conversion"],
        rush_40p: ["Run of 40+ yards"], rush_td_40p: ["Touchdown of 40+ yards, extra"],
    }],
    ["Receiving", {
        rec: ["Catch"], rec_yd: ["Yards", per("yards")], rec_td: ["Touchdown"], rec_2pt: ["2-point conversion"],
        rec_40p: ["Catch of 40+ yards"], rec_td_40p: ["Touchdown of 40+ yards, extra"],
    }],
    ["Fumbles and returns", {
        fum: ["Fumble"], fum_lost: ["Fumble lost"], fum_rec_td: ["Fumble recovered for a touchdown"],
        st_td: ["Special teams touchdown"], st_ff: ["Special teams forced fumble"], st_fum_rec: ["Special teams fumble recovery"],
    }],
    ["Kicking", {
        fgm_0_19: ["Field goal, 0–19 yards"], fgm_20_29: ["Field goal, 20–29 yards"], fgm_30_39: ["Field goal, 30–39 yards"],
        fgm_40_49: ["Field goal, 40–49 yards"], fgm_50p: ["Field goal, 50+ yards"], fgm_50_59: ["Field goal, 50–59 yards"],
        fgm_60p: ["Field goal, 60+ yards"], fgmiss: ["Missed field goal"], xpm: ["Extra point"], xpmiss: ["Missed extra point"],
    }, "K"],
    ["Defense", {
        sack: ["Sack"], int: ["Interception"], fum_rec: ["Fumble recovery"], ff: ["Forced fumble"], safe: ["Safety"],
        blk_kick: ["Blocked kick"], def_td: ["Touchdown"], def_st_td: ["Special teams touchdown"],
        def_st_ff: ["Special teams forced fumble"], def_st_fum_rec: ["Special teams fumble recovery"],
        def_2pt: ["2-point return"], def_4_and_stop: ["4th down stop"],
        def_kr_yd: ["Kick return yards", per("yards")], def_pr_yd: ["Punt return yards", per("yards")],
        pts_allow_0: ["Shutout"], pts_allow_1_6: ["1–6 points allowed"], pts_allow_7_13: ["7–13 points allowed"],
        pts_allow_14_20: ["14–20 points allowed"], pts_allow_21_27: ["21–27 points allowed"],
        pts_allow_28_34: ["28–34 points allowed"], pts_allow_35p: ["35+ points allowed"],
        yds_allow_0_100: ["Under 100 yards allowed"], yds_allow_100_199: ["100–199 yards allowed"],
        yds_allow_200_299: ["200–299 yards allowed"], yds_allow_300_349: ["300–349 yards allowed"],
        yds_allow_350_399: ["350–399 yards allowed"], yds_allow_400_449: ["400–449 yards allowed"],
        yds_allow_450_499: ["450–499 yards allowed"], yds_allow_500_549: ["500–549 yards allowed"],
        yds_allow_550p: ["550+ yards allowed"],
    }, "DEF"],
];

function scoringCards({ scoring, roster_positions }) {
    const left = { ...scoring };
    const cards = SCORING.map(([title, keys, slot]) => {
        const rows = [];
        for (const [k, [label, show]] of Object.entries(keys)) {
            const v = left[k];
            delete left[k];
            if (v && (!slot || roster_positions.includes(slot))) rows.push([label, show ? show(v) : (v > 0 ? "+" : "") + v]);
        }
        return card(title, rows);
    });
    // A setting this page has no words for still shows, under Sleeper's own name.
    return [...cards, card("Other", Object.entries(left).map(([k, v]) => [k.replace(/_/g, " "), v]))].join("");
}

// ── Page ──────────────────────────────────────────────────────────────────────

function card(title, rows, note = "") {
    if (!rows.length) return "";
    return `<section class="card rl-card">
        <div class="rl-h" role="heading" aria-level="2">${title}</div>
        <dl>${rows.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join("")}</dl>
        ${note ? `<p class="rl-note">${note}</p>` : ""}
    </section>`;
}

function render(rules, draftRounds) {
    const s = rules.settings, { starters, bench } = lineup(rules), { weeks, byes } = playoffs(s);
    const slots = [...new Set(starters)].map(p => [p, starters.filter(x => x === p).length]);
    const chips = [...slots.map(([p, n]) => n > 1 ? `${n}× ${p}` : p), `${bench}× bench`,
        s.reserve_slots && `${s.reserve_slots}× IR`, s.taxi_slots && `${s.taxi_slots}× taxi`].filter(Boolean);
    return `
    <style>
        #rules-container { max-width: 1100px; }
        .rl-grid { columns: 320px; column-gap: 16px; }
        .rl-card { break-inside: avoid; margin: 0 0 16px; }
        .rl-h { font-size: 12px; font-weight: 700; text-transform: uppercase; letter-spacing: .06em; color: #c9cdd4; margin: 0 0 10px; }
        .rl-card dl { margin: 0; }
        .rl-card dl > div { display: flex; justify-content: space-between; gap: 16px; padding: 7px 0; border-top: 1px solid #2d3139; font-size: 13px; }
        .rl-card dt { color: #8b9099; }
        .rl-card dd { margin: 0; font-weight: 600; color: #f0f1f3; text-align: right; }
        .rl-chips { display: flex; flex-wrap: wrap; gap: 6px; }
        .rl-chips span { background: #252830; color: #c9cdd4; border-radius: 5px; padding: 4px 9px; font-size: 12px; font-weight: 600; }
        .rl-note { font-size: 12px; color: #8b9099; line-height: 1.5; margin: 10px 0 0; }
    </style>
    <section class="card rl-card">
        <div class="rl-h" role="heading" aria-level="2">Lineup</div>
        <div class="rl-chips">${chips.map(c => `<span>${c}</span>`).join("")}</div>
    </section>
    <div class="rl-grid">
        ${card("League", [
            ["Type", TYPES[s.type]],
            ["Teams", s.divisions ? `${s.num_teams} in ${s.divisions} divisions` : s.num_teams],
            ["Between seasons", CARRY[s.type]],
            ["Started", SEASONS[0]],
        ])}
        ${card("Playoffs", [
            ["Teams", s.playoff_teams],
            ["When", weeks],
            ["First-round byes", byes ? `Top ${byes} seeds` : "None"],
        ])}
        ${card("Moves and trades", [
            ["Waivers", s.waiver_type === 2 ? `Bidding, $${s.waiver_budget} a season` : "Waiver order"],
            ["Trade deadline", s.trade_deadline > 18 ? "None" : `Week ${s.trade_deadline}`],
            ["Trade review", s.trade_review_days ? count(s.trade_review_days, "day") : "None, trades go through once accepted"],
            ["Trading draft picks", s.pick_trading ? "Allowed" : "Not allowed"],
        ])}
        ${card("Draft", [
            ["Rounds", draftRounds],
            s.type === 1 && ["Keepers", `Up to ${s.max_keepers} a team`],
        ].filter(r => r && r[1]))}
        ${HOUSE.map(h => card(...h)).join("")}
        ${scoringCards(rules)}
    </div>
    <p class="rl-note">League settings and scoring come straight from Sleeper for the ${CURRENT} season.</p>`;
}

async function init(container) {
    renderNav();
    try {
        const rules = await api.getRules(CURRENT);
        // Newest season that has drafted; next season's draft may still be ahead.
        const drafts = await Promise.all(SEASONS.map(y => api.getDraft(y)));
        const last = drafts.filter(d => d.length).pop() || [];
        container.innerHTML = render(rules, Math.max(0, ...last.map(p => p.round)));
    } catch (err) {
        console.error(err);
        container.innerHTML = `<div style="color:#f87171;padding:20px 0;">Couldn't load the rules. Try reloading the page.</div>`;
    }
}

const container = document.getElementById("rules-container");
if (container) init(container);   // the home page borrows this file's facts without the page
