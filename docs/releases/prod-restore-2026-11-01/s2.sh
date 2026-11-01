#!/bin/bash
# S2 database scan (read-only).
set -uo pipefail; . ~/gcalls-private-backups/sec/common.sh; F=$(cat $B/sec/forensic.current)
KWS="casino|kasyno|mostbet|bukmacher|zaklady|zakłady|ggbet|1xbet|betting|bet365|traffic1s|what-on|gacor|togel|judi|sbobet|vavada|melbet|parimatch|pin-up|[[:<:]]bet[[:>:]]"
$WS db search "$KW" --regex --regex-flags=i --all-tables-with-prefix --stats --table_column_once --before_context=40 --after_context=40 > $F/db-search-keywords.txt 2>&1
$WS db search "$KW" --regex --regex-flags=i --all-tables --stats 2>&1 | tail -1 > $F/db-search-alltables-stats.txt
q "SELECT ID, post_type, post_status, post_author, post_date, post_name FROM wprz_posts WHERE post_title REGEXP '$KWS' OR post_name REGEXP '$KWS' OR post_content REGEXP '$KWS' OR post_excerpt REGEXP '$KWS'" > $F/spam-posts.tsv
q "SELECT post_id, meta_key FROM wprz_postmeta WHERE meta_value REGEXP '$KWS'" > $F/spam-postmeta.tsv
q "SELECT t.term_id, tt.taxonomy, tt.count, t.slug FROM wprz_terms t JOIN wprz_term_taxonomy tt USING(term_id) WHERE t.name REGEXP '$KWS' OR t.slug REGEXP '$KWS' OR tt.description REGEXP '$KWS'" > $F/spam-terms.tsv
q "SELECT option_name, LENGTH(option_value), autoload FROM wprz_options WHERE option_value REGEXP '$KWS' OR option_name REGEXP '$KWS'" > $F/spam-options.tsv
q "SELECT comment_ID, comment_approved, comment_post_ID FROM wprz_comments WHERE comment_content REGEXP '$KWS' OR comment_author_url REGEXP '$KWS'" > $F/spam-comments.tsv
q "SELECT option_name, LENGTH(option_value) FROM wprz_options WHERE option_value REGEXP '<script[^>]+src=|<iframe' " > $F/options-with-script.tsv
q "SELECT u.ID, u.user_login, u.user_registered, m.meta_value FROM wprz_users u JOIN wprz_usermeta m ON m.user_id=u.ID AND m.meta_key='wprz_capabilities'" > $F/user-caps.tsv
q "SELECT COUNT(*) FROM wprz_usermeta WHERE meta_key='wprz_capabilities' AND meta_value LIKE '%administrator%'" > $F/admin-count.txt
q "SELECT meta_key, COUNT(*) FROM wprz_usermeta WHERE meta_key REGEXP 'capabilities|user_level' GROUP BY meta_key" > $F/cap-keys.tsv
zcat $F/rehearsal-db-pre-clean.sql.gz | grep -oiE '<(script|iframe)[^>]{0,200}src=\\?["'"'"']https?://[^/"\\'"'"']+' | grep -oiE 'https?://[^/"\\'"'"']+' | sort | uniq -c | sort -rn > $F/db-script-iframe-domains.txt
zcat $F/rehearsal-db-pre-clean.sql.gz | grep -oiE 'href=\\?["'"'"']https?://[^/"\\'"'"']+' | grep -oiE 'https?://[^/"\\'"'"']+' | sort | uniq -c | sort -rn > $F/db-link-domains.txt
grep -iE "$KW" $F/sitemap-urls.txt > $F/sitemap-spam-urls.txt
H=https://gcalls.ashernguyenxuanthuy.com
for u in / /blog/ /tin-tuc/; do for ua in 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)' 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/120'; do c=$(curl -s -A "$ua" "$H$u" | grep -oiE "$KW" | wc -l); echo "$c ${ua:0:24} $u"; done; done > $F/cloaking-check.txt
cd $F
echo "kw_alltables: $(cat db-search-alltables-stats.txt | cut -c1-120)"
grep -E '^Success' db-search-keywords.txt | cut -c1-120
echo "spam_posts=$(wc -l < spam-posts.tsv) postmeta=$(wc -l < spam-postmeta.tsv) terms=$(wc -l < spam-terms.tsv) options=$(wc -l < spam-options.tsv) comments=$(wc -l < spam-comments.tsv) opt_script=$(wc -l < options-with-script.tsv) admins=$(cat admin-count.txt) sitemap_spam=$(wc -l < sitemap-spam-urls.txt)"
echo "S2_DONE"
