<?php
/** Remove the PII-bearing CRM screenshot SMS1-2-1.png from post 287 (text unchanged); drop only today's restored copy. */
$apply = ($args[0] ?? 'DRY') === 'apply'; $id = 287; $c0 = get_post($id)->post_content;
$norm = fn($h) => preg_replace('/[\s\x{00A0}]+/u', '', html_entity_decode(wp_strip_all_tags($h), ENT_QUOTES | ENT_HTML5, 'UTF-8'));
$re = '#<img\b[^>]*SMS1-2-1\.png[^>]*>#i';
$c = preg_replace($re, '', $c0, -1, $n);
$c = preg_replace('#<a\b[^>]*>\s*</a>#i', '', $c);
$c = preg_replace('#<figure\b[^>]*>\s*(<figcaption[^>]*>\s*</figcaption>)?\s*</figure>#i', '', $c);
$c = preg_replace('#<p\b[^>]*>(\s|&nbsp;|<br\s*/?>)*</p>#i', '', $c);
echo "removed_img=$n text_same=" . ($norm($c) === $norm($c0) ? 1 : 0) . " still_ref=" . (stripos($c, 'SMS1-2-1') !== false ? 1 : 0) . "\n";
$f = glob(wp_get_upload_dir()['basedir'] . '/*/*/SMS1-2-1.png') ?: [];
foreach ($f as $x) echo 'file ' . substr($x, -40) . ' mtime=' . gmdate('Y-m-d', filemtime($x)) . ' refs_elsewhere=' . (int) $GLOBALS['wpdb']->get_var($GLOBALS['wpdb']->prepare("SELECT COUNT(*) FROM {$GLOBALS['wpdb']->posts} WHERE ID<>%d AND post_status IN ('publish','draft') AND post_content LIKE %s", $id, '%SMS1-2-1.png%')) . "\n";
if ($apply && $n && $norm($c) === $norm($c0)) {
    file_put_contents(dirname(__FILE__) . "/backup/$id.pre-pii.html", $c0); chmod(dirname(__FILE__) . "/backup/$id.pre-pii.html", 0600);
    wp_update_post(wp_slash(['ID' => $id, 'post_content' => $c]));
    foreach ($f as $x) if (gmdate('Y-m-d', filemtime($x)) === gmdate('Y-m-d')) { unlink($x); echo "unlinked restored copy\n"; }
    echo "APPLIED status=" . get_post_status($id) . "\n";
}
