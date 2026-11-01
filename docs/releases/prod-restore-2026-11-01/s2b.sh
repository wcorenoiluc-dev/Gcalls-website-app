#!/bin/bash
# S1/S2 detail, read-only. Output -> $F/detail.txt
set -uo pipefail; . ~/gcalls-private-backups/sec/common.sh; F=$(cat $B/sec/forensic.current); cd $R
{
echo "== plugin checksum failures by plugin/message"
grep -vE '^(plugin_name|Warning|Error|Success)' $F/plugin-checksums.csv | awk -F, '{print $1, $3}' | sort | uniq -c
echo "== plugins (name,status,version)"; tr '\n' ' ' < $F/plugins.csv; echo
echo "== themes"; cat $F/themes.csv
echo "== mu/dropins"; cat $F/mu-dropins.csv
echo "== admins"; q "SELECT u.ID,u.user_login,u.user_registered,m.meta_value FROM wprz_users u JOIN wprz_usermeta m ON m.user_id=u.ID AND m.meta_key='wprz_capabilities' WHERE m.meta_value NOT LIKE '%subscriber%'"
echo "== caps keys"; cat $F/cap-keys.tsv
echo "== sessions/apppw"; cat $F/sessions-apppw.tsv
echo "== cron hooks"; cut -d, -f1 $F/cron.csv | sort | uniq -c | tr '\n' ' '; echo
echo "== action scheduler pending"; grep -P '\tpending\t' $F/action-scheduler.tsv | head -20
echo "== hidden"; cat $F/hidden.txt | tr '\n' ' '; echo
echo "== wp-admin/php.ini"; head -c 400 wp-admin/php.ini; echo
echo "== customersuccess.vn"; ls -la customersuccess.vn | head; head -c 300 customersuccess.vn/.htaccess; echo
echo "== root entries"; ls -A | tr '\n' ' '; echo
echo "== redux uploads"; ls -la --time-style=+%F wp-content/uploads/redux | head -8; md5sum wp-content/uploads/redux/color.php; find wp-content/plugins -path '*redux*' -name color.php -exec md5sum {} \; 2>/dev/null | head -3
echo "== uploads index.php sizes"; grep -l . $(grep -E 'index\.php$' $F/uploads-exec.txt) 2>/dev/null | xargs -r wc -c
echo "== uploads .htaccess"; for f in $(grep -E '\.htaccess$' $F/uploads-exec.txt); do echo "-- $f: $(tr '\n' ' ' < $f | cut -c1-120)"; done
echo "== long blob"; head -c 200 wp-content/wflogs/config-transient.php; echo
echo "== kw in code (non-uploads), by file"; cut -d: -f1 $F/keyword-hits-code.txt | sort | uniq -c | sort -rn | head -25
echo "== weak fns by component (top 30)"; head -30 $F/weak-fn-by-component.txt
echo "== spam rows"
for t in trp_original_strings trp_dictionary_vi_en_us trp_dictionary_vi_ja trp_dictionary_vi_ko_kr trp_dictionary_vi_th trp_dictionary_vi_zh_cn; do
  c=$(q "SELECT COUNT(*) FROM wprz_$t WHERE original REGEXP 'casino|mostbet|1xbet|kasyno|bukmacher|pin.?up|ggbet|vulkan|kazino|казино'"); echo "$t $c"; done
q "SELECT COUNT(*) FROM wprz_mailster_subscribers WHERE email REGEXP 'casino|bet|kazino'"
q "SELECT COUNT(*), MIN(added), MAX(added) FROM wprz_mailster_subscribers"
echo "== wpil spam"; q "SELECT COUNT(*) FROM wprz_wpil_click_data WHERE link_url REGEXP 'casino|mostbet|1xbet|pin-up|vulkan'"; q "SELECT COUNT(*) FROM wprz_wpil_target_keyword_data WHERE keywords REGEXP 'casino|mostbet|1xbet|pin-up|vulkan'"
echo "== redirects (yoast/redirection)"; q "SELECT option_name, LENGTH(option_value) FROM wprz_options WHERE option_name LIKE 'wpseo-premium-redirects%'"
echo "== siteurl/home/admin_email/users_can_register/default_role"; q "SELECT option_name, option_value FROM wprz_options WHERE option_name IN ('siteurl','home','users_can_register','default_role','admin_email')"
echo "== term ids 383,385,386 in relationships/meta"; q "SELECT * FROM wprz_term_relationships WHERE term_taxonomy_id IN (SELECT term_taxonomy_id FROM wprz_term_taxonomy WHERE term_id IN (382,384,387,388,389))"
} > $F/detail.txt 2>&1
echo DETAIL_DONE $(wc -l < $F/detail.txt)
