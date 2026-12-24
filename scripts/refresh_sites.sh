#!/bin/bash
# Keep all four league sites current from the Mac Studio, every 10 minutes
# (com.gameofphones.site-refresh.plist). Sleeper has no way to tell us something
# happened, and GitHub's own timer runs hours late, so the Studio does the asking.
#
# Works in its own small copies under Application Support, never in the checkouts
# the highlight jobs use. A copy is made again by itself if it is missing.
set -uo pipefail
export PATH="/usr/bin:/bin:/usr/sbin:/sbin"
# Sign in to GitHub the way this checkout does, never stop to ask, give up on a stalled connection.
login=$(git -C "$(dirname "$0")" config --get-all credential.https://github.com.helper | tail -1)
export GIT_TERMINAL_PROMPT=0 GIT_CONFIG_COUNT=4
export GIT_CONFIG_KEY_0=credential.https://github.com.helper GIT_CONFIG_VALUE_0=
export GIT_CONFIG_KEY_1=credential.https://github.com.helper GIT_CONFIG_VALUE_1="$login"
export GIT_CONFIG_KEY_2=http.lowSpeedLimit GIT_CONFIG_VALUE_2=1000
export GIT_CONFIG_KEY_3=http.lowSpeedTime GIT_CONFIG_VALUE_3=60
HOME_DIR="$HOME/Library/Application Support/fantasy-football/refresh"
STATUS="$HOME/Library/Logs/fantasy-football/site-refresh.status"   # read by health.py
mkdir -p "$HOME_DIR"

failed=""
for repo in gameofphones indigo st darwinism; do
  dir="$HOME_DIR/$repo"
  if [ ! -f "$dir/.git/disposable" ]; then
    git clone --quiet --depth 1 "https://github.com/ddhkim-gop/$repo.git" "$dir" && touch "$dir/.git/disposable" \
      || { echo "$(date '+%F %T') $repo: clone failed"; failed="$failed $repo"; continue; }
  fi
  # One copy of Sleeper's 16 MB player list for all four.
  ln -sf "$HOME_DIR/players_cache.json" "$dir/scripts/players_cache.json"
  out=$(bash "$dir/scripts/refresh_push.sh" 2>&1); code=$?
  if [ "$code" -ne 0 ]; then
    failed="$failed $repo"
    echo "$(date '+%F %T') $repo: FAILED ($code)"; echo "$out" | tail -15
  elif pushed=$(echo "$out" | grep '^pushed '); then
    echo "$(date '+%F %T') $repo: $pushed"
  fi
done
[ -z "$failed" ] && date '+%F %T' > "$STATUS"
exit 0
