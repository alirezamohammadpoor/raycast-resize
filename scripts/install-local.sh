#!/usr/bin/env bash
# Install Chrome Viewport into Raycast so it keeps working without a dev server.
#
# `ray develop` imports the extension into Raycast and builds it to
# ~/.config/raycast/extensions/<name>. Raycast keeps the extension after the
# dev server stops, so this script runs one develop build, waits for it to
# finish, then stops the server. Re-run it after pulling changes.
#
# Usage: bun run install-local
set -euo pipefail

ROOT=$(cd "$(dirname "$0")/.." && pwd)
cd "$ROOT"

if [[ "$(uname)" != "Darwin" ]]; then
  echo "error: run this on your Mac, with Raycast open." >&2
  exit 1
fi

if ! pgrep -xq Raycast; then
  echo "Opening Raycast..."
  open -g -a Raycast
  sleep 3
fi

bun install --frozen-lockfile
bash scripts/build-helper.sh

LOG=$(mktemp)
trap 'rm -f "$LOG"' EXIT

echo "Building and importing into Raycast..."
./node_modules/.bin/ray develop --non-interactive >"$LOG" 2>&1 &
DEV_PID=$!

for _ in $(seq 1 120); do
  if grep -q "built extension successfully" "$LOG"; then
    break
  fi
  if ! kill -0 "$DEV_PID" 2>/dev/null; then
    cat "$LOG" >&2
    echo "error: ray develop exited before the build finished." >&2
    exit 1
  fi
  sleep 1
done

if ! grep -q "built extension successfully" "$LOG"; then
  kill -TERM "$DEV_PID" 2>/dev/null || true
  cat "$LOG" >&2
  echo "error: build did not finish within 2 minutes." >&2
  exit 1
fi

# Give Raycast a moment to pick up the build, then stop the dev server the
# same way Ctrl+C would (ray develop handles SIGTERM like SIGINT; a
# background job in a script ignores SIGINT).
sleep 2
kill -TERM "$DEV_PID" 2>/dev/null || true
wait "$DEV_PID" 2>/dev/null || true

echo "Installed. Search \"Chrome Viewport\" in Raycast; it stays there after this script exits."
