<?php
/**
 * Phase 2 media apply (idempotent). Usage: wp eval-file media-apply.php <genDir> <oldDocroot> <id,id,...> <DRY|apply>
 * Per post, as applicable: restore legacy uploads from the rollback copy (read-only source, cp -n semantics),
 * strip dead cdn(.cdn).gcalls.co <img>, fix broken internal links (/blog/<slug>/ -> /<slug>/ when that is a
 * published post, otherwise unlink keeping text), import the generated illustration (Media Library, parent=post,
 * Vietnamese alt) and either insert it after the first paragraph (inline) or set it as featured image (398).
 * Guard: visible text must be identical before/after; post status unchanged. Backup + revision kept.
 */
require_once ABSPATH . 'wp-admin/includes/media.php';
require_once ABSPATH . 'wp-admin/includes/file.php';
require_once ABSPATH . 'wp-admin/includes/image.php';
[$gen, $old, $list, $mode] = $args; $dead = array_flip(array_filter(array_map('trim', file("$gen/dead-paths.txt")))); $apply = $mode === 'apply';
if (!wp_image_editor_supports(['mime_type' => 'image/webp'])) { echo "STOP: no webp image editor\n"; return; }
$man = []; foreach (json_decode(file_get_contents("$gen/manifest.json"), true) as $m) $man[(int) $m['id']] = $m;
$up = wp_get_upload_dir(); $dir = dirname(__FILE__); @mkdir("$dir/backup", 0700);
$norm = fn($h) => trim(preg_replace('/[\s\x{00A0}]+/u', '', html_entity_decode(wp_strip_all_tags($h), ENT_QUOTES | ENT_HTML5, 'UTF-8')));
$host = 'https?://cdn\.(?:cdn\.)?gcalls\.co/';
foreach (array_map('intval', explode(',', $list)) as $id) {
    $p = get_post($id); if (!$p) { echo "$id MISSING\n"; continue; }
    $c0 = $p->post_content; $c = $c0; $ops = [];
    // 1) restore legacy uploads
    preg_match_all('#<img[^>]+src=["\'](?:https?://(?:www\.)?gcalls\.co)?/wp-content/uploads/([^"\'?]+)#i', $c, $m);
    $rest = 0; foreach (array_unique($m[1]) as $rel) { $rel = rawurldecode($rel); $dst = $up['basedir'] . "/$rel"; $src = "$old/wp-content/uploads/$rel";
        if (!file_exists($dst) && is_file($src) && !is_link($src)) { $rest++; if ($apply) { wp_mkdir_p(dirname($dst)); copy($src, $dst); chmod($dst, 0644); } } }
    if ($rest) $ops[] = "restored=$rest";
    // 2) strip dead CDN images
    $c = preg_replace("#<img\b[^>]*\bsrc=[\"']{$host}[^\"']*[\"'][^>]*>#i", '', $c, -1, $n); if ($n) $ops[] = "stripped=$n";
    $c = preg_replace("#<a\b[^>]*\bhref=[\"']{$host}[^\"']*[\"'][^>]*>\s*</a>#i", '', $c);
    // 3) broken internal links
    $c = preg_replace_callback('#<a\b([^>]*)href=(["\'])((?:https?://(?:www\.)?gcalls\.co)?(/[^"\'\#?]*))\2([^>]*)>(.*?)</a>#is', function ($x) use (&$ops, $dead) {
        $path = rtrim($x[4], '/') . '/';
        if ($path === '/' || preg_match('#^/wp-content/#', $path)) return $x[0];
        if (!isset($dead[$path])) return $x[0];
        if (preg_match('#^/blog/(?:[^/]+/)*([^/]+)/$#', $path, $s)) { $q = get_page_by_path($s[1], OBJECT, 'post'); if ($q && $q->post_status === 'publish') { $ops[] = "relink:$path"; return '<a' . $x[1] . 'href=' . $x[2] . home_url('/' . $s[1] . '/') . $x[2] . $x[5] . '>' . $x[6] . '</a>'; } }
        $ops[] = "unlink:$path"; return $x[6];
    }, $c);
    $c = preg_replace('#<p\b[^>]*>(\s|&nbsp;|<br\s*/?>)*</p>#i', '', $c);
    // 4) illustration
    $att = 0; $mm = $man[$id] ?? null;
    if ($mm) {
        global $wpdb; $att = (int) $wpdb->get_var($wpdb->prepare("SELECT post_id FROM {$wpdb->postmeta} WHERE meta_key='_wp_attached_file' AND meta_value LIKE %s LIMIT 1", '%/' . $wpdb->esc_like($mm['file'])));
        $title = wp_strip_all_tags($p->post_title);
        $alt = 'Hình minh họa cho bài viết “' . $title . '”';
        if (!$att && $apply) {
            $tmp = wp_tempnam($mm['file']); copy("$gen/out/{$mm['file']}", $tmp);
            $att = media_handle_sideload(['name' => $mm['file'], 'tmp_name' => $tmp], $id, 'Minh họa: ' . $title);
            if (is_wp_error($att)) { echo "$id IMPORT_FAILED " . $att->get_error_code() . "\n"; continue; }
            update_post_meta($att, '_wp_attachment_image_alt', $alt);
        }
        $ops[] = ($att ? "att=$att" : 'att=new') . ':' . $mm['slot'];
        if ($mm['slot'] === 'inline' && !str_contains($c, 'gcalls-blog-illustration')) {
            $img = $att ? wp_get_attachment_image($att, 'large', false, ['class' => 'gcalls-blog-illustration', 'loading' => 'lazy', 'alt' => $alt]) : '<img class="gcalls-blog-illustration" src="x">';
            $fig = "\n<figure class=\"wp-block-image size-large gcalls-blog-illustration-figure\">$img</figure>\n";
            $pos = stripos($c, '</p>');
            $c = $pos === false ? $fig . $c : substr($c, 0, $pos + 4) . $fig . substr($c, $pos + 4);
            $ops[] = 'inserted';
        }
    }
    $same = $norm($c) === $norm($c0);
    if (!$same) { echo "$id REFUSED text-changed " . implode(' ', $ops) . "\n"; continue; }
    if ($apply) {
        if ($c !== $c0) { file_put_contents("$dir/backup/$id.pre-media.html", $c0); chmod("$dir/backup/$id.pre-media.html", 0600);
            $r = wp_update_post(wp_slash(['ID' => $id, 'post_content' => $c]), true); if (is_wp_error($r)) { echo "$id UPDATE_FAILED\n"; continue; } }
        if ($mm && $mm['slot'] === 'featured' && $att) set_post_thumbnail($id, $att);
        clean_post_cache($id);
        if (get_post_status($id) !== $p->post_status) echo "$id STATUS_CHANGED!\n";
    }
    $line = "$id {$p->post_status} " . ($apply ? 'APPLIED' : 'DRY') . ' ' . implode(' ', $ops);
    file_put_contents("$dir/media-apply.log", gmdate('c') . "\t$line\n", FILE_APPEND); echo "$line\n";
}
