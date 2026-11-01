#!/bin/bash
# S1 source scan (read-only on the docroot).
set -uo pipefail; . ~/gcalls-private-backups/sec/common.sh; F=$(cat $B/sec/forensic.current); cd $R
$WS core verify-checksums --include-root > $F/core-checksums.txt 2>&1; echo "core_exit=$?"
$WS plugin verify-checksums --all --strict --format=csv > $F/plugin-checksums.csv 2>&1; echo "plugin_exit=$?"
find wp-content/uploads -type f \( -iname '*.php*' -o -iname '*.phtml' -o -iname '*.phar' -o -iname '*.pht' -o -iname '*.htaccess' -o -iname '*.user.ini' \) > $F/uploads-exec.txt
find . -path ./wp-content/uploads -prune -o -type f \( -iname '*.ico' -o -iname '*.jpg' -o -iname '*.jpeg' -o -iname '*.png' -o -iname '*.gif' \) -print0 | xargs -0 grep -lE '<\?php|eval\(|base64_decode' 2>/dev/null > $F/fake-images.txt
find wp-content/uploads -type f \( -iname '*.ico' -o -iname '*.jpg' -o -iname '*.jpeg' -o -iname '*.png' -o -iname '*.gif' -o -iname '*.webp' \) -print0 | xargs -0 grep -lE '<\?php' 2>/dev/null >> $F/fake-images.txt
S='eval\s*\(\s*(base64_decode|gzinflate|gzuncompress|str_rot13|strrev|rawurldecode|\$_(POST|GET|REQUEST|COOKIE|SERVER))|(assert|create_function)\s*\(\s*\$_(POST|GET|REQUEST|COOKIE)|FilesMan|WSO [0-9]|b374k|c99shell|r57shell|IndoXploit|preg_replace\s*\(\s*.[^,]{0,80}/e.\s*,|\$_(POST|GET|REQUEST|COOKIE)\[[^]]{1,40}\]\s*\(|(shell_exec|passthru|proc_open|popen|system|exec)\s*\(\s*\$_(POST|GET|REQUEST|COOKIE)|\\x65\\x76\\x61\\x6c|chr\(101\)\.chr\(118\)|@?include\s*\(?\s*["'"'"'][^"'"'"']+\.(ico|png|jpg|gif|txt)["'"'"']'
grep -rnoPI --include='*.php' --include='*.phtml' --include='*.inc' --include='.htaccess' --include='*.ini' "$S" . 2>/dev/null | cut -c1-220 > $F/strong-hits.txt
grep -rlPI --include='*.php' '[A-Za-z0-9+/=]{3000,}' . 2>/dev/null > $F/long-blob-files.txt
grep -rnoPI --include='*.php' --include='*.js' --include='*.html' --include='*.htaccess' "$KW" . 2>/dev/null | grep -v '/uploads/' | cut -c1-200 > $F/keyword-hits-code.txt
grep -rcPI --include='*.php' '\b(eval|base64_decode|gzinflate|str_rot13|shell_exec|passthru|proc_open|popen|assert)\s*\(' . 2>/dev/null | grep -v ':0$' | awk -F: '{split($1,a,"/"); k=(a[2]=="wp-content")?a[3]"/"a[4]:a[2]; s[k]+=$2} END{for(k in s) print s[k], k}' | sort -rn > $F/weak-fn-by-component.txt
ls -la . wp-content > $F/root-and-wpcontent-ls.txt
ls -la wp-content/mu-plugins > $F/mu-plugins-ls.txt 2>&1
for f in advanced-cache.php object-cache.php db.php sunrise.php maintenance.php; do [ -f wp-content/$f ] && { echo "== $f"; sha256sum wp-content/$f; head -c 600 wp-content/$f; echo; }; done > $F/dropins.txt
find . -type f -name '*.php' -newermt '2026-08-01' ! -path './wp-content/uploads/*' -printf '%TY-%Tm-%Td %P\n' | sort -r > $F/php-modified-since-aug.txt
cd $F
echo "core_checksum_problems=$(grep -cE '^Warning|^Error' core-checksums.txt)"; grep -E '^(Warning|Error|Success)' core-checksums.txt | cut -c1-140 | head -25
echo "plugin_checksum_rows=$(wc -l < plugin-checksums.csv)"; cut -d, -f1 plugin-checksums.csv | sort | uniq -c | sort -rn | head -30
tail -3 plugin-checksums.csv | cut -c1-200
echo "uploads_exec=$(wc -l < uploads-exec.txt) fake_images=$(wc -l < fake-images.txt) strong=$(wc -l < strong-hits.txt) longblob=$(wc -l < long-blob-files.txt) kw_code=$(wc -l < keyword-hits-code.txt) php_new=$(wc -l < php-modified-since-aug.txt)"
echo S1_DONE
