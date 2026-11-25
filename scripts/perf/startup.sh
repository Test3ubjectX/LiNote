#!/usr/bin/env bash
# Measures LiNote cold start on the real desktop binary.
#
#   scripts/perf/startup.sh [path-to-linote] [data-dir]
#
# Prints the two internal marks (backend ready, first workspace load served) and
# the wall-clock time from process spawn to the workspace being ready. The data
# directory defaults to a fresh temporary one; pass an existing one (or run twice)
# to measure restoration of a populated workspace.
set -euo pipefail

BIN="${1:-target/release/linote}"
DATA_DIR="${2:-$(mktemp -d)}"
LOG="$(mktemp)"

mkdir -p "$DATA_DIR"
if [ ! -x "$BIN" ]; then
  echo "error: $BIN is not executable; build it with: npm run tauri:build -- --no-bundle" >&2
  exit 1
fi

before=$(date +%s%3N)
XDG_DATA_HOME="$DATA_DIR" LINOTE_STARTUP_TRACE=1 "$BIN" >"$LOG" 2>&1 &
pid=$!

for _ in $(seq 1 600); do
  if grep -q 'workspace_ready_ms' "$LOG" 2>/dev/null; then
    break
  fi
  if ! kill -0 "$pid" 2>/dev/null; then
    echo "error: LiNote exited before serving the workspace" >&2
    cat "$LOG" >&2
    exit 1
  fi
  sleep 0.02
done
after=$(date +%s%3N)

kill "$pid" 2>/dev/null || true
wait "$pid" 2>/dev/null || true

grep '^linote-startup' "$LOG" || true
echo "wall_to_workspace_ms=$((after - before))"
rm -f "$LOG"
