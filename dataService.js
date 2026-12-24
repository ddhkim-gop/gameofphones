const D = window.__STATIC_DATA__;
// Seasons come from data.js, so a new one needs no code change.
export const SEASONS      = ((D && D.years) || []).slice().sort();
export const SEASONS_DESC = SEASONS.slice().reverse();
export const COMPLETED    = ((D && D.completed_years) || []).slice().sort();   // a champion has been crowned
export const CURRENT      = SEASONS_DESC[0];
export const FUTURE       = [1, 2, 3].map(n => String(+CURRENT + n));          // drafts still to come
export const yearOptions  = (years = SEASONS_DESC) => years.map(y => `<option value="${y}">${y}</option>`).join("");

export const isLive       = (year, week) => year === CURRENT && +week > ((D && D.finished_week) || 0);

// Newest season with games in it: before kickoff that is still last season.
export async function latestPlayed(withLive = false) {
    for (const y of SEASONS_DESC) {
        if (Object.keys(await api.getMatchups(y, withLive).catch(() => ({}))).length) return y;
    }
    return CURRENT;
}
export const newestFirst = (a, b) => b - a;

const _cache = {};
async function fetchJSON(url) {
    if (_cache[url]) return _cache[url];
    const r = await fetch(url);
    const j = await r.json();
    _cache[url] = j;
    return j;
}
export const api = {
    async getDraft(year)       { return D.draft[year] || []; },
    async getRosters(year)     { return D.rosters || []; },
    async getUsers(year)       { return D.users || []; },
    async getLeagueUsers()     { return D.league_users || []; },
    async getTransactions()    { return D.transactions || []; },
    async getStandings()       { return D.standings || []; },
    async getHeadToHead()      { return D.head_to_head || []; },
    async getPlayerStats(year) { return fetchJSON(`data/${year}/player_season_stats.json`); },
    // Finished weeks only, unless the caller can show a week still being played.
    // Sleeper lumps every team without a game (bye, eliminated) under matchup_id null; those aren't matchups.
    async getMatchups(year, withLive = false) {
        const weeks = await fetchJSON(`data/${year}/matchups.json`);
        return Object.fromEntries(Object.entries(weeks || {})
            .filter(([w]) => withLive || !isLive(year, w))
            .map(([w, games]) => [w, (games || []).filter(m => m.matchup_id != null)])
            .filter(([, games]) => games.length));
    },
    async getRules(year)       { return fetchJSON(`data/${year}/rules.json`); },
    async getSeasonHistory()   { return D.season_history || {}; },
    async getTradedPicks()     { return D.traded_picks || []; },
    async getDivisions()       { return D.divisions || {}; },
    async getPlayerNameMap()   { return D.player_name_map || {}; },
    async getPlayerValues()    { return D.player_values || {}; },
};
