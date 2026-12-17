#!/bin/sh
# Swaps /Applications/HQ.app for the staged build (npm run dist:stage) once HQ has quit, then reopens HQ.
#   scripts/install-staged.sh          HQ must already be closed (Cmd+Q)
#   scripts/install-staged.sh --wait   waits until you quit HQ, then installs and reopens it
# The previous app is kept at staged/HQ-previous.app: to go back, quit HQ and run this with --previous.
set -eu
cd "$(dirname "$0")/.."
APP=/Applications/HQ.app
STAGED="$PWD/staged/HQ.app"
PREVIOUS="$PWD/staged/HQ-previous.app"

# -a: BSD pgrep leaves out its own ancestors, and a shell inside HQ (its terminal tabs, its Claude) has HQ as one.
running() { pgrep -a -x HQ >/dev/null 2>&1; }

if [ "${1:-}" = "--previous" ]; then
  [ -d "$PREVIOUS" ] || { echo "No previous build at $PREVIOUS."; exit 1; }
  STAGED="$PREVIOUS"
fi
[ -d "$STAGED" ] || { echo "No staged build at $STAGED: run npm run dist:stage first."; exit 1; }
codesign --verify --deep "$STAGED"

if running; then
  if [ "${1:-}" != "--wait" ]; then
    echo "HQ is still running. Quit it (Cmd+Q), then run this again, or run it with --wait and then quit HQ."
    exit 2
  fi
  echo "Waiting for HQ to quit (Cmd+Q in HQ)..."
  while running; do sleep 2; done
  sleep 1
fi

if [ "$STAGED" != "$PREVIOUS" ] && [ -d "$APP" ]; then
  rm -rf "$PREVIOUS"
  ditto "$APP" "$PREVIOUS"
fi
rm -rf "$APP"
ditto "$STAGED" "$APP"
codesign --verify --deep "$APP"
open "$APP"
echo "HQ is installed from $STAGED and reopened. The previous build: $PREVIOUS"
