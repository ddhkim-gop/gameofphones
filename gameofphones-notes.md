# gameofphones — notes

## How moves and scores reach the sites

Sleeper has **no webhooks** — everything is polling.

1. `com.gameofphones.site-refresh` (launchd on the **Mac Studio**, every 10 minutes) runs
   `scripts/refresh_sites.sh`, which refreshes all four league sites in its own small copies
   under `~/Library/Application Support/fantasy-football/refresh/`.
2. In each, `scripts/refresh_push.sh` rebuilds the data on the newest `main` and pushes if
   anything changed. The push starts `deploy.yml`, which publishes the site.
3. GitHub's own timer (`auto_refresh.yml`) runs the same script as a backup for when the
   Studio is off. It is throttled hard: every few hours in practice.

A move should show within about 15 minutes. If it doesn't, on the Studio:

```bash
cat ~/Library/Logs/fantasy-football/site-refresh.status
```

```bash
tail -20 ~/Library/Logs/fantasy-football/site-refresh.log
```

The first is the last time all four sites went through; the second lists pushes and failures.
`health.py` also raises a notification when that is over two hours old.

**Pending waivers are invisible by design.** Only transactions with status `complete` or
`failed` count, so a claim doesn't appear until Sleeper processes it.

## New season

Nothing to do. Once the league is renewed on Sleeper, the refresh finds the new league, adds
it to `data/leagues.json`, and every page picks the season up from there.
