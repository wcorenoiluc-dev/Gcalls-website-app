<?php
/**
 * Plugin Name: Gcalls fixture identity
 * Description: FIXTURE ONLY. Proves which tree and commit this WordPress is running.
 *
 * Three audits used to default to http://127.0.0.1:9600, which turned out to be
 * a long-lived install from another project holding Content Studio 0.2.8 and
 * React Shell 0.3.10. They passed for weeks against code nobody was shipping,
 * and the results were reported as evidence for releases they never touched.
 *
 * So an audit no longer trusts a base URL. It asks the site what it is, and
 * refuses to run — without writing anything — unless the answer matches the
 * tree under test: the marker token this boot generated, the source commit, and
 * the plugin versions.
 *
 * Reached at /?gcalls_fixture_identity=1
 */

declare( strict_types = 1 );

defined( 'ABSPATH' ) || exit;

/*
 * The per-boot marker is mounted into THIS instance only, by boot.sh. It used
 * to be written into this shared mu-plugins dir, where a second boot on
 * another port overwrote the running fixture's identity and its teardown
 * deleted it.
 */
if ( is_readable( WP_CONTENT_DIR . '/gcalls-fixture-marker/marker.php' ) ) {
	require_once WP_CONTENT_DIR . '/gcalls-fixture-marker/marker.php';
}

add_action( 'wp_loaded', static function (): void {
	if ( ! isset( $_GET['gcalls_fixture_identity'] ) ) { return; }
	header( 'Content-Type: application/json; charset=utf-8' );

	$plugin_version = static function ( string $slug ) : ?string {
		$file = WP_PLUGIN_DIR . "/{$slug}/{$slug}.php";
		if ( ! is_readable( $file ) ) { return null; }
		$data = get_file_data( $file, array( 'Version' => 'Version' ) );
		return $data['Version'] ?: null;
	};

	$theme = wp_get_theme( 'gcalls-theme' );
	// The mounted per-boot identity wins; the legacy constants are a fallback
	// for an instance booted before the marker had its own mount.
	$id = is_array( $GLOBALS['gcalls_fixture_identity'] ?? null ) ? $GLOBALS['gcalls_fixture_identity'] : array();

	echo wp_json_encode(
		array(
			'marker'        => $id['marker'] ?? ( defined( 'GCALLS_FIXTURE_MARKER' ) ? GCALLS_FIXTURE_MARKER : null ),
			'sourceCommit'  => $id['commit'] ?? ( defined( 'GCALLS_FIXTURE_COMMIT' ) ? GCALLS_FIXTURE_COMMIT : null ),
			'sourceBranch'  => $id['branch'] ?? ( defined( 'GCALLS_FIXTURE_BRANCH' ) ? GCALLS_FIXTURE_BRANCH : null ),
			'port'          => $id['port'] ?? null,
			'wordpressRoot' => ABSPATH,
			'pluginDir'     => WP_PLUGIN_DIR,
			'versions'      => array(
				'contentStudio' => $plugin_version( 'gcalls-content-studio' ),
				'reactShell'    => $plugin_version( 'gcalls-react-shell' ),
				'core'          => $plugin_version( 'gcalls-core' ),
				'theme'         => $theme->exists() ? $theme->get( 'Version' ) : null,
				'wordpress'     => get_bloginfo( 'version' ),
				'php'           => PHP_VERSION,
			),
		),
		JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES
	);
	exit;
} );
