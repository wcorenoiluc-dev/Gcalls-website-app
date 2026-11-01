#!/bin/bash
# S0 forensic snapshot. Writes only under ~/gcalls-private-backups/forensic-*.
set -uo pipefail; . ~/gcalls-private-backups/sec/common.sh
F=$B/forensic-$(date +%Y%m%d-%H%M%S); mkdir -m 700 $F; echo $F > $B/sec/forensic.current
(cd $B/production-20261031-002029 && sha256sum -c SHA256SUMS) > $F/originals-check.txt 2>&1
$WS db export - 2>/dev/null | gzip > $F/rehearsal-db-pre-clean.sql.gz
tar -czf $F/rehearsal-files-pre-clean.tar.gz -C $R . 2>$F/tar.err
find $R -printf '%M\t%u\t%g\t%s\t%TY-%Tm-%Td %TH:%TM\t%P\n' | gzip > $F/inventory.tsv.gz
find $R -type l -printf '%P -> %l\n' > $F/symlinks.txt
find $R -type f -perm -0002 -printf '%M %P\n' > $F/world-writable.txt
find $R -name '.*' ! -name '.htaccess' -printf '%y %P\n' > $F/hidden.txt
$WS plugin list --fields=name,status,version --format=csv > $F/plugins.csv 2>/dev/null
$WS plugin list --status=must-use,dropin --fields=name,status --format=csv > $F/mu-dropins.csv 2>/dev/null
$WS theme list --fields=name,status,version --format=csv > $F/themes.csv 2>/dev/null
$WS user list --fields=ID,user_login,user_registered,roles --format=csv > $F/users.csv 2>/dev/null
q "SELECT user_id, meta_key, LENGTH(meta_value) FROM wprz_usermeta WHERE meta_key IN ('session_tokens','_application_passwords') AND meta_value<>''" > $F/sessions-apppw.tsv
$WS cron event list --fields=hook,next_run_gmt,recurrence --format=csv > $F/cron.csv 2>/dev/null
q "SELECT hook, status, COUNT(*) FROM wprz_actionscheduler_actions GROUP BY hook, status ORDER BY 3 DESC" > $F/action-scheduler.tsv
cp $B/prod-restore/accept/urls.txt $F/sitemap-urls.txt
cd $F && sha256sum *.gz > SHA256SUMS && chmod 600 *
echo "originals: $(grep -c ': OK' originals-check.txt)/2 OK"; ls -la $F | awk '{print $5, $9}' | tail -n +4
echo "plugins=$(($(wc -l < plugins.csv)-1)) themes=$(($(wc -l < themes.csv)-1)) users=$(($(wc -l < users.csv)-1)) cron=$(($(wc -l < cron.csv)-1)) sessions/apppw rows=$(wc -l < sessions-apppw.tsv) symlinks=$(wc -l < symlinks.txt) ww=$(wc -l < world-writable.txt) hidden=$(wc -l < hidden.txt)"
echo "S0_DONE $F"
