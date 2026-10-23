#!/usr/bin/env bash
#
# Boots a fixture WordPress from THIS working tree, on a port we own, and
# records the PID so teardown kills exactly the process we started.
#
# Never touches :9600. That port belongs to GCALLS-WP-LOCAL, a pre-existing
# install from another project, and three audits silently defaulted to it for
# a long time — passing against Content Studio 0.2.8 and React Shell 0.3.10
# while reporting the results as evidence for this release. Nothing here may
# read from or write to it.
#
# Usage:
#   wordpress/fixture/boot.sh [port]        # prints a JSON descriptor
#   wordpress/fixture/teardown.sh <port> [pid]   # stops the process this started
set -euo pipefail

PORT="${1:-9777}"
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
RUN_DIR="$ROOT/wordpress/fixture/.run"
mkdir -p "$RUN_DIR"

if [ "$PORT" = "9600" ]; then
  echo "refusing to bind :9600 — that install belongs to GCALLS-WP-LOCAL" >&2
  exit 2
fi

# A port someone is already listening on is not ours to take. The previous
# version of this script started a second server on top of the demo fixture
# and wrote its own PID into the demo's pidfile, after which teardown killed
# the demo. Refuse instead, and never touch the process that holds the port.
if lsof -nP -iTCP:"$PORT" -sTCP:LISTEN -t >/dev/null 2>&1; then
  echo "refusing :$PORT — already in use by pid $(lsof -nP -iTCP:"$PORT" -sTCP:LISTEN -t | head -1); not started by this call" >&2
  exit 3
fi

COMMIT="$(git -C "$ROOT" rev-parse --short HEAD)"
BRANCH="$(git -C "$ROOT" rev-parse --abbrev-ref HEAD)"
MARKER="gcfx-$(date +%s)-$RANDOM-$$"

# The marker is a constant only this boot knows. It lives in a directory of
# its OWN, mounted into this instance alone: the mu-plugins dir is shared by
# every fixture, so a marker written there was rewritten by any second boot
# (and deleted by its teardown) under the fixture already running.
MARKER_DIR="$RUN_DIR/marker-$PORT"
mkdir -p "$MARKER_DIR"
# A global, not constants: an instance booted before this layout also has the
# legacy mu/000-fixture-marker.php defining constants, and a constant cannot be
# redefined — the mounted identity must win without that file being touched.
cat > "$MARKER_DIR/marker.php" <<PHP
<?php
/* Gcalls fixture marker — generated per boot for :$PORT, never source. */
\$GLOBALS['gcalls_fixture_identity'] = array(
	'marker' => '$MARKER',
	'commit' => '$COMMIT',
	'branch' => '$BRANCH',
	'port'   => '$PORT',
);
PHP

# WordPress is pinned. "latest" moved the fixture from 7.1.1 to 7.1.3 between
# two runs of the same commit, and on 7.1.3 php-wasm's heap fails (sqlite
# close, "memory access out of bounds") after a few harness requests — the
# media matrix and composite suites died on their first cases. Production
# runs 7.1.3 on real PHP + MariaDB; this pin is about the WASM runtime, and
# it is the version every P3 gate was measured on.
# GCALLS_FIXTURE_WP=7.1.3 boots production's version for the suites that run
# on it (everything but the p2 media harness, which php-wasm cannot hold there).
WP_VERSION="${GCALLS_FIXTURE_WP:-7.1.1}"
case "$WP_VERSION" in
  7.1.1|7.1.3) ;;
  *) echo "boot.sh: GCALLS_FIXTURE_WP must be 7.1.1 or 7.1.3, got '$WP_VERSION'" >&2; exit 2 ;;
esac
LOG="$RUN_DIR/fixture-$PORT.log"
nohup node "$ROOT/node_modules/@wp-playground/cli/wp-playground.js" server \
  --php 8.3 --wp "$WP_VERSION" --port "$PORT" \
  --mount "$ROOT/wordpress/wp-content/plugins/gcalls-core:/wordpress/wp-content/plugins/gcalls-core" \
  --mount "$ROOT/wordpress/wp-content/plugins/gcalls-react-shell:/wordpress/wp-content/plugins/gcalls-react-shell" \
  --mount "$ROOT/wordpress/wp-content/plugins/gcalls-content-studio:/wordpress/wp-content/plugins/gcalls-content-studio" \
  --mount "$ROOT/wordpress/wp-content/themes/gcalls-theme:/wordpress/wp-content/themes/gcalls-theme" \
  --mount "$ROOT/wordpress/fixture/mu:/wordpress/wp-content/mu-plugins" \
  --mount "$MARKER_DIR:/wordpress/wp-content/gcalls-fixture-marker" \
  --blueprint "$ROOT/wordpress/fixture/blueprint.json" --login > "$LOG" 2>&1 &

PID=$!
echo "$PID" > "$RUN_DIR/fixture-$PORT.pid"
STARTED="$(date -u +%Y-%m-%dT%H:%M:%SZ)"

# Wait on the log, then on the identity endpoint — a listening socket is not
# the same as a booted WordPress.
for _ in $(seq 1 120); do
  grep -q "WordPress is running" "$LOG" 2>/dev/null && break
  sleep 2
done
UP=0
for _ in $(seq 1 60); do
  kill -0 "$PID" 2>/dev/null || break
  if curl -fsS "http://127.0.0.1:$PORT/?gcalls_fixture_identity=1" 2>/dev/null | grep -q "\"$MARKER\""; then UP=1; break; fi
  sleep 2
done

# A boot that never answered with ITS marker is torn down by the PID it
# started, so a failed boot cannot leave an orphan behind.
if [ "$UP" != 1 ]; then
  echo "fixture on :$PORT did not answer with marker $MARKER — stopping pid $PID" >&2
  "$ROOT/wordpress/fixture/teardown.sh" "$PORT" "$PID" >&2 || true
  exit 1
fi

# Route pages, idempotently (the Shell serves by URI but wp_head() needs a page).
curl -fsS "http://127.0.0.1:$PORT/?gcalls_fixture_routes=1" >/dev/null 2>&1 || true

printf '{"base":"http://127.0.0.1:%s","pid":%s,"startedAt":"%s","marker":"%s","commit":"%s","branch":"%s","log":"%s"}\n' \
  "$PORT" "$PID" "$STARTED" "$MARKER" "$COMMIT" "$BRANCH" "$LOG" > "$RUN_DIR/fixture-$PORT.json"
printf '{"base":"http://127.0.0.1:%s","pid":%s,"startedAt":"%s","marker":"%s","commit":"%s","branch":"%s","log":"%s"}\n' \
  "$PORT" "$PID" "$STARTED" "$MARKER" "$COMMIT" "$BRANCH" "$LOG"
