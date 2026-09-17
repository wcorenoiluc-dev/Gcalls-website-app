#!/bin/bash
# Run a long job in the background and wait for THAT job — by PID, not by name.
#
# WHY THIS EXISTS
# ---------------
# On 2026-09-17 three shells waited like this and never exited:
#
#     until ! pgrep -f "route-sweep|race-probe" > /dev/null; do sleep 10; done
#
# The audits had finished minutes earlier. The waiters hung because each
# waiter's OWN command line contains the text `route-sweep|race-probe`, so
# `pgrep -f` matched the waiters themselves — all three of them, forever.
#
# The usual folklore fix does NOT work here. `[r]oute-sweep` only stops a
# pattern from matching the grep process that carries it; it does nothing about
# a waiter whose script text contains the plain word. Measured on the day:
#
#     pgrep -f "route-sweep|race-probe"      -> 40680 41934 42431
#     pgrep -f "[r]oute-sweep|[r]ace-probe"  -> 40680 41934 42431   (identical)
#
# The only correct answer is to stop matching on names at all. A process you
# started has a PID; `wait` on that PID is exact, cannot match a bystander, and
# cannot match itself. It also returns the job's real exit status, which a
# pgrep loop throws away.
#
# Usage:
#   scripts/run-and-wait.sh [--timeout SECONDS] [--log FILE] -- <command> [args...]
#
# Exits with the command's own status, or 124 if the timeout was reached (and
# then prints the PID and command line still alive, so the caller can see what
# is stuck instead of guessing).
set -uo pipefail

TIMEOUT=1800
LOG=""
while [ $# -gt 0 ]; do
  case "$1" in
    --timeout) TIMEOUT="$2"; shift 2 ;;
    --log)     LOG="$2"; shift 2 ;;
    --)        shift; break ;;
    *)         echo "run-and-wait: unknown option $1" >&2; exit 2 ;;
  esac
done
if [ $# -eq 0 ]; then
  echo "run-and-wait: no command given (did you forget '--'?)" >&2
  exit 2
fi

# Refuse to run a name-based wait, even as an ad-hoc command.
#
# This is not hypothetical politeness. Minutes after this helper was written to
# fix exactly that bug, it was handed:
#
#     bash -c 'while pgrep -f "cs-unicode-roundtrip" >/dev/null; do sleep 10; done'
#
# which hung for the same reason as the original three waiters: the wrapper's own
# command line contains the pattern, so `pgrep` matched the wrapper. The helper
# cannot make a name-based wait safe by running it — so it declines.
case "$*" in
  *pgrep*|*pidof*)
    cat >&2 <<'MSG'
run-and-wait: refusing a command that waits on a process by NAME.

A waiter's own command line contains the pattern it searches for, so pgrep/pidof
matches the waiter itself and the loop never ends. The `[p]attern` bracket trick
does not help — it only hides a grep from itself, not a wrapper whose script text
contains the plain word.

Wait on the job instead:
    scripts/run-and-wait.sh --timeout 900 -- npm run test:cs-unicode-roundtrip
MSG
    exit 2
    ;;
esac

if [ -n "$LOG" ]; then
  mkdir -p "$(dirname "$LOG")"
  "$@" > "$LOG" 2>&1 &
else
  "$@" &
fi
pid=$!

# A finite deadline. A waiter with no timeout is how a hung job becomes a hung
# terminal: `wait` alone would block for as long as the child misbehaves.
( sleep "$TIMEOUT"; kill -0 "$pid" 2>/dev/null && kill -TERM "$pid" 2>/dev/null ) &
killer=$!

wait "$pid"
status=$?

kill -TERM "$killer" 2>/dev/null
wait "$killer" 2>/dev/null

# 143 = TERM, which here means the deadline fired rather than the job failing.
if [ "$status" -eq 143 ]; then
  echo "run-and-wait: TIMEOUT after ${TIMEOUT}s — killed pid $pid" >&2
  ps -axo pid=,etime=,command= | awk -v p="$pid" '$1==p' >&2
  exit 124
fi
exit "$status"
