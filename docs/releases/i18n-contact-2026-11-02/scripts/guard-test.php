<?php
/** Guard allowlist acceptance: allowed vs must-stay-blocked. Read-only except for outbound requests. */
$t = function ($label, $url, $args, $expect) {
    $r = wp_remote_request($url, $args + ['timeout' => 15]);
    $blocked = is_wp_error($r) && $r->get_error_code() === 'gcalls_staging_blocked';
    $res = $blocked ? 'BLOCKED' : (is_wp_error($r) ? 'ERR:' . $r->get_error_code() : 'HTTP' . wp_remote_retrieve_response_code($r));
    $ok = $expect === 'BLOCKED' ? $blocked : !$blocked;
    echo ($ok ? 'PASS ' : 'FAIL ') . str_pad($label, 34) . " $res\n";
};
$t('plugins/info query (GET)', 'https://api.wordpress.org/plugins/info/1.2/?action=query_plugins&request[search]=polylang&request[per_page]=2', ['method' => 'GET'], 'ALLOW');
$t('downloads polylang zip (HEAD)', 'https://downloads.wordpress.org/plugin/polylang.zip', ['method' => 'HEAD'], 'ALLOW');
$t('translations core (GET)', 'https://api.wordpress.org/translations/core/1.0/?version=' . get_bloginfo('version'), ['method' => 'GET'], 'ALLOW');
$t('plugins/update-check (POST)', 'https://api.wordpress.org/plugins/update-check/1.1/', ['method' => 'POST', 'body' => ['x' => '1']], 'BLOCKED');
$t('plugins/info via POST', 'https://api.wordpress.org/plugins/info/1.2/', ['method' => 'POST'], 'BLOCKED');
$t('core/version-check (GET)', 'https://api.wordpress.org/core/version-check/1.7/', ['method' => 'GET'], 'BLOCKED');
$t('http:// scheme', 'http://api.wordpress.org/plugins/info/1.2/', ['method' => 'GET'], 'BLOCKED');
$t('hubspot forms', 'https://api.hsforms.com/submissions/v3/integration/submit/1/x', ['method' => 'POST'], 'BLOCKED');
$t('google analytics', 'https://www.google-analytics.com/collect', ['method' => 'GET'], 'BLOCKED');
$t('indexnow', 'https://api.indexnow.org/indexnow', ['method' => 'GET'], 'BLOCKED');
$t('elementor assets', 'https://assets.elementor.com/', ['method' => 'GET'], 'BLOCKED');
$t('lookalike host', 'https://api.wordpress.org.evil.example/plugins/info/1.2/', ['method' => 'GET'], 'BLOCKED');
$t('wordpress.org other path', 'https://api.wordpress.org/secret-key/1.1/salt/', ['method' => 'GET'], 'BLOCKED');
$t('own host', home_url('/wp-json/'), ['method' => 'GET', 'sslverify' => false], 'ALLOW');
$args = apply_filters('http_request_args', ['method' => 'GET', 'cookies' => ['a' => 'b'], 'headers' => ['Authorization' => 'x', 'Cookie' => 'y'], 'redirection' => 5, 'user-agent' => 'WordPress/x; https://gcalls.co'], 'https://api.wordpress.org/plugins/info/1.2/');
echo 'args_sanitized cookies=' . count($args['cookies']) . ' auth=' . (isset($args['headers']['Authorization']) ? 1 : 0) . ' redirection=' . $args['redirection'] . ' ua_has_site=' . (str_contains($args['user-agent'], 'gcalls') ? 1 : 0) . "\n";
require_once ABSPATH . 'wp-admin/includes/plugin-install.php';
$a = plugins_api('query_plugins', ['search' => 'polylang', 'per_page' => 3]);
echo 'plugins_api polylang => ' . (is_wp_error($a) ? 'ERR ' . $a->get_error_message() : implode(',', array_map(fn($p) => (is_array($p) ? $p['slug'] . '@' . $p['version'] . ' by ' . wp_strip_all_tags($p['author']) : $p->slug), array_slice($a->plugins, 0, 3)))) . "\n";
$i = plugins_api('plugin_information', ['slug' => 'polylang', 'fields' => ['sections' => false, 'versions' => false]]);
if (!is_wp_error($i)) echo "polylang info version={$i->version} requires_wp={$i->requires} tested={$i->tested} requires_php={$i->requires_php} download=" . $i->download_link . " active_installs={$i->active_installs} updated={$i->last_updated}\n";
