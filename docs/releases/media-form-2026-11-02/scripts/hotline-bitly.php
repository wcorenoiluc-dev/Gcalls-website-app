<?php
/**
 * Phase 1: old Gcalls hotline (0898…099) -> 028 7302 5469 / tel:+842873025469, and remove 2 bit.ly links.
 * Usage: wp eval-file hotline-bitly.php <DRY|apply>
 * Scope: posts/pages/any public post type content+excerpt (no revisions), non-protected postmeta of those
 * posts, options, term descriptions. Never prints the full old number. Apply = wp_update_post(wp_slash)
 * for content (revision kept), update_post_meta/update_option with original serialization preserved.
 */
global $wpdb;
$apply = ($args[0] ?? 'DRY') === 'apply';
$sep = '[\s.\-]?';
$old = '(?:\+?84' . $sep . '|0)898' . $sep . '\d' . $sep . '\d' . $sep . '\d' . $sep . '0' . $sep . '9' . $sep . '9(?!\d)';
// sanity: the middle 3 digits must be the one known number; learn it from the first match and require consistency
$NEW_DISPLAY = '028 7302 5469'; $NEW_TEL = 'tel:+842873025469';
$replace = function (string $s, int &$n) use ($old, $NEW_DISPLAY, $NEW_TEL) {
    $s = preg_replace_callback('#(href=["\'])tel:\s*' . $old . '(["\'])#i', function ($m) use ($NEW_TEL) { return $m[1] . $NEW_TEL . $m[2]; }, $s, -1, $a);
    $s = preg_replace('#(?<![\d+])' . $old . '#', $NEW_DISPLAY, $s, -1, $b);
    $n += $a + $b; return $s;
};
$mids = [];
$learn = function (string $s) use ($old, &$mids) { if (preg_match_all('#' . $old . '#', $s, $m)) foreach ($m[0] as $x) { $d = preg_replace('/\D/', '', $x); $mids[substr($d, -6, 3)] = 1; } };
$report = []; $total = 0;
$types = "'post','page','wp_block','elementor_library','nav_menu_item','wp_template','wp_template_part','wp_navigation','gcalls_lead'";
$rows = $wpdb->get_results("SELECT ID, post_type, post_status, post_name, post_content, post_excerpt, post_title FROM {$wpdb->posts} WHERE post_type IN ($types) AND post_status NOT IN ('auto-draft','trash','inherit')");
foreach ($rows as $p) {
    $learn($p->post_content . $p->post_excerpt . $p->post_title);
    $n = 0; $c = $replace($p->post_content, $n); $e = $replace($p->post_excerpt, $n); $t = $replace($p->post_title, $n);
    if (!$n) continue;
    $total += $n; $report[] = "post {$p->ID} {$p->post_type}/{$p->post_status} /{$p->post_name}/ hits=$n";
    if ($apply) {
        $r = wp_update_post(wp_slash(['ID' => $p->ID, 'post_content' => $c, 'post_excerpt' => $e, 'post_title' => $t]), true);
        if (is_wp_error($r)) echo "FAILED post {$p->ID}\n";
    }
}
$meta = $wpdb->get_results("SELECT m.meta_id, m.post_id, m.meta_key, m.meta_value FROM {$wpdb->postmeta} m JOIN {$wpdb->posts} p ON p.ID=m.post_id WHERE p.post_type IN ($types) AND p.post_status NOT IN ('auto-draft','trash','inherit') AND m.meta_value REGEXP '898'");
foreach ($meta as $m) {
    $learn($m->meta_value);
    $v = maybe_unserialize($m->meta_value); $n = 0;
    $walk = function ($x) use (&$walk, $replace, &$n) { if (is_string($x)) return $replace($x, $n); if (is_array($x)) { foreach ($x as $k => $y) $x[$k] = $walk($y); } return $x; };
    $nv = $walk($v);
    if (!$n) continue;
    $total += $n; $report[] = "meta {$m->meta_id} post={$m->post_id} key={$m->meta_key} hits=$n";
    if ($apply) { $is_json = is_string($v) && strlen($v) && in_array($v[0], ['[', '{'], true); update_metadata_by_mid('post', $m->meta_id, $is_json ? wp_slash($nv) : $nv); }
}
$opts = $wpdb->get_results("SELECT option_name, option_value FROM {$wpdb->options} WHERE option_value REGEXP '898' AND option_name NOT LIKE '%transient%'");
foreach ($opts as $o) {
    $learn($o->option_value);
    $v = maybe_unserialize($o->option_value); $n = 0;
    $walk = function ($x) use (&$walk, $replace, &$n) { if (is_string($x)) return $replace($x, $n); if (is_array($x)) { foreach ($x as $k => $y) $x[$k] = $walk($y); } return $x; };
    $nv = $walk($v);
    if (!$n) continue;
    $total += $n; $report[] = "option {$o->option_name} hits=$n";
    if ($apply) update_option($o->option_name, $nv);
}
$terms = $wpdb->get_results("SELECT term_taxonomy_id, description FROM {$wpdb->term_taxonomy} WHERE description REGEXP '898'");
foreach ($terms as $t) { $n = 0; $replace($t->description, $n); if ($n) { $total += $n; $report[] = "term {$t->term_taxonomy_id} hits=$n (report only)"; } }
// files: theme + core + shell + content studio (report only)
foreach (['themes/gcalls-theme', 'plugins/gcalls-core', 'plugins/gcalls-react-shell', 'plugins/gcalls-content-studio'] as $d) {
    $it = new RecursiveIteratorIterator(new RecursiveDirectoryIterator(WP_CONTENT_DIR . "/$d", FilesystemIterator::SKIP_DOTS));
    foreach ($it as $f) { if (!preg_match('/\.(php|js|json|css|html|txt)$/', $f)) continue; $s = file_get_contents($f); if (preg_match_all('#' . $old . '#', $s, $mm)) { $learn($s); $report[] = "FILE $d" . substr($f, strlen(WP_CONTENT_DIR . "/$d")) . ' hits=' . count($mm[0]); } }
}
echo "middle-digit variants seen: " . count($mids) . " (must be 1)\n";
echo implode("\n", $report) . "\nTOTAL_DB_HITS=$total MODE=" . ($apply ? 'apply' : 'DRY') . "\n";
// bit.ly in 292/293
foreach ([292, 293] as $id) {
    $p = get_post($id); $c0 = $p->post_content;
    $c = preg_replace_callback('#<a\b[^>]*href=["\']https?://bit\.ly/[^"\']*["\'][^>]*>(.*?)</a>#is', function ($m) {
        $txt = trim(wp_strip_all_tags($m[1]));
        return preg_match('#^(https?://)?bit\.ly/#i', $txt) || $txt === '' ? '' : $m[1];
    }, $c0, -1, $a);
    $c = preg_replace('#\s*\(?(https?://)?bit\.ly/[A-Za-z0-9]+\)?#', '', $c, -1, $b);
    $c = preg_replace('#<p\b[^>]*>(\s|&nbsp;)*</p>#i', '', $c);
    preg_match_all('#<a\b[^>]*href=["\']https?://bit\.ly/[^>]*>(.*?)</a>#is', $c0, $ctx);
    echo "bitly $id /{$p->post_name}/ anchors=$a bare=$b anchor_text=" . implode(' | ', array_map(fn($x) => mb_substr(trim(wp_strip_all_tags($x)), 0, 60), $ctx[1])) . ' left=' . preg_match_all('#bit\.ly#i', $c) . "\n";
    if ($apply && ($a + $b) && !preg_match('#bit\.ly#i', $c)) { wp_update_post(wp_slash(['ID' => $id, 'post_content' => $c])); echo "bitly $id APPLIED\n"; }
}
