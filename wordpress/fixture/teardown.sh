#!/usr/bin/env bash
# Stops exactly the fixture this session started, by recorded PID.
# Never pattern-matches processes: a pgrep waiter matches itself, and a broad
# pattern could hit the GCALLS-WP-LOCAL install on :9600 that we do not own.
set -euo pipefail
PORT="${1:-9777}"
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
PIDFILE="$ROOT/wordpress/fixture/.run/fixture-$PORT.pid"
if [ ! -f "$PIDFILE" ]; then echo "no pidfile for :$PORT — nothing this session owns"; exit 0; fi
PID="$(cat "$PIDFILE")"
if kill -0 "$PID" 2>/dev/null; then kill "$PID" 2>/dev/null || true; sleep 2; fi
kill -0 "$PID" 2>/dev/null && { echo "pid $PID still alive"; exit 1; }
rm -f "$PIDFILE" "$ROOT/wordpress/fixture/mu/000-fixture-marker.php"
echo "stopped fixture pid $PID on :$PORT"
