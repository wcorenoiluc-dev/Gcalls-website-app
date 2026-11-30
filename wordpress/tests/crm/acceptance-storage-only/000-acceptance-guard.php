<?php
/**
 * TEST-ONLY mu-plugin for the Gcalls CRM storage-only acceptance run. Never shipped:
 * it lives under wordpress/tests/ and is mounted into a throwaway Playground only.
 *
 * - Counts and refuses every outbound HTTP request and every wp_mail() call, so the
 *   run proves the plugin attempts none (a count, not a silent pass).
 * - GET  /wp-json/gcalls-acc/v1/state   counts and booleans only, never lead content.
 * - POST /wp-json/gcalls-acc/v1/fail    {on:bool} makes the lead INSERT hit a missing
 *   table: a real wpdb error, with the real (PII-bearing) VALUES in the query text.
 * - POST /wp-json/gcalls-acc/v1/login   {user} sets an auth cookie for a seeded user.
 * - POST /wp-json/gcalls-acc/v1/ops     runs every locked admin op as administrator.
 */

if ( ! defined( 'WP_HTTP_BLOCK_EXTERNAL' ) ) {
	define( 'WP_HTTP_BLOCK_EXTERNAL', true );
}
if ( ! defined( 'DISABLE_WP_CRON' ) ) {
	define( 'DISABLE_WP_CRON', true ); // Loopback cron starves Playground workers; the CRM must not need it anyway.
}

function gcacc_bump( string $name ): void {
	$n = (int) get_option( 'gcacc_' . $name, 0 );
	update_option( 'gcacc_' . $name, $n + 1, false );
}

add_filter( 'pre_http_request', static function ( $pre, $args, $url ) {
	$h = strtolower( (string) wp_parse_url( $url, PHP_URL_HOST ) );
	if ( in_array( $h, array( '127.0.0.1', 'localhost', '::1', '[::1]' ), true ) ) {
		return $pre;
	}
	// Attribute every attempt: from Gcalls CRM code (must be 0) or from elsewhere (WP core update checks…).
	$from_crm = false;
	foreach ( debug_backtrace( DEBUG_BACKTRACE_IGNORE_ARGS ) as $f ) {
		if ( isset( $f['file'] ) && str_contains( $f['file'], '/plugins/gcalls-crm/' ) ) {
			$from_crm = true;
			break;
		}
	}
	gcacc_bump( $from_crm ? 'outbound_crm' : 'outbound' );
	$seen   = (array) get_option( 'gcacc_outbound_seen', array() );
	$seen[] = ( $from_crm ? 'CRM ' : 'other ' ) . $h . (string) wp_parse_url( $url, PHP_URL_PATH );
	update_option( 'gcacc_outbound_seen', array_slice( array_values( array_unique( $seen ) ), 0, 50 ), false );
	update_option( 'gcacc_outbound_last_host', $h, false );
	return new WP_Error( 'gcacc_outbound_blocked', 'outbound blocked by acceptance guard' );
}, PHP_INT_MAX, 3 );

add_filter( 'pre_wp_mail', static function () {
	gcacc_bump( 'mail' );
	return false;
}, PHP_INT_MAX );

add_filter( 'query', static function ( $q ) {
	global $wpdb;
	// String test first: get_option() itself runs a query and would recurse.
	if ( str_starts_with( ltrim( (string) $q ), 'INSERT IGNORE INTO ' . $wpdb->prefix . 'gcalls_crm_leads ' ) && get_option( 'gcacc_fail_insert' ) ) {
		return str_replace( $wpdb->prefix . 'gcalls_crm_leads ', $wpdb->prefix . 'gcalls_crm_leads_missing ', $q );
	}
	return $q;
} );

add_action( 'rest_api_init', static function () {
	register_rest_route( 'gcalls-acc/v1', '/state', array(
		'methods'             => 'GET',
		'permission_callback' => '__return_true',
		'callback'            => static function () {
			global $wpdb;
			$t      = $wpdb->prefix . 'gcalls_crm_leads';
			$routes = array_keys( rest_get_server()->get_routes() );
			$flags  = array();
			foreach ( array( 'email', 'thankyou', 'lark', 'public_form', 'hubspot', 'pii_delete', 'lark_notify', 'hubspot_overwrite_names' ) as $f ) {
				$flags[ $f ] = \GcallsCrm\Settings::on( $f );
			}
			$stored = get_option( 'gcalls_crm_settings', array() );
			return array(
				'crm_version'       => defined( 'GCALLS_CRM_VERSION' ) ? GCALLS_CRM_VERSION : null,
				'storage_only'      => \GcallsCrm\Settings::storage_only(),
				'stored_flags_on'   => array_keys( array_filter( (array) $stored, static fn( $v, $k ) => str_starts_with( (string) $k, 'flag_' ) && $v, ARRAY_FILTER_USE_BOTH ) ),
				'effective_flags'   => $flags,
				'cron_scheduled'    => (bool) wp_next_scheduled( 'gcalls_crm_run_jobs' ),
				'leads'             => (int) $wpdb->get_var( "SELECT COUNT(*) FROM {$t}" ),
				'counts'            => array_map( 'intval', (array) $wpdb->get_col( "SELECT submission_count FROM {$t} ORDER BY id" ) ),
				'codes'             => (array) $wpdb->get_col( "SELECT lead_code FROM {$t} ORDER BY id" ),
				'slots'             => array_map( 'intval', (array) $wpdb->get_col( "SELECT dedupe_slot FROM {$t} ORDER BY id" ) ),
				'jobs'              => (int) $wpdb->get_var( 'SELECT COUNT(*) FROM ' . $wpdb->prefix . 'gcalls_crm_jobs' ),
				'email_status'      => $wpdb->get_col( "SELECT DISTINCT customer_email_status FROM {$t}" ),
				'lark_status'       => $wpdb->get_col( "SELECT DISTINCT lark_sync_status FROM {$t}" ),
				'hubspot_status'    => $wpdb->get_col( "SELECT DISTINCT hubspot_sync_status FROM {$t}" ),
				'pii_status'        => $wpdb->get_col( "SELECT DISTINCT local_pii_status FROM {$t}" ),
				'outbound'          => (int) get_option( 'gcacc_outbound', 0 ),
				'outbound_crm'      => (int) get_option( 'gcacc_outbound_crm', 0 ),
				'outbound_seen'     => (array) get_option( 'gcacc_outbound_seen', array() ),
				'outbound_last'     => (string) get_option( 'gcacc_outbound_last_host', '' ),
				'mail'              => (int) get_option( 'gcacc_mail', 0 ),
				'crm_routes'        => array_values( array_filter( $routes, static fn( $r ) => str_contains( $r, 'gcalls-crm' ) || str_contains( $r, 'dump' ) ) ),
				'harness_loaded'    => function_exists( 'gcrmt_sandbox' ),
				'php'               => PHP_VERSION,
				'wp'                => get_bloginfo( 'version' ),
			);
		},
	) );

	// Phase A: attribution columns as stored (test harness only; never shipped).
	register_rest_route( 'gcalls-acc/v1', '/attr', array(
		'methods'             => 'GET',
		'permission_callback' => '__return_true',
		'callback'            => static function () {
			global $wpdb;
			return $wpdb->get_results( 'SELECT id, lead_code, lead_source, first_source, utm_source, utm_medium, utm_campaign, utm_content, utm_term, gclid, fbclid, first_utm, first_landing_page, first_referrer, referrer_url, form_page_url, submission_count FROM ' . $wpdb->prefix . 'gcalls_crm_leads ORDER BY id', ARRAY_A );
		},
	) );

	// Phase A: make one row look like a 0.1.2 row (old label) to test the Admin display.
	register_rest_route( 'gcalls-acc/v1', '/legacy', array(
		'methods'             => 'POST',
		'permission_callback' => '__return_true',
		'callback'            => static function ( WP_REST_Request $r ) {
			global $wpdb;
			$wpdb->update( $wpdb->prefix . 'gcalls_crm_leads', array( 'lead_source' => 'Other/Unknown', 'first_source' => 'Other/Unknown', 'utm_source' => (string) $r->get_param( 'utm_source' ), 'utm_medium' => (string) $r->get_param( 'utm_medium' ) ), array( 'id' => (int) $r->get_param( 'id' ) ) );
			return array( 'ok' => true );
		},
	) );

	// Phase A: flip one stored flag (thankyou) to test both paths in one boot.
	register_rest_route( 'gcalls-acc/v1', '/flag', array(
		'methods'             => 'POST',
		'permission_callback' => '__return_true',
		'callback'            => static function ( WP_REST_Request $r ) {
			$f = (string) $r->get_param( 'flag' );
			$s = (array) get_option( 'gcalls_crm_settings', array() );
			$s[ 'flag_' . $f ] = (bool) $r->get_param( 'on' );
			update_option( 'gcalls_crm_settings', $s, false );
			return array( $f => \GcallsCrm\Settings::on( $f ) );
		},
	) );

	register_rest_route( 'gcalls-acc/v1', '/fail', array(
		'methods'             => 'POST',
		'permission_callback' => '__return_true',
		'callback'            => static function ( WP_REST_Request $r ) {
			update_option( 'gcacc_fail_insert', $r->get_param( 'on' ) ? 1 : 0, false );
			return array( 'fail_insert' => (bool) get_option( 'gcacc_fail_insert' ) );
		},
	) );

	/*
	 * Move a lead's window back in time so the 10-minute boundary can be tested
	 * without waiting ten minutes. Shifts created_at only — the window is anchored
	 * on it — so "exactly 600 s old" and "599 s old" become reachable in one run.
	 */
	register_rest_route( 'gcalls-acc/v1', '/age', array(
		'methods'             => 'POST',
		'permission_callback' => '__return_true',
		'callback'            => static function ( $r ) {
			global $wpdb;
			$t    = $wpdb->prefix . 'gcalls_crm_leads';
			$secs = (int) $r->get_param( 'seconds' );
			$code = (string) $r->get_param( 'lead_code' );
			// Computed in PHP on purpose: DATE_SUB/TIMESTAMPDIFF are MySQL-only and the
			// SQLite layer under Playground ignores them, which would make this helper
			// report a shift it never performed.
			$was = (string) $wpdb->get_var( $wpdb->prepare( "SELECT created_at FROM {$t} WHERE lead_code = %s", $code ) );
			if ( '' === $was ) {
				return array( 'moved' => 0, 'was' => '', 'now' => '', 'age_seconds' => -1 );
			}
			// Two modes. `age_seconds` SETS the age from now (deterministic, used when a
			// case needs "exactly this old"); `seconds` SHIFTS the existing value (used to
			// prove the anchor did not move when a repeat was counted).
			$abs = $r->get_param( 'age_seconds' );
			$new = null === $abs
				? gmdate( 'Y-m-d H:i:s', strtotime( $was . ' UTC' ) - $secs )
				: gmdate( 'Y-m-d H:i:s', time() - (int) $abs );
			$wpdb->query( $wpdb->prepare( "UPDATE {$t} SET created_at = %s WHERE lead_code = %s", $new, $code ) );
			$after = (string) $wpdb->get_var( $wpdb->prepare( "SELECT created_at FROM {$t} WHERE lead_code = %s", $code ) );
			return array(
				'moved'       => (int) $wpdb->rows_affected,
				'was'         => $was,
				'now'         => $after,
				'shifted_by'  => strtotime( $was . ' UTC' ) - strtotime( $after . ' UTC' ),
				'age_seconds' => time() - strtotime( $after . ' UTC' ),
			);
		},
	) );

	register_rest_route( 'gcalls-acc/v1', '/privacy', array(
		'methods'             => 'POST',
		'permission_callback' => '__return_true',
		'callback'            => static function ( WP_REST_Request $r ) {
			$p = get_page_by_path( 'chinh-sach-bao-mat', OBJECT, 'page' );
			wp_update_post( array( 'ID' => $p->ID, 'post_status' => $r->get_param( 'publish' ) ? 'publish' : 'draft' ) );
			return array( 'status' => get_post_status( $p->ID ) );
		},
	) );

	register_rest_route( 'gcalls-acc/v1', '/login', array(
		'methods'             => 'POST',
		'permission_callback' => '__return_true',
		'callback'            => static function ( WP_REST_Request $r ) {
			$u = get_user_by( 'login', (string) $r->get_param( 'user' ) );
			if ( ! $u ) {
				return new WP_Error( 'no_user', 'no user', array( 'status' => 404 ) );
			}
			wp_set_auth_cookie( $u->ID, false, false );
			return array( 'user' => $u->user_login, 'roles' => $u->roles );
		},
	) );

	register_rest_route( 'gcalls-acc/v1', '/ops', array(
		'methods'             => 'POST',
		'permission_callback' => '__return_true',
		'callback'            => static function ( WP_REST_Request $r ) {
			global $wpdb;
			wp_set_current_user( 1 );
			$id  = (int) $wpdb->get_var( 'SELECT MIN(id) FROM ' . $wpdb->prefix . 'gcalls_crm_leads' );
			$out = array();
			$thrower = static fn() => static function ( $msg ) {
				throw new \RuntimeException( is_string( $msg ) ? $msg : 'die' );
			};
			foreach ( array( 'wp_die_handler', 'wp_die_json_handler', 'wp_die_ajax_handler' ) as $h ) {
				add_filter( $h, $thrower );
			}
			add_filter( 'wp_redirect', static function () {
				throw new \RuntimeException( 'redirected' );
			} );
			foreach ( array( 'test_smtp', 'test_lark', 'provision_lark', 'test_hubspot', 'resend_email', 'lark', 'hubspot', 'bulk_hubspot', 'trash', 'restore', 'purge' ) as $op ) {
				$nonce = in_array( $op, array( 'test_smtp', 'test_lark', 'provision_lark', 'test_hubspot' ), true ) ? 'gcalls_crm_' . $op : ( 'bulk_hubspot' === $op ? 'gcalls_crm_bulk' : 'gcalls_crm_' . $op . '_' . $id );
				$_POST    = array( 'op' => $op, 'id' => (string) $id, 'ids' => array( (string) $id ), 'to' => 'ops-test@example.invalid', 'force' => '1', '_wpnonce' => wp_create_nonce( $nonce ) );
				$_REQUEST = $_POST;
				try {
					\GcallsCrm\Admin::action();
					$out[ $op ] = 'no_exit';
				} catch ( \Throwable $e ) {
					$out[ $op ] = $e->getMessage();
				}
			}
			$_POST = array();
			return $out;
		},
	) );
} );
