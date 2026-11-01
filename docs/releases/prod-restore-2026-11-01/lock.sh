#!/bin/bash
# Snapshot current rehearsal (DB export + docroot moved aside, nothing deleted), leave docroot locked (403).
set -euo pipefail
B=~/gcalls-private-backups; R=~/domains/gcalls.ashernguyenxuanthuy.com
OLD=$B/rehearsal-before-prod-$(date +%Y%m%d-%H%M%S)
mkdir -m 700 $OLD $OLD/docroot
cd $R
wp db query 'SELECT DATABASE()' --skip-column-names > $OLD/db.name 2>/dev/null
wp db tables --all-tables 2>/dev/null | wc -l > $OLD/tables.count
wp db export $OLD/rehearsal-db-before.sql --quiet
gzip $OLD/rehearsal-db-before.sql
cd ~
cp -p $R/.htaccess $OLD/docroot/.htaccess
printf 'RewriteEngine On\nRewriteRule ^ - [F,L]\n' > $R/.htaccess.lock && mv -f $R/.htaccess.lock $R/.htaccess
shopt -s dotglob nullglob
for f in $R/*; do b=$(basename "$f"); case "$b" in .ftpquota|.htaccess) continue;; esac; mv "$f" $OLD/docroot/; done
ls -A $R
(cd $OLD/docroot && tar -czf $OLD/rehearsal-docroot-before.tar.gz . ) 
sha256sum $OLD/*.gz > $OLD/SHA256SUMS; chmod 600 $OLD/*.gz $OLD/SHA256SUMS
cat $OLD/db.name $OLD/tables.count $OLD/SHA256SUMS
echo "LOCK_DONE $OLD"
