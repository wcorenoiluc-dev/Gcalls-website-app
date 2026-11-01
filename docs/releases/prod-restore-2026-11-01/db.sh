#!/bin/bash
set -euo pipefail
S=~/gcalls-private-backups/prod-restore
W="/opt/alt/php74/usr/bin/php /usr/bin/wp --path=$S/public_html --skip-plugins --skip-themes"
DB=$($W db query 'SELECT DATABASE()' --skip-column-names 2>/dev/null)
[ "$DB" = "xvfjmtpchosting_uanthuycom_1" ] || { echo "WRONG_DB $DB"; exit 1; }
grep -q 'RewriteRule \^ - \[F,L\]' ~/domains/gcalls.ashernguyenxuanthuy.com/.htaccess || { echo NOT_LOCKED; exit 1; }
$W db reset --yes
$W db import $S/import.sql
$W db query "SELECT COUNT(*) FROM information_schema.tables WHERE table_schema=DATABASE()" --skip-column-names 2>/dev/null
$W option get home; $W option get siteurl
echo DB_DONE
