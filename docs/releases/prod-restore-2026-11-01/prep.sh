#!/bin/bash
# Staging-only preparation. Touches nothing under ~/domains.
set -euo pipefail
B=~/gcalls-private-backups; S=$B/prod-restore; D=$S/public_html
R=~/domains/gcalls.ashernguyenxuanthuy.com
PROD=/home/fdmibjophosting/public_html
NEW=/home/xvfjmtpchosting/domains/gcalls.ashernguyenxuanthuy.com
P74=/opt/alt/php74/usr/bin/php
mkdir -p -m 700 $S/orig
cp -p $D/wp-config.php $D/.htaccess $D/.user.ini $S/orig/
$P74 $S/build-config.php $S/orig/wp-config.php $R/wp-config.php $D/wp-config.php
mkdir -p $D/wp-content/mu-plugins
install -m 644 $S/gcalls-rehearsal-guard.php $D/wp-content/mu-plugins/gcalls-rehearsal-guard.php
$P74 -l $D/wp-content/mu-plugins/gcalls-rehearsal-guard.php
$P74 -l $D/wp-config.php
sed -i "s#$PROD/wordfence-waf.php#$NEW/wordfence-waf.php#g" $D/.htaccess $D/.user.ini
echo "prod paths left in .htaccess/.user.ini: $(cat $D/.htaccess $D/.user.ini | grep -c fdmibjophosting || true)"
cat $S/htaccess-guard.txt $D/.htaccess > $S/htaccess.new && mv $S/htaccess.new $D/.htaccess && chmod 644 $D/.htaccess
printf 'User-agent: *\nDisallow: /\n' > $D/robots.txt
[ -d $D/.git ] && mv $D/.git $S/git-aside
zcat $B/production-20261031-002029/gcalls-co-db-20261031-002029.sql.gz | sed '1{/enable the sandbox mode/d}' > $S/import.sql
chmod 600 $S/import.sql
echo "import.sql line1: $(head -1 $S/import.sql | cut -c1-60)"
echo "orig lines: $(zcat $B/production-20261031-002029/gcalls-co-db-20261031-002029.sql.gz | wc -l)  import lines: $(wc -l < $S/import.sql)"
grep -c 'BEGIN gcalls rehearsal' $D/wp-config.php
echo PREP_DONE
