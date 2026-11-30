<?php
// Seed for the storage-only acceptance run (throwaway Playground only).
register_shutdown_function( static function () {
	$e = error_get_last();
	if ( $e && in_array( $e['type'], array( E_ERROR, E_PARSE, E_CORE_ERROR, E_COMPILE_ERROR ), true ) ) {
		file_put_contents( '/seed/seed-error.txt', $e['message'] . ' @ ' . basename( $e['file'] ) . ':' . $e['line'] . "\n" );
	}
} );
require '/wordpress/wp-load.php';
global $wp_rewrite;
$wp_rewrite->set_permalink_structure( '/%postname%/' );
switch_theme( 'gcalls-theme' );
require_once ABSPATH . 'wp-admin/includes/plugin.php';
$log = array();
foreach ( array( 'gcalls-core/gcalls-core.php', 'gcalls-react-shell/gcalls-react-shell.php', 'gcalls-measurement/gcalls-measurement.php', 'gcalls-crm/gcalls-crm.php' ) as $p ) {
	$r     = file_exists( WP_PLUGIN_DIR . '/' . $p ) ? activate_plugin( $p ) : new WP_Error( 'missing' );
	$log[] = $p . '=' . ( is_wp_error( $r ) ? 'ERR:' . $r->get_error_code() : ( is_plugin_active( $p ) ? 'active' : 'inactive' ) );
}
update_option( 'gcalls_react_shell_scope', 'all_marketing_routes' );
update_option( 'blogname', 'Gcalls' );
// A GA4 id so the measurement layer runs as on production (its requests are captured by the browser test).
update_option( 'gcalls_measurement_ga4_id', 'G-ACCTEST000' );
if ( ! get_page_by_path( 'chinh-sach-bao-mat' ) ) {
	wp_insert_post( array( 'post_type' => 'page', 'post_status' => 'publish', 'post_name' => 'chinh-sach-bao-mat', 'post_title' => 'TEST privacy placeholder (local only)' ) );
}
// Every flag ON in the stored settings: the storage-only lock must still keep all but public_form off.
// /seed/flags-off.txt (one flag per line) stores those OFF instead, e.g. thankyou for the storage-only regression.
$s   = (array) get_option( 'gcalls_crm_settings', array() );
$off = file_exists( '/seed/flags-off.txt' ) ? array_filter( array_map( 'trim', (array) file( '/seed/flags-off.txt' ) ) ) : array();
foreach ( array( 'email', 'thankyou', 'lark', 'public_form', 'hubspot', 'pii_delete', 'lark_notify', 'hubspot_overwrite_names' ) as $f ) {
	$s[ 'flag_' . $f ] = ! in_array( $f, $off, true );
}
update_option( 'gcalls_crm_settings', $s, false );
foreach ( array( 'editor', 'author', 'contributor', 'subscriber' ) as $role ) {
	if ( ! get_user_by( 'login', 'acc_' . $role ) ) {
		wp_insert_user( array( 'user_login' => 'acc_' . $role, 'user_pass' => wp_generate_password( 24 ), 'user_email' => 'acc_' . $role . '@example.invalid', 'role' => $role ) );
	}
}
$wp_rewrite->flush_rules( true );
file_put_contents( '/seed/seed.txt', implode( "\n", $log ) . "\nseeded\n" );
