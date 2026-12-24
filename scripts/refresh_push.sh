#!/bin/bash
# Refresh the site's data from Sleeper and push it if anything changed.
#
# Run ONLY in a disposable checkout: it throws away whatever is in the tree and
# starts from the newest main each time. Two callers, same steps:
#   - refresh_sites.sh on the Mac Studio, every 10 minutes (gameofphones/scripts)
#   - .github/workflows/auto_refresh.yml, the backup when the Studio is off
# Exits 0 whether or not there was anything to push; anything else is a failure.
set -uo pipefail
cd "$(dirname "$0")/.." || exit 1
[ -n "${GITHUB_ACTIONS:-}" ] || [ -f .git/disposable ] || { echo "not a disposable checkout: $PWD"; exit 1; }

export GIT_AUTHOR_NAME="site-refresh" GIT_AUTHOR_EMAIL="site-refresh@users.noreply.github.com"
export GIT_COMMITTER_NAME="$GIT_AUTHOR_NAME" GIT_COMMITTER_EMAIL="$GIT_AUTHOR_EMAIL"
changed() { echo "changed=$1" >> "${GITHUB_OUTPUT:-/dev/null}"; }
tip() { git fetch --quiet --no-tags --depth 1 origin refs/heads/main && git rev-parse FETCH_HEAD; }

base=$(tip) || exit 1
for attempt in 1 2 3; do
  # Regenerate on the current tip instead of replaying files produced from an
  # out-of-date copy of main.
  git reset --quiet --hard "$base" || exit 1
  status=0
  python3 scripts/refresh_transactions.py || status=$?
  case "$status" in
    0) ;;
    3) changed false; exit 0 ;;
    *) exit "$status" ;;
  esac

  # Play timings for the highlights: a big download that updates overnight.
  if [ -z "$(find .git/playtimes-done -mmin -360 2>/dev/null)" ]; then
    python3 scripts/gen_playtimes.py && touch .git/playtimes-done || echo "play timings not refreshed"
  fi

  git add -u && git add data || exit 1
  if git diff --cached --quiet; then changed false; exit 0; fi
  git commit --quiet -m "Auto-refresh: update league data" || exit 1
  if git push --quiet origin HEAD:refs/heads/main; then
    echo "pushed $(git rev-parse --short HEAD)"
    changed true
    exit 0
  fi

  next=$(tip) || exit 1
  if [ "$next" = "$base" ]; then echo "push failed, and not because main moved"; exit 1; fi
  base=$next
  echo "main moved during the refresh (attempt $attempt of 3)"
done
echo "main kept moving during all three attempts"
exit 1
