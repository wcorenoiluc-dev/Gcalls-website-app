<?php
/** READ-ONLY Phase 8 server checks. Never prints credentials or file contents beyond counts/hashes. */
require_once ABSPATH . 'wp-admin/includes/plugin.php';
use Gcalls\ContentStudio\Manifest;
$h = getenv('HOME');
$pages = Manifest::pages(); $slots = 0; $groups = [];
foreach ($pages as $r => $p) { $slots += count(Manifest::media_slots($r)); foreach (Manifest::media_groups($r) as $k => $g) $groups[is_string($k) ? $k : (is_array($g) ? ($g['key'] ?? $g['id'] ?? json_encode($g)) : $g)] = 1; }
echo 'CS routes=' . count($pages) . " slots=$slots groups=" . count($groups) . "\n";
$log = "$h/public_html/error_log"; $t = is_file($log) ? file_get_contents($log) : '';
echo 'error_log lines=' . substr_count($t, "\n") . ' fatal=' . preg_match_all('/PHP Fatal/i', $t) . "\n";
foreach (["$h/public_html-old-20261102-080416/wp-config.php", "$h/gcalls-next-private/guard-switches.txt", "$h/gcalls-next-private/snapshots/pre-media-form-20261102-110811/SHA256SUMS"] as $f)
    echo (is_file($f) ? 'OK ' . substr(sprintf('%o', fileperms($f)), -3) : 'MISSING') . ' ' . str_replace($h, '~', $f) . "\n";
echo 'rollback_dir=' . (is_dir("$h/public_html-old-20261102-080416/wp-content") ? 'present' : 'MISSING') . "\n";
foreach (explode("\n", trim((string) @file_get_contents("$h/gcalls-next-private/snapshots/pre-media-form-20261102-110811/SHA256SUMS"))) as $l) echo 'sha ' . substr($l, 0, 16) . '… ' . basename(trim(substr($l, 64))) . "\n";
echo 'versions core=' . (get_plugin_data(WP_PLUGIN_DIR . '/gcalls-core/gcalls-core.php')['Version'] ?? '?') . ' shell=' . (get_plugin_data(WP_PLUGIN_DIR . '/gcalls-react-shell/gcalls-react-shell.php')['Version'] ?? '?') . ' cs=' . (get_plugin_data(WP_PLUGIN_DIR . '/gcalls-content-studio/gcalls-content-studio.php')['Version'] ?? '?') . "\n";
echo 'blog_public=' . get_option('blog_public') . ' pings_open_default=' . get_option('default_ping_status') . ' published_posts=' . wp_count_posts()->publish . "\n";
