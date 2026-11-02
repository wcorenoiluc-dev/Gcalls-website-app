<?php
/**
 * Controlled publish of audited drafts (gcalls.co blog reconciliation).
 * Usage: wp eval-file blog-publish.php <batch-name> <id,id,...> [--dry]
 * Uses wp_update_post (WordPress API). Per post: must be a draft of type post;
 * records slug/date/gmt/author/content-hash/terms before, publishes, re-reads and
 * REVERTS that post to draft if anything other than status/modified changed.
 * Appends one line per post to blog-publish.log (no content, no PII).
 */
[$batch, $list] = $args; $dry = in_array('DRY', $args, true);
$log = dirname(__FILE__) . '/blog-publish.log';
$snap = function (WP_Post $p) {
    return ['name' => $p->post_name, 'date' => $p->post_date, 'gmt' => $p->post_date_gmt, 'author' => (int) $p->post_author,
        'hash' => md5($p->post_content), 'title' => md5($p->post_title), 'thumb' => (int) get_post_thumbnail_id($p),
        'cats' => implode(',', wp_get_post_terms($p->ID, 'category', ['fields' => 'ids'])),
        'tags' => implode(',', wp_get_post_terms($p->ID, 'post_tag', ['fields' => 'ids']))];
};
$ok = 0; $bad = 0;
foreach (array_map('intval', explode(',', $list)) as $id) {
    $p = get_post($id);
    if (!$p || $p->post_type !== 'post' || $p->post_status !== 'draft') { $line = "SKIP $id status=" . ($p->post_status ?? 'missing'); $bad++; }
    else {
        $before = $snap($p);
        if ($dry) { $line = "DRY $id /{$before['name']}/ date={$before['date']}"; $ok++; }
        else {
            $r = wp_update_post(['ID' => $id, 'post_status' => 'publish'], true);
            clean_post_cache($id);
            $q = get_post($id); $after = $snap($q);
            $diff = array_keys(array_diff_assoc($before, $after));
            if (is_wp_error($r) || $q->post_status !== 'publish' || $diff) {
                wp_update_post(['ID' => $id, 'post_status' => 'draft']);
                $line = "REVERTED $id /{$before['name']}/ err=" . (is_wp_error($r) ? $r->get_error_code() : '') . ' status=' . $q->post_status . ' diff=' . implode('|', $diff);
                $bad++;
            } else { $line = "PUBLISHED $id /{$after['name']}/ date={$after['date']}"; $ok++; }
        }
    }
    file_put_contents($log, gmdate('c') . "\t$batch\t$line\n", FILE_APPEND);
    echo $line . "\n";
}
echo "BATCH $batch ok=$ok bad=$bad\n";
