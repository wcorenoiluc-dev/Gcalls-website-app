#!/bin/bash
set -uo pipefail
S=~/gcalls-private-backups/prod-restore
W="/opt/alt/php74/usr/bin/php /usr/bin/wp --path=$S/public_html --skip-plugins --skip-themes"
MODE=${1:-dry}; EXTRA="--dry-run"; [ "$MODE" = run ] && EXTRA=""
NEW=gcalls.ashernguyenxuanthuy.com
if [ "$MODE" = dry ]; then
  echo "=== lookalike hosts (//gcalls.co followed by [a-z0-9-]):"
  $W db search '//(www\.)?gcalls\.co[a-z0-9-]' --regex --regex-flags=i --all-tables-with-prefix --stats 2>&1 | tail -n 3
fi
run() { echo "=== $1 -> $2"; $W search-replace "$1" "$2" --all-tables-with-prefix --skip-columns=guid --precise --report-changed-only $EXTRA 2>&1 | grep -E '^\| wprz|Success|Error|Warning' ; }
run '//www.gcalls.co' "//$NEW"
run '//gcalls.co' "//$NEW"
run '\/\/www.gcalls.co' "\\/\\/$NEW"
run '\/\/gcalls.co' "\\/\\/$NEW"
run '%2F%2Fwww.gcalls.co' "%2F%2F$NEW"
run '%2F%2Fgcalls.co' "%2F%2F$NEW"
run '/home/fdmibjophosting/public_html' "/home/xvfjmtpchosting/domains/$NEW"
echo "SR_${MODE}_DONE"
