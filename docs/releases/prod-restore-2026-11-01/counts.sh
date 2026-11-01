#!/bin/bash
S=~/gcalls-private-backups/prod-restore
W="/opt/alt/php74/usr/bin/php /usr/bin/wp --path=$S/public_html --skip-plugins --skip-themes"
q(){ $W db query "$1" --skip-column-names 2>/dev/null | tr '\t' ' '; }
echo "# tables by engine / non-wprz"; q "SELECT ENGINE, COUNT(*) FROM information_schema.tables WHERE table_schema=DATABASE() GROUP BY ENGINE"; q "SELECT COUNT(*) FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name NOT LIKE 'wprz\_%'"
echo "# posts by type/status (main types)"; q "SELECT post_type, post_status, COUNT(*) FROM wprz_posts WHERE post_type IN ('post','page','attachment','wpcf7_contact_form','nav_menu_item','elementor_library') GROUP BY post_type, post_status"
echo "# totals posts postmeta users usermeta terms term_tax options comments"; q "SELECT (SELECT COUNT(*) FROM wprz_posts),(SELECT COUNT(*) FROM wprz_postmeta),(SELECT COUNT(*) FROM wprz_users),(SELECT COUNT(*) FROM wprz_usermeta),(SELECT COUNT(*) FROM wprz_terms),(SELECT COUNT(*) FROM wprz_term_taxonomy),(SELECT COUNT(*) FROM wprz_options),(SELECT COUNT(*) FROM wprz_comments)"
echo "# taxonomies"; q "SELECT taxonomy, COUNT(*) FROM wprz_term_taxonomy WHERE taxonomy IN ('category','post_tag') GROUP BY taxonomy"
echo "# yoast indexable / title meta / desc meta"; q "SELECT (SELECT COUNT(*) FROM wprz_yoast_indexable),(SELECT COUNT(*) FROM wprz_postmeta WHERE meta_key='_yoast_wpseo_title'),(SELECT COUNT(*) FROM wprz_postmeta WHERE meta_key='_yoast_wpseo_metadesc')"
echo "# thumbnails"; q "SELECT COUNT(*) FROM wprz_postmeta WHERE meta_key='_thumbnail_id'"
echo "# md5 titles+slugs"; q "SET SESSION group_concat_max_len=4294967295; SELECT MD5(GROUP_CONCAT(ID,':',post_title,':',post_name ORDER BY ID SEPARATOR '|')) FROM wprz_posts"
echo "# roles"; $W user list --field=roles 2>/dev/null | sort | uniq -c
echo "# vi sample"; q "SELECT post_title FROM wprz_posts WHERE post_type='post' AND post_status='publish' ORDER BY ID DESC LIMIT 2"
echo "# charset"; q "SELECT TABLE_COLLATION, COUNT(*) FROM information_schema.tables WHERE table_schema=DATABASE() GROUP BY TABLE_COLLATION"
echo "# active plugins (DB)"; $W option get active_plugins --format=json 2>/dev/null | tr ',' '\n' | sed 's#\\/#/#g;s#"##g;s#\[##;s#\]##' | cut -d/ -f1 | tr '\n' ' '; echo
echo COUNTS_DONE
