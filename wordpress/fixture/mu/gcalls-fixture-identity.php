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

	echo wp_json_encode(
		array(
			'marker'        => defined( 'GCALLS_FIXTURE_MARKER' ) ? GCALLS_FIXTURE_MARKER : null,
			'sourceCommit'  => defined( 'GCALLS_FIXTURE_COMMIT' ) ? GCALLS_FIXTURE_COMMIT : null,
			'sourceBranch'  => defined( 'GCALLS_FIXTURE_BRANCH' ) ? GCALLS_FIXTURE_BRANCH : null,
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
