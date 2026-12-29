#!/bin/bash
# Nightly 11pm job. Two parts:
#   1) daily_scan.py  - injury/gap/compilation detection (0 tokens, no push)
#   2) espn_fetch.py  - pull that week's real NFL highlight clips from ESPN's
#      free public feed, seed the caches, rebuild feeds, and push.
#
# ESPN is the automatable clip source: no key, no paywall, ~0 model tokens
# (headline = attribution). It runs from THIS Mac on purpose - ESPN's CDN answers
# a residential IP but 202-challenges datacenter IPs, so this must not move to a
# GitHub Actions runner.
set -uo pipefail          # not -e: a failed fetch/push must not kill the run
export PATH="/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin"
# git push over SSH from launchd (no ssh-agent): passphrase-free key.
export GIT_SSH_COMMAND="ssh -o BatchMode=yes -o IdentitiesOnly=yes -i ${HOME}/.ssh/id_ed25519"
REPO="$(cd "$(dirname "$0")/.." && pwd)"
# Log lives outside the repo: ~/Desktop is TCC-protected and launchd can only
# open a StandardOutPath it created itself (see run_poller.sh).
LOG="$HOME/Library/Logs/fantasy-football/daily-scan.log"
mkdir -p "$(dirname "$LOG")"
cd "$REPO" || exit 1

# A pull --rebase that dies midway (files changed underneath it, or the run was
# killed) leaves a detached HEAD, and the check below then blocked every run -
# all four leagues, 2026-10-08..10-26. Undo it first: --abort puts main and the
# autostash back. Only rebases idle over an hour, so a hand-run one is left alone.
for d in .git/rebase-merge .git/rebase-apply; do
  if [ -d "$d" ] && [ $(( $(date +%s) - $(stat -f %m "$d") )) -gt 3600 ]; then
    echo "  heal: aborting a rebase stuck since $(stat -f %Sm "$d")" >> "$LOG"
    git rebase --abort >> "$LOG" 2>&1
  fi
done
# A stale rebase left this repo on a detached HEAD from 2026-09-21 to 09-27:
# every nightly commit landed on no branch and none was pushed. Refuse instead.
if ! git symbolic-ref -q HEAD >/dev/null; then
  echo "  ABORT: detached HEAD, not on a branch" >> "$LOG"; exit 1
fi

# One run at a time across all four leagues and the game-day refresher
# (gameday.py holds the lock itself and sets FF_LOCK_HELD for its runners).
LOCK="$HOME/Library/Caches/fantasy-football/run.lock"
if [ -z "${FF_LOCK_HELD:-}" ]; then
  mkdir -p "$(dirname "$LOCK")"
  waited=0
  until mkdir "$LOCK" 2>/dev/null; do
    age=$(( $(date +%s) - $(stat -f %m "$LOCK" 2>/dev/null || date +%s) ))
    [ "$age" -gt 7200 ] && { rmdir "$LOCK" 2>/dev/null; continue; }   # crashed holder
    sleep 30; waited=$((waited + 30))
    [ "$waited" -ge 3600 ] && { echo "  ABORT: lock held for an hour" >> "$LOG"; exit 1; }
  done
  trap 'rmdir "$LOCK" 2>/dev/null' EXIT
fi
# After the lock: health.py reads from the last header, so a run still waiting
# for its turn must not look like one that did nothing.
echo "--- $(date '+%Y-%m-%d %H:%M:%S') daily scan ---" >> "$LOG"

# 1) detection (existing behaviour)
python3 scripts/daily_scan.py >> "$LOG" 2>&1

# 2) ESPN highlight seed. Sleeper can flip the week before that week's games are
# played, so seed the current week AND the prior one to catch the slate that just
# finished. Seed both without building, then build once.
WEEK=$(curl -s --max-time 15 https://api.sleeper.app/v1/state/nfl \
       | python3 -c 'import sys,json;print(json.load(sys.stdin).get("week") or 1)' 2>/dev/null)
WEEK=${WEEK:-1}
for w in "$WEEK" "$((WEEK-1))"; do
  [ "$w" -ge 1 ] || continue
  echo "  espn_fetch --week $w" >> "$LOG"
  python3 scripts/espn_fetch.py --week "$w" --no-build >> "$LOG" 2>&1 || true
done
# X posts collected during games by the shared poller (gameofphones/scripts/
# x_poll.py): tie each to its play and file it for this league.
# Team YouTube Shorts (shared store; this 23:00 run goes first, the other
# leagues read it): fills what the live X poller missed.
python3 scripts/yt_fetch.py >> "$LOG" 2>&1 || true
python3 scripts/x_ingest.py >> "$LOG" 2>&1 || true
python3 scripts/build_highlights.py scripts/highlights_pool.txt >> "$LOG" 2>&1 || true

# 3) publish if anything changed
if ! git diff --quiet scripts/highlights_reviewed.json assets/highlights 2>/dev/null; then
  git add assets/highlights \
          scripts/highlights_reviewed.json scripts/highlights_pool.txt \
          scripts/.highlights_media_cache.json scripts/.highlights_oembed_cache.json \
          scripts/.playtimes.json \
          scripts/highlights_authors.json scripts/.highlights_video_cache.json >> "$LOG" 2>&1
  # --autostash: daily_scan.py mutates its own state files (.daily_seen.json,
  # highlights_events.jsonl) every run, leaving unstaged changes that would
  # otherwise abort the rebase.
  if git commit -q -m "Highlights: nightly ESPN auto-seed (week $WEEK)" >> "$LOG" 2>&1; then
    if git pull --rebase --autostash -q >> "$LOG" 2>&1; then
      git push -q >> "$LOG" 2>&1 && echo "  pushed" >> "$LOG" 2>&1
    else
      # Never leave the repo mid-rebase: the commit stays on main for the next run.
      { [ -d .git/rebase-merge ] || [ -d .git/rebase-apply ]; } && git rebase --abort >> "$LOG" 2>&1
      echo "  PUSH SKIPPED: pull --rebase failed; rebase undone, next run retries" >> "$LOG"
    fi
  fi
else
  echo "  no highlight changes; nothing pushed" >> "$LOG"
fi
