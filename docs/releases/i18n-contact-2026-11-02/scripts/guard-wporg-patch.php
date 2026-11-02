<?php
/** Patch section 3 of gcalls-staging-guard.php: narrow WordPress.org allowlist. Usage: wp eval-file guard-wporg-patch.php <DRY|apply> */
$apply = ($args[0] ?? 'DRY') === 'apply';
$f = WPMU_PLUGIN_DIR . '/gcalls-staging-guard.php'; $src = file_get_contents($f);
if (str_contains($src, 'gcalls_guard_wporg_allowed')) { echo "ALREADY_PATCHED\n"; return; }
$start = strpos($src, "\tadd_filter( 'pre_http_request', function ( \$pre, \$args, \$url ) {");
$endMark = "\t}, PHP_INT_MAX, 3 );\n";
$end = $start === false ? false : strpos($src, $endMark, $start);
if ($start === false || $end === false) { echo "STOP: anchor not found\n"; return; }
$new = <<<'PHP'
	/*
	 * WordPress.org allowlist (2026-11-02, owner request: Plugins > Add New).
	 * Only HTTPS GET/HEAD to the plugin directory / translation endpoints and their
	 * official download host. No redirects, no cookies/auth, no site URL in the UA.
	 * update-check (POST with the installed plugin list) and every other host stay blocked.
	 */
	if ( ! function_exists( 'gcalls_guard_wporg_allowed' ) ) {
		function gcalls_guard_wporg_allowed( $url, $method ) {
			$p    = wp_parse_url( (string) $url );
			$host = strtolower( (string) ( $p['host'] ?? '' ) );
			$path = (string) ( $p['path'] ?? '/' );
			if ( 'https' !== strtolower( (string) ( $p['scheme'] ?? '' ) ) || ! in_array( strtoupper( (string) $method ), array( 'GET', 'HEAD' ), true ) || isset( $p['port'] ) || isset( $p['user'] ) ) {
				return false;
			}
			$rules = array(
				'api.wordpress.org'       => array( '/plugins/info/', '/translations/' ),
				'downloads.wordpress.org' => array( '/plugin/', '/translation/' ),
			);
			if ( ! isset( $rules[ $host ] ) ) {
				return false;
			}
			foreach ( $rules[ $host ] as $prefix ) {
				if ( 0 === strpos( $path, $prefix ) ) {
					return true;
				}
			}
			return false;
		}
	}
	add_filter( 'http_request_args', function ( $args, $url ) {
		if ( gcalls_guard_wporg_allowed( $url, $args['method'] ?? 'GET' ) ) {
			$args['cookies']     = array();
			$args['redirection'] = 0;
			$args['reject_unsafe_urls'] = true;
			$args['user-agent']  = 'WordPress/' . get_bloginfo( 'version' );
			if ( isset( $args['headers'] ) && is_array( $args['headers'] ) ) {
				foreach ( array_keys( $args['headers'] ) as $h ) {
					if ( in_array( strtolower( (string) $h ), array( 'authorization', 'cookie', 'referer' ), true ) ) {
						unset( $args['headers'][ $h ] );
					}
				}
			}
		}
		return $args;
	}, PHP_INT_MAX, 2 );
	add_filter( 'pre_http_request', function ( $pre, $args, $url ) {
		$host = strtolower( (string) wp_parse_url( (string) $url, PHP_URL_HOST ) );
		$method = isset( $args['method'] ) ? $args['method'] : 'GET';
		if ( $host && gcalls_guard_wporg_allowed( $url, $method ) ) {
			gcalls_guard_log( 'http_allowed_wporg', $method . ' ' . $host . ' ' . (string) wp_parse_url( (string) $url, PHP_URL_PATH ) );
			return $pre;
		}
		if ( $host && ! in_array( $host, array( GCALLS_PREVIEW_HOST, GCALLS_LIVE_HOST, 'www.' . GCALLS_LIVE_HOST, 'localhost', '127.0.0.1' ), true ) ) {
			gcalls_guard_log( 'http_blocked', $method . ' ' . $host );
			return new WP_Error( 'gcalls_staging_blocked', 'Outbound HTTP blocked on staging.' );
		}
		return $pre;
	}, PHP_INT_MAX, 3 );

PHP;
$out = substr($src, 0, $start) . $new . substr($src, $end + strlen($endMark));
$tmp = getenv('HOME') . '/gcalls-next-private/guard-candidate.php'; file_put_contents($tmp, $out); chmod($tmp, 0600);
exec('php -l ' . escapeshellarg($tmp) . ' 2>&1', $o, $rc); echo 'lint rc=' . $rc . ' ' . end($o) . "\n";
echo 'old_bytes=' . strlen($src) . ' new_bytes=' . strlen($out) . "\n";
if ($apply && $rc === 0) {
    $bak = getenv('HOME') . '/gcalls-next-private/gcalls-staging-guard.php.pre-wporg'; if (!file_exists($bak)) { copy($f, $bak); chmod($bak, 0600); }
    file_put_contents($f, $out); echo "APPLIED (backup ~/gcalls-next-private/gcalls-staging-guard.php.pre-wporg)\n";
}
