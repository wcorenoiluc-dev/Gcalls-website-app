#!/bin/bash
set -euo pipefail
S=~/gcalls-private-backups/prod-restore; D=$S/public_html; R=~/domains/gcalls.ashernguyenxuanthuy.com
test -f $D/wp-content/mu-plugins/gcalls-rehearsal-guard.php
grep -q 'BEGIN gcalls rehearsal' $D/wp-config.php
grep -q 'BEGIN gcalls rehearsal guard' $D/.htaccess
grep -q 'RewriteRule \^ - \[F,L\]' $R/.htaccess
[ "$(/opt/alt/php74/usr/bin/php /usr/bin/wp --path=$D --skip-plugins --skip-themes option get home)" = "https://gcalls.ashernguyenxuanthuy.com" ]
shopt -s dotglob nullglob
for f in $D/*; do b=$(basename "$f"); [ "$b" = .htaccess ] && continue; mv "$f" "$R/"; done
mv -f $D/.htaccess $R/.htaccess
echo "staging left: $(ls -A $D | wc -l)"
ls -A $R | tr '\n' ' '; echo
echo GOLIVE_DONE
