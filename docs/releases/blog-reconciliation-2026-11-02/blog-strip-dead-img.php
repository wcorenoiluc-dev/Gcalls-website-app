<?php
/**
 * Phase 3 rule 4: remove dead inline images (host cdn.gcalls.co / cdn.cdn.gcalls.co — NXDOMAIN /
 * unreachable, and already dead on the legacy site with the same src) WITHOUT losing content.
 * Usage: wp eval-file blog-strip-dead-img.php <id,id,...> [DRY]
 * Per post (must be a draft): backup original to backup/<id>.html (600), strip only those <img>
 * tags + anchors/paragraphs/figures left empty by it, REQUIRE visible text identical, save with
 * wp_update_post(wp_slash(...)) so WordPress keeps a revision. Stays a draft. Logs to blog-repair.log.
 */
$ids = array_map('intval', explode(',', $args[0])); $dry = in_array('DRY', $args, true);
$dir = dirname(__FILE__); @mkdir("$dir/backup", 0700);
$host = 'https?://cdn\.(?:cdn\.)?gcalls\.co/';
$norm = fn($h) => trim(preg_replace('/\s+/u', ' ', html_entity_decode(wp_strip_all_tags($h))));
$ok = 0; $bad = 0;
foreach ($ids as $id) {
    $p = get_post($id);
    if (!$p || $p->post_type !== 'post' || $p->post_status !== 'draft') { $line = "SKIP $id"; $bad++; goto out; }
    $c0 = $p->post_content;
    $c = preg_replace("#<img\b[^>]*\bsrc=[\"']{$host}[^\"']*[\"'][^>]*>#i", '', $c0, -1, $n);
    $c = preg_replace("#<a\b[^>]*\bhref=[\"']{$host}[^\"']*[\"'][^>]*>\s*</a>#i", '', $c);
    $c = preg_replace('#<figure\b[^>]*>\s*</figure>#i', '', $c);
    $c = preg_replace('#<p\b[^>]*>(\s|&nbsp;|<br\s*/?>)*</p>#i', '', $c);
    $left = preg_match_all("#{$host}#i", $c);
    if (!$n || $left || $norm($c) !== $norm($c0)) { $line = "REFUSED $id removed=$n left=$left text_same=" . (int) ($norm($c) === $norm($c0)); $bad++; goto out; }
    if ($dry) { $line = "DRY $id removed=$n"; $ok++; goto out; }
    file_put_contents("$dir/backup/$id.html", $c0); chmod("$dir/backup/$id.html", 0600);
    $r = wp_update_post(wp_slash(['ID' => $id, 'post_content' => $c]), true);
    clean_post_cache($id); $q = get_post($id);
    if (is_wp_error($r) || $q->post_content !== $c || $q->post_status !== 'draft') { $line = "FAILED $id"; $bad++; goto out; }
    $rev = wp_get_post_revisions($id, ['posts_per_page' => 1]);
    $line = "REPAIRED $id removed=$n rev=" . ($rev ? array_key_first($rev) : 'none'); $ok++;
    out:
    file_put_contents("$dir/blog-repair.log", gmdate('c') . "\t$line\n", FILE_APPEND);
    echo "$line\n";
}
echo "REPAIR ok=$ok bad=$bad\n";
