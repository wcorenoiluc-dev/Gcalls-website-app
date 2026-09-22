#!/usr/bin/env bash
# Stops exactly the fixture a boot on <port> started, by recorded PID.
#
#   wordpress/fixture/teardown.sh <port> [expected-pid]
#
# The port is REQUIRED. It used to default to 9777, so a suite that booted on
# :9778 and tore down without naming the port killed the demo fixture on :9777
# and left its own server running as an orphan.
#
# Passing the PID the caller booted makes the ownership check exact: if the
# pidfile names someone else, nothing is killed.
#
# Never pattern-matches processes: a pgrep waiter matches itself, and a broad
# pattern could hit the GCALLS-WP-LOCAL install on :9600 that we do not own.
set -euo pipefail
if [ $# -lt 1 ] || [ -z "${1:-}" ]; then
  echo "usage: teardown.sh <port> [expected-pid] — the port is required" >&2
  exit 2
fi
PORT="$1"
EXPECTED="${2:-}"
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
RUN_DIR="$ROOT/wordpress/fixture/.run"
PIDFILE="$RUN_DIR/fixture-$PORT.pid"
if [ "$PORT" = "9600" ]; then echo "refusing :9600 — not ours" >&2; exit 2; fi
if [ ! -f "$PIDFILE" ]; then echo "no pidfile for :$PORT — nothing this session owns"; exit 0; fi
PID="$(cat "$PIDFILE")"

if [ -n "$EXPECTED" ] && [ "$PID" != "$EXPECTED" ]; then
  echo "refusing: pidfile for :$PORT names pid $PID, caller owns $EXPECTED — killing nothing" >&2
  exit 4
fi

cleanup_files() { rm -f "$PIDFILE" "$RUN_DIR/fixture-$PORT.json"; rm -rf "$RUN_DIR/marker-$PORT"; }

if ! kill -0 "$PID" 2>/dev/null; then
  echo "pid $PID for :$PORT is not running — removing its stale records"
  cleanup_files
  exit 0
fi

# The PID must still be the fixture server this script's boot started, on
# THIS port. A recycled PID or a hand-edited pidfile names someone else.
CMD="$(ps -p "$PID" -o command= 2>/dev/null || true)"
case "$CMD" in
  *wp-playground.js\ server*--port\ "$PORT"\ *) ;;
  *)
    echo "refusing: pid $PID is not the fixture server for :$PORT ($(printf '%s' "$CMD" | cut -c1-80)) — killing nothing" >&2
    exit 5 ;;
esac

kill "$PID" 2>/dev/null || true
for _ in $(seq 1 20); do kill -0 "$PID" 2>/dev/null || break; sleep 0.5; done
if kill -0 "$PID" 2>/dev/null; then kill -9 "$PID" 2>/dev/null || true; sleep 1; fi
if kill -0 "$PID" 2>/dev/null; then echo "pid $PID still alive" >&2; exit 1; fi
cleanup_files
echo "stopped fixture pid $PID on :$PORT"
