<?php
/**
 * TEST-ONLY mu-plugin for Gcalls CRM. Never shipped (lives under wordpress/tests/).
 * Simulates only the network boundary: Lark Open API, HubSpot API, SMTP (pre_wp_mail).
 * State: options prefixed gcalls_crmt_.
 */

define( 'GCALLS_CRM_SMTP_PASSWORD', 'test-smtp-password-SHOULD-NEVER-LEAK' );
define( 'GCALLS_CRM_LARK_APP_ID', 'cli_test_app' );
define( 'GCALLS_CRM_LARK_APP_SECRET', 'lark-secret-SHOULD-NEVER-LEAK' );
define( 'GCALLS_CRM_HUBSPOT_SERVICE_KEY', 'pat-hubspot-SHOULD-NEVER-LEAK' );
define( 'GCALLS_CRM_LARK_BOT_WEBHOOK', 'https://open.larksuite.com/open-apis/bot/v2/hook/test-hook' );

// Tests drive the queue via /call run_jobs; loopback cron spawns stall Playground's workers.
if ( ! defined( 'DISABLE_WP_CRON' ) ) {
	define( 'DISABLE_WP_CRON', true );
}

ini_set( 'log_errors', '1' );
ini_set( 'error_log', '/seed/php-error.log' );

function gcrmt( string $k, $d = null ) {
	return get_option( 'gcalls_crmt_' . $k, $d );
}
function gcrmt_set( string $k, $v ): void {
	update_option( 'gcalls_crmt_' . $k, $v, false );
}

add_filter( 'gcalls_crm_requester_ip', static fn( $ip ) => (string) gcrmt( 'ip', '' ) ?: $ip );

add_filter( 'pre_wp_mail', static function ( $pre, $atts ) {
	$log   = (array) gcrmt( 'mail', array() );
	$log[] = array( 'to' => $atts['to'], 'subject' => $atts['subject'], 'message' => $atts['message'], 'headers' => $atts['headers'] );
	gcrmt_set( 'mail', $log );
	return 'fail' === gcrmt( 'mail_mode', 'ok' ) ? false : true;
}, 10, 2 );

function gcrmt_resp( int $code, array $body ) {
	return array( 'headers' => array(), 'body' => wp_json_encode( $body ), 'response' => array( 'code' => $code, 'message' => '' ), 'cookies' => array(), 'filename' => null );
}

add_filter( 'pre_http_request', static function ( $pre, $args, $url ) {
	$host = (string) wp_parse_url( $url, PHP_URL_HOST );
	$path = (string) wp_parse_url( $url, PHP_URL_PATH );
	$body = is_string( $args['body'] ?? null ) ? json_decode( $args['body'], true ) : array();
	$http   = (array) gcrmt( 'http', array() );
	$http[] = array( 'm' => $args['method'], 'host' => $host, 'path' => $path, 'auth' => isset( $args['headers']['Authorization'] ) ? 'yes' : 'no' );
	gcrmt_set( 'http', $http );

	if ( 'open.larksuite.com' === $host ) {
		$mode = (string) gcrmt( 'lark_mode', 'ok' );
		if ( str_contains( $path, '/bot/v2/hook/' ) ) {
			if ( 'fail' === gcrmt( 'notify_mode', 'ok' ) ) {
				return gcrmt_resp( 200, array( 'code' => 19021, 'msg' => 'sign match fail' ) );
			}
			$n   = (array) gcrmt( 'notify', array() );
			$n[] = $body['content']['text'] ?? '';
			gcrmt_set( 'notify', $n );
			return gcrmt_resp( 200, array( 'code' => 0, 'StatusCode' => 0 ) );
		}
		if ( str_ends_with( $path, '/tenant_access_token/internal' ) ) {
			return 'auth' === $mode ? gcrmt_resp( 200, array( 'code' => 10014, 'msg' => 'app secret invalid' ) ) : gcrmt_resp( 200, array( 'code' => 0, 'tenant_access_token' => 't-' . wp_generate_password( 8, false ), 'expire' => 7200 ) );
		}
		if ( 'timeout' === $mode ) {
			return new WP_Error( 'http_request_failed', 'cURL error 28: Operation timed out' );
		}
		if ( '500' === $mode ) {
			return gcrmt_resp( 500, array( 'code' => 1254290, 'msg' => 'internal' ) );
		}
		$recs = (array) gcrmt( 'lark_records', array() );
		if ( str_ends_with( $path, '/records/search' ) ) {
			$code = $body['filter']['conditions'][0]['value'][0] ?? '';
			$hit  = array();
			foreach ( $recs as $id => $r ) {
				if ( ( $r['fields']['Mã lead'] ?? '' ) === $code ) {
					$hit[] = array( 'record_id' => $id );
				}
			}
			return gcrmt_resp( 200, array( 'code' => 0, 'data' => array( 'items' => $hit, 'total' => count( $hit ) ) ) );
		}
		if ( 'POST' === $args['method'] && str_ends_with( $path, '/records' ) ) {
			parse_str( (string) wp_parse_url( $url, PHP_URL_QUERY ), $q );
			$tok = $q['client_token'] ?? '';
			foreach ( $recs as $id => $r ) {
				if ( $tok && $r['client_token'] === $tok ) {
					return gcrmt_resp( 200, array( 'code' => 0, 'data' => array( 'record' => array( 'record_id' => $id ) ) ) );
				}
			}
			if ( 'lost_response' === $mode ) {
				$recs[ 'rec' . count( $recs ) . 'x' ] = array( 'client_token' => 'other', 'fields' => $body['fields'] );
				gcrmt_set( 'lark_records', $recs );
				gcrmt_set( 'lark_mode', 'ok' );
				return new WP_Error( 'http_request_failed', 'cURL error 28' );
			}
			$id          = 'rec' . count( $recs ) . 'a';
			$recs[ $id ] = array( 'client_token' => $tok, 'fields' => $body['fields'] );
			gcrmt_set( 'lark_records', $recs );
			return gcrmt_resp( 200, array( 'code' => 0, 'data' => array( 'record' => array( 'record_id' => $id ) ) ) );
		}
		if ( 'PUT' === $args['method'] && preg_match( '#/records/([^/]+)$#', $path, $m ) ) {
			if ( ! isset( $recs[ $m[1] ] ) ) {
				return gcrmt_resp( 200, array( 'code' => 1254043, 'msg' => 'RecordIdNotFound' ) );
			}
			$recs[ $m[1] ]['fields'] = array_merge( $recs[ $m[1] ]['fields'], $body['fields'] );
			gcrmt_set( 'lark_records', $recs );
			return gcrmt_resp( 200, array( 'code' => 0, 'data' => array( 'record' => array( 'record_id' => $m[1] ) ) ) );
		}
		if ( str_ends_with( $path, '/fields' ) && 'GET' === $args['method'] ) {
			$f = (array) gcrmt( 'lark_fields', array( array( 'field_id' => 'fld0', 'field_name' => 'Text', 'type' => 1, 'is_primary' => true ) ) );
			return gcrmt_resp( 200, array( 'code' => 0, 'data' => array( 'items' => $f ) ) );
		}
		if ( preg_match( '#/fields(/([^/]+))?$#', $path, $m ) ) {
			$f = (array) gcrmt( 'lark_fields', array( array( 'field_id' => 'fld0', 'field_name' => 'Text', 'type' => 1, 'is_primary' => true ) ) );
			if ( 'PUT' === $args['method'] ) {
				foreach ( $f as &$x ) {
					if ( $x['field_id'] === $m[2] ) {
						$x['field_name'] = $body['field_name'];
					}
				}
				unset( $x );
			} else {
				$f[] = array( 'field_id' => 'fld' . count( $f ), 'field_name' => $body['field_name'], 'type' => $body['type'], 'is_primary' => false );
			}
			gcrmt_set( 'lark_fields', $f );
			return gcrmt_resp( 200, array( 'code' => 0, 'data' => array() ) );
		}
		return gcrmt_resp( 404, array( 'code' => 404 ) );
	}

	if ( 'api.hubapi.com' === $host ) {
		$mode = (string) gcrmt( 'hs_mode', 'ok' );
		if ( 'timeout' === $mode ) {
			return new WP_Error( 'http_request_failed', 'cURL error 28' );
		}
		if ( in_array( $mode, array( '400', '500' ), true ) && ! str_contains( $path, '/notes' ) ) {
			return gcrmt_resp( (int) $mode, array( 'status' => 'error', 'category' => '400' === $mode ? 'VALIDATION_ERROR' : 'INTERNAL_ERROR', 'message' => 'Property values were not valid for ' . 'someone@example.com' ) );
		}
		$contacts = (array) gcrmt( 'hs_contacts', array() );
		$notes    = (array) gcrmt( 'hs_notes', array() );
		if ( str_ends_with( $path, '/contacts/batch/upsert' ) ) {
			$email = strtolower( $body['inputs'][0]['id'] );
			if ( ! isset( $contacts[ $email ] ) ) {
				$contacts[ $email ] = (string) ( 5000 + count( $contacts ) );
			}
			gcrmt_set( 'hs_contacts', $contacts );
			return gcrmt_resp( 200, array( 'status' => 'COMPLETE', 'results' => array( array( 'id' => $contacts[ $email ] ) ) ) );
		}
		if ( str_starts_with( $path, '/crm/v3/objects/contacts' ) ) {
			return gcrmt_resp( 200, array( 'results' => array() ) );
		}
		if ( 'note_fail' === $mode && str_contains( $path, '/notes' ) ) {
			return gcrmt_resp( 500, array( 'status' => 'error', 'category' => 'INTERNAL_ERROR' ) );
		}
		if ( str_ends_with( $path, '/notes/search' ) ) {
			$tok = $body['filterGroups'][0]['filters'][0]['value'] ?? '';
			$hit = array();
			foreach ( $notes as $id => $n ) {
				if ( str_contains( $n['body'], $tok ) ) {
					$hit[] = array( 'id' => (string) $id );
				}
			}
			return gcrmt_resp( 200, array( 'total' => count( $hit ), 'results' => $hit ) );
		}
		if ( 'POST' === $args['method'] && str_ends_with( $path, '/objects/notes' ) ) {
			$id           = (string) ( 9000 + count( $notes ) );
			$notes[ $id ] = array( 'body' => $body['properties']['hs_note_body'], 'contact' => $body['associations'][0]['to']['id'] );
			gcrmt_set( 'hs_notes', $notes );
			return gcrmt_resp( 201, array( 'id' => $id ) );
		}
		if ( preg_match( '#/objects/notes/(\d+)$#', $path, $m ) ) {
			if ( ! isset( $notes[ $m[1] ] ) ) {
				return gcrmt_resp( 404, array( 'category' => 'OBJECT_NOT_FOUND' ) );
			}
			return gcrmt_resp( 200, array( 'id' => $m[1], 'associations' => array( 'contacts' => array( 'results' => array( array( 'id' => $notes[ $m[1] ]['contact'], 'type' => 'note_to_contact' ) ) ) ) ) );
		}
		return gcrmt_resp( 404, array() );
	}

	$f   = (array) gcrmt( 'foreign', array() );
	$f[] = $host;
	gcrmt_set( 'foreign', $f );
	return $pre;
}, 10, 3 );

add_action( 'rest_api_init', static function () {
	register_rest_route( 'gcalls-crm-test/v1', '/state', array(
		'methods'             => 'POST',
		'permission_callback' => '__return_true',
		'callback'            => static function ( WP_REST_Request $r ) {
			global $wpdb;
			$p = (array) $r->get_json_params();
			if ( ! empty( $p['reset'] ) ) {
				foreach ( array( 'leads', 'events', 'jobs', 'audit', 'rate' ) as $t ) {
					$wpdb->query( 'TRUNCATE TABLE ' . \GcallsCrm\Schema::table( $t ) );
				}
				foreach ( array( 'mail', 'http', 'lark_records', 'hs_contacts', 'hs_notes', 'notify', 'foreign', 'lark_fields' ) as $k ) {
					delete_option( 'gcalls_crmt_' . $k );
				}
				delete_transient( 'gcalls_crm_lark_tat' );
				@file_put_contents( '/seed/php-error.log', '' );
			}
			foreach ( array( 'ip', 'lark_mode', 'hs_mode', 'mail_mode', 'notify_mode' ) as $k ) {
				if ( array_key_exists( $k, $p ) ) {
					gcrmt_set( $k, $p[ $k ] );
				}
			}
			if ( isset( $p['settings'] ) ) {
				\GcallsCrm\Settings::update( (array) $p['settings'] );
			}
			return array( 'ok' => true );
		},
	) );
	register_rest_route( 'gcalls-crm-test/v1', '/dump', array(
		'methods'             => 'GET',
		'permission_callback' => '__return_true',
		'callback'            => static function () {
			global $wpdb;
			$d = array();
			foreach ( array( 'leads', 'jobs', 'audit', 'events' ) as $t ) {
				$d[ $t ] = $wpdb->get_results( 'SELECT * FROM ' . \GcallsCrm\Schema::table( $t ) . ' ORDER BY id', ARRAY_A );
			}
			foreach ( array( 'mail', 'http', 'lark_records', 'hs_contacts', 'hs_notes', 'notify', 'foreign', 'lark_fields' ) as $k ) {
				$d[ $k ] = gcrmt( $k, array() );
			}
			$d['error_log'] = (string) @file_get_contents( '/seed/php-error.log' );
			$d['options']   = array( 'settings' => get_option( 'gcalls_crm_settings' ), 'secrets' => get_option( 'gcalls_crm_secrets' ), 'schema_before' => get_option( 'gcalls_crm_lark_schema_before' ) );
			return $d;
		},
	) );
	register_rest_route( 'gcalls-crm-test/v1', '/call', array(
		'methods'             => 'POST',
		'permission_callback' => '__return_true',
		'callback'            => static function ( WP_REST_Request $r ) {
			$p  = (array) $r->get_json_params();
			$id = (int) ( $p['id'] ?? 0 );
			if ( isset( $p['as'] ) ) {
				$u = get_user_by( 'login', (string) $p['as'] );
				wp_set_current_user( $u ? $u->ID : 0 );
			}
			switch ( $p['fn'] ?? '' ) {
				case 'run_jobs':
					// Make every queued job due now (skip backoff waits in tests).
					global $wpdb;
					$wpdb->query( 'UPDATE ' . \GcallsCrm\Schema::table( 'jobs' ) . " SET run_after = '2000-01-01 00:00:00', locked_until = NULL WHERE status IN ('queued','retry')" );
					return array( 'ran' => \GcallsCrm\Jobs::run_due( 50 ) );
				case 'hubspot':
					return \GcallsCrm\HubSpot::sync( $id, ! empty( $p['spam_confirmed'] ) );
				case 'trash':
					return array( 'err' => \GcallsCrm\Leads::trash( $id ) );
				case 'purge':
					return array( 'err' => \GcallsCrm\Leads::purge( $id, ! empty( $p['force'] ) ) );
				case 'resend':
					return \GcallsCrm\Mailer::confirm( $id );
				case 'provision':
					return \GcallsCrm\Lark::provision();
				case 'caps':
					$out = array();
					foreach ( array( 'administrator', 'editor', 'author', 'subscriber' ) as $role ) {
						$ro = get_role( $role );
						foreach ( \GcallsCrm\Schema::CAPS as $c ) {
							$out[ $role ][ $c ] = $ro ? $ro->has_cap( $c ) : null;
						}
					}
					return $out;
				case 'seed_privacy':
					$page = get_page_by_path( 'chinh-sach-bao-mat' );
					if ( ! $page ) {
						wp_insert_post( array( 'post_type' => 'page', 'post_status' => 'publish', 'post_name' => 'chinh-sach-bao-mat', 'post_title' => 'TEST privacy placeholder' ) );
					}
					return array( 'ok' => true );
				case 'activate':
					\GcallsCrm\Schema::activate();
					foreach ( array( 'editor' => 'ed', 'author' => 'au', 'subscriber' => 'su' ) as $role => $login ) {
						if ( ! get_user_by( 'login', $login ) ) {
							wp_insert_user( array( 'user_login' => $login, 'user_pass' => wp_generate_password(), 'role' => $role, 'user_email' => $login . '@example.test' ) );
						}
					}
					return array( 'ok' => true );
			}
			return new WP_Error( 'bad_fn', 'bad fn', array( 'status' => 400 ) );
		},
	) );
} );
