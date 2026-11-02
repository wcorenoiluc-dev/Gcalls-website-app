<?php
/** READ-ONLY plugin-directory diagnosis. Prints only non-secret constants, guard rule lines, and HTTP results. */
foreach (['DISALLOW_FILE_MODS', 'DISALLOW_FILE_EDIT', 'WP_HTTP_BLOCK_EXTERNAL', 'WP_ACCESSIBLE_HOSTS', 'AUTOMATIC_UPDATER_DISABLED', 'WP_AUTO_UPDATE_CORE', 'FS_METHOD', 'WP_PROXY_HOST', 'DISABLE_WP_CRON'] as $k)
    echo "const $k=" . (defined($k) ? var_export(constant($k), true) : 'undef') . "\n";
$sw = @file(getenv('HOME') . '/gcalls-next-private/guard-switches.txt', FILE_IGNORE_NEW_LINES);
echo 'guard_switch_lines=' . ($sw === false ? 'unreadable' : count($sw)) . ' tokens=' . ($sw ? implode(',', array_map(fn($l) => preg_replace('/[^a-z_\-]/i', '', explode('=', $l)[0]), array_filter($sw, fn($l) => $l !== '' && $l[0] !== '#'))) : '') . "\n";
foreach (glob(WPMU_PLUGIN_DIR . '/*.php') as $f) {
    $src = file($f); echo '--- ' . basename($f) . ' (' . count($src) . " lines)\n";
    foreach ($src as $i => $l) if (preg_match('/pre_http_request|http_request_host_is_external|http_request_args|WP_HTTP_BLOCK|allow|host|wordpress\.org|switch|\bhttp\b/i', $l) && !preg_match('/password|secret|key|token|salt/i', $l)) echo ($i + 1) . ': ' . substr(trim($l), 0, 150) . "\n";
}
echo 'filters pre_http_request=' . (has_filter('pre_http_request') ? 'yes' : 'no') . "\n";
foreach (['api.wordpress.org', 'downloads.wordpress.org', 's.w.org'] as $h) echo "dns $h=" . gethostbyname($h) . "\n";
$c = curl_version(); echo 'curl ' . $c['version'] . ' ' . $c['ssl_version'] . ' openssl_ext=' . (extension_loaded('openssl') ? OPENSSL_VERSION_TEXT : 'no') . "\n";
foreach (['https://api.wordpress.org/plugins/info/1.2/?action=query_plugins&request[search]=polylang&request[per_page]=2', 'https://api.wordpress.org/plugins/update-check/1.1/', 'https://api.wordpress.org/core/version-check/1.7/'] as $u) {
    $r = wp_remote_get($u, ['timeout' => 15]);
    echo 'wp_remote_get ' . parse_url($u, PHP_URL_PATH) . ' => ' . (is_wp_error($r) ? 'WP_Error ' . $r->get_error_code() . ': ' . substr($r->get_error_message(), 0, 120) : wp_remote_retrieve_response_code($r) . ' bytes=' . strlen(wp_remote_retrieve_body($r))) . "\n";
}
require_once ABSPATH . 'wp-admin/includes/plugin-install.php';
$a = plugins_api('query_plugins', ['search' => 'polylang', 'per_page' => 2]);
echo 'plugins_api => ' . (is_wp_error($a) ? 'WP_Error ' . $a->get_error_code() . ': ' . substr($a->get_error_message(), 0, 140) . ' data=' . substr(wp_json_encode($a->get_error_data()), 0, 160) : 'OK ' . count($a->plugins) . ' first=' . ($a->plugins[0]['slug'] ?? $a->plugins[0]->slug ?? '?')) . "\n";
