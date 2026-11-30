<?php
// The full integration suite exercises email/Lark/HubSpot mocks, so it runs with the storage-only lock lifted.
if ( ! defined( 'GCALLS_CRM_STORAGE_ONLY' ) ) {
	define( 'GCALLS_CRM_STORAGE_ONLY', false );
}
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
// Sandbox default only. Readers never assume this path: gcrmt_log_sources() discovers
// whatever PHP/WordPress logging is effective at request time.
if ( defined( 'ABSPATH' ) && '/wordpress/' === ABSPATH && is_dir( '/seed' ) ) {
	ini_set( 'error_log', '/seed/php-error.log' );
}

function gcrmt( string $k, $d = null ) {
	return get_option( 'gcalls_crmt_' . $k, $d );
}
function gcrmt_set( string $k, $v ): void {
	update_option( 'gcalls_crmt_' . $k, $v, false );
}

/**
 * True only inside the local Playground fixture (scripts/crm-form-fixture.mjs): WordPress at
 * /wordpress/, the /seed scratch mount present, and a loopback site URL. Log reads and the
 * PII scanner controls refuse to run anywhere else.
 */
function gcrmt_sandbox(): bool {
	$host = strtolower( (string) wp_parse_url( home_url(), PHP_URL_HOST ) );
	return defined( 'ABSPATH' ) && '/wordpress/' === ABSPATH && is_dir( '/seed' )
		&& in_array( $host, array( '127.0.0.1', 'localhost', '::1', '[::1]' ), true );
}

/** Real path of $p when it (or its parent dir, for a not-yet-written log) lies inside the sandbox. */
function gcrmt_sandbox_path( string $p ): ?string {
	if ( '' === $p || ! gcrmt_sandbox() ) {
		return null;
	}
	if ( file_exists( $p ) ) {
		$real = realpath( $p );
	} else {
		$dir  = realpath( dirname( $p ) );
		$real = $dir ? $dir . '/' . basename( $p ) : false;
	}
	if ( ! $real ) {
		return null;
	}
	foreach ( array( '/seed/', '/wordpress/', '/tmp/', '/internal/' ) as $root ) {
		if ( str_starts_with( $real, $root ) ) {
			return $real;
		}
	}
	return null;
}

/**
 * Effective log sources: ini error_log, WP_DEBUG_LOG (string path, or true → WP_CONTENT_DIR/debug.log),
 * and WP_CONTENT_DIR/debug.log when it exists. Realpath-normalised, de-duplicated, sandbox-only.
 * Returns [ 'sources' => [ realpath => label ], 'rejected' => n ]. Paths never leave this file.
 */
function gcrmt_log_sources(): array {
	$cand = array( array( 'php_error_log', (string) ini_get( 'error_log' ) ) );
	if ( defined( 'WP_DEBUG_LOG' ) ) {
		if ( is_string( WP_DEBUG_LOG ) && '' !== WP_DEBUG_LOG ) {
			$cand[] = array( 'wp_debug_log', WP_DEBUG_LOG );
		} elseif ( true === WP_DEBUG_LOG ) {
			$cand[] = array( 'wp_debug_log', WP_CONTENT_DIR . '/debug.log' );
		}
	}
	if ( file_exists( WP_CONTENT_DIR . '/debug.log' ) ) {
		$cand[] = array( 'wp_debug_log', WP_CONTENT_DIR . '/debug.log' );
	}
	$out      = array();
	$used     = array();
	$rejected = 0;
	foreach ( $cand as $c ) {
		if ( '' === $c[1] ) {
			continue;
		}
		$real = gcrmt_sandbox_path( $c[1] );
		if ( null === $real ) {
			++$rejected;
			continue;
		}
		if ( isset( $out[ $real ] ) ) {
			continue;
		}
		$used[ $c[0] ] = ( $used[ $c[0] ] ?? 0 ) + 1;
		$out[ $real ]  = $c[0] . ( $used[ $c[0] ] > 1 ? '_' . $used[ $c[0] ] : '' );
	}
	return array( 'sources' => $out, 'rejected' => $rejected );
}

/** [ label => text ] for every effective sandbox log (last 4 MiB each). */
function gcrmt_read_logs(): array {
	$out = array();
	foreach ( gcrmt_log_sources()['sources'] as $path => $label ) {
		$size          = is_file( $path ) ? (int) filesize( $path ) : 0;
		$out[ $label ] = $size ? (string) file_get_contents( $path, false, null, max( 0, $size - 4194304 ) ) : '';
	}
	return $out;
}

function gcrmt_truncate_logs(): void {
	foreach ( array_keys( gcrmt_log_sources()['sources'] ) as $path ) {
		if ( is_file( $path ) ) {
			file_put_contents( $path, '' );
		}
	}
}

/** Sanitised finding: never the value itself — type, 3-char prefix, sha256-derived marker code. */
function gcrmt_hit( array &$hits, string $source, string $type, int $count, string $value ): void {
	$prefix = 'phone' === $type ? substr( substr( preg_replace( '/\D/', '', $value ), -9 ), 0, 3 ) : mb_substr( $value, 0, 3 );
	$marker = 'm' . substr( hash( 'sha256', $value ), 0, 8 );
	$k      = $source . '|' . $type . '|' . $marker;
	if ( isset( $hits[ $k ] ) ) {
		$hits[ $k ]['count'] += $count;
		return;
	}
	$hits[ $k ] = array( 'source' => $source, 'type' => $type, 'count' => $count, 'prefix' => $prefix, 'marker' => $marker );
}

/** Needles: [ [ 'type' => email|phone|pii|ip|secret, 'value' => string ], … ]. Phones match on their last 9 digits. */
function gcrmt_scan_blob( string $source, string $blob, array $needles, array &$hits ): void {
	$lower = mb_strtolower( $blob );
	$flat  = null;
	foreach ( $needles as $n ) {
		$v = mb_strtolower( (string) $n['value'] );
		if ( '' === $v ) {
			continue;
		}
		$tail = substr( preg_replace( '/\D/', '', $v ), -9 );
		if ( 'phone' === $n['type'] && 9 === strlen( $tail ) ) {
			$flat ??= preg_replace( '/[\s.\-+()]/', '', $lower );
			$c    = substr_count( $flat, $tail );
		} else {
			$c = substr_count( $lower, $v );
		}
		if ( $c > 0 ) {
			gcrmt_hit( $hits, $source, (string) $n['type'], $c, $v );
		}
	}
}

/**
 * Whole-database + effective-log scan. Lead PII types (email/phone/pii) are exempt inside
 * {prefix}gcalls_crm_leads (reported separately as 'exempt'); ip/secret are forbidden everywhere.
 * Harness bookkeeping options (gcalls_crmt_*) are skipped. $extra = [ label => text ].
 */
function gcrmt_scan( array $needles, array $extra = array() ): array {
	global $wpdb;
	$leads   = \GcallsCrm\Schema::table( 'leads' );
	$exempt_types = array( 'email', 'phone', 'pii' );
	$lead_n  = array_values( array_filter( $needles, static fn( $n ) => in_array( $n['type'], $exempt_types, true ) ) );
	$other_n = array_values( array_filter( $needles, static fn( $n ) => ! in_array( $n['type'], $exempt_types, true ) ) );
	$hits    = array();
	$exempt  = array();
	$tables  = $wpdb->get_col( 'SHOW TABLES' );
	foreach ( $tables as $t ) {
		$src = 'db:' . ( str_starts_with( $t, $wpdb->prefix ) ? substr( $t, strlen( $wpdb->prefix ) ) : $t );
		foreach ( $wpdb->get_results( "SELECT * FROM `{$t}`", ARRAY_A ) as $row ) {
			if ( isset( $row['option_name'] ) && str_starts_with( (string) $row['option_name'], 'gcalls_crmt_' ) ) {
				continue;
			}
			$blob = implode( '|', array_map( 'strval', $row ) );
			if ( $t === $leads ) {
				gcrmt_scan_blob( $src, $blob, $lead_n, $exempt );
				gcrmt_scan_blob( $src, $blob, $other_n, $hits );
			} else {
				gcrmt_scan_blob( $src, $blob, $needles, $hits );
			}
		}
	}
	$logs = gcrmt_read_logs();
	foreach ( $logs as $label => $text ) {
		gcrmt_scan_blob( 'log:' . $label, $text, $needles, $hits );
	}
	foreach ( $extra as $label => $text ) {
		gcrmt_scan_blob( 'extra:' . sanitize_key( (string) $label ), (string) $text, $needles, $hits );
	}
	$ls = gcrmt_log_sources();
	return array(
		'sandbox'      => gcrmt_sandbox(),
		'tables'       => count( $tables ),
		'log_sources'  => array_values( $ls['sources'] ),
		'log_rejected' => $ls['rejected'],
		'hits'         => array_slice( array_values( $hits ), 0, 50 ),
		'exempt'       => array_slice( array_values( $exempt ), 0, 50 ),
	);
}

/** Per-run control markers. Email/secret are derived here from the run id so callers cannot inject arbitrary text. */
function gcrmt_markers( array $m ): ?array {
	$run   = (string) ( $m['run'] ?? '' );
	$phone = (string) ( $m['phone'] ?? '' );
	if ( ! preg_match( '/^[a-f0-9]{12}$/', $run ) || ! preg_match( '/^09\d{8}$/', $phone ) ) {
		return null;
	}
	return array( 'run' => $run, 'email' => "zq{$run}@ctl.invalid", 'phone' => $phone, 'secret' => "ctlsecret-{$run}-k" );
}

function gcrmt_fmt_phone( string $p ): string {
	return substr( $p, 0, 4 ) . ' ' . substr( $p, 4, 3 ) . ' ' . substr( $p, 7 );
}

/** Writes a tagged control line to every effective log: error_log() for PHP's own target, append for the rest. */
function gcrmt_ctl_log( string $tag, string $payload ): array {
	$written = array();
	$ini     = gcrmt_sandbox_path( (string) ini_get( 'error_log' ) );
	error_log( $tag . ' ' . $payload ); // phpcs:ignore -- test-only control
	foreach ( gcrmt_log_sources()['sources'] as $path => $label ) {
		if ( $path !== $ini ) {
			file_put_contents( $path, '[ctl] ' . $tag . ' ' . $payload . PHP_EOL, FILE_APPEND );
		}
		$written[] = $label;
	}
	return $written;
}

function gcrmt_strip_log_tag( string $tag ): void {
	foreach ( array_keys( gcrmt_log_sources()['sources'] ) as $path ) {
		if ( ! is_file( $path ) ) {
			continue;
		}
		$lines = file( $path );
		if ( false === $lines ) {
			continue;
		}
		$keep = array_filter( $lines, static fn( $l ) => ! str_contains( $l, $tag ) );
		if ( count( $keep ) !== count( $lines ) ) {
			file_put_contents( $path, implode( '', $keep ) );
		}
	}
}

/**
 * Scanner negative/positive controls. Inject → scan → cleanup (finally) → rescan.
 * Cases: clean | allowed_lead | forbidden_db | error_log | secret_log. No outbound calls.
 */
function gcrmt_control( string $case, array $raw ) {
	global $wpdb;
	$mk = gcrmt_markers( $raw );
	if ( ! $mk ) {
		return new WP_Error( 'bad_markers', 'bad markers', array( 'status' => 400 ) );
	}
	if ( ! in_array( $case, array( 'clean', 'allowed_lead', 'forbidden_db', 'forbidden_jobs', 'error_log', 'secret_log' ), true ) ) {
		return new WP_Error( 'bad_case', 'bad case', array( 'status' => 400 ) );
	}
	$tag     = 'gcalls-crm-ctl:' . $mk['run'];
	$needles = array(
		array( 'type' => 'email', 'value' => $mk['email'] ),
		array( 'type' => 'phone', 'value' => $mk['phone'] ),
		array( 'type' => 'secret', 'value' => $mk['secret'] ),
	);
	$now     = current_time( 'mysql', true );
	$rows    = array();
	$logs    = array();
	$err     = '';
	try {
		if ( 'allowed_lead' === $case ) {
			$ok     = $wpdb->insert( \GcallsCrm\Schema::table( 'leads' ), array( 'lead_uuid' => wp_generate_uuid4(), 'lead_code' => 'CTL-' . substr( $mk['run'], 0, 8 ), 'submission_uuid' => wp_generate_uuid4(), 'created_at' => $now, 'updated_at' => $now, 'full_name' => 'Ctl ' . $mk['run'], 'email' => $mk['email'], 'phone' => '+84' . substr( $mk['phone'], 1 ), 'phone_display' => gcrmt_fmt_phone( $mk['phone'] ) ) );
			$rows[] = array( 'leads', $ok ? (int) $wpdb->insert_id : 0 );
		} elseif ( 'forbidden_db' === $case ) {
			$ok     = $wpdb->insert( \GcallsCrm\Schema::table( 'events' ), array( 'lead_id' => 0, 'created_at' => $now, 'event' => 'ctl_marker', 'detail' => $tag . ' ' . $mk['email'] ) );
			$rows[] = array( 'events', $ok ? (int) $wpdb->insert_id : 0 );
			$ok     = $wpdb->insert( \GcallsCrm\Schema::table( 'audit' ), array( 'created_at' => $now, 'user_id' => 0, 'action' => 'ctl_marker', 'detail' => $tag . ' ' . gcrmt_fmt_phone( $mk['phone'] ) ) );
			$rows[] = array( 'audit', $ok ? (int) $wpdb->insert_id : 0 );
		} elseif ( 'forbidden_jobs' === $case ) {
			// Status 'ctl_marker' is never picked up by the queue runner; rows are removed in finally.
			$job    = array( 'lead_id' => 0, 'status' => 'ctl_marker', 'attempts' => 0, 'run_after' => $now, 'created_at' => $now, 'updated_at' => $now );
			$ok     = $wpdb->insert( \GcallsCrm\Schema::table( 'jobs' ), $job + array( 'kind' => 'ctl_email', 'last_error' => $tag . ' ' . $mk['email'] ) );
			$rows[] = array( 'jobs', $ok ? (int) $wpdb->insert_id : 0 );
			$ok     = $wpdb->insert( \GcallsCrm\Schema::table( 'jobs' ), $job + array( 'kind' => 'ctl_phone', 'last_error' => $tag . ' ' . gcrmt_fmt_phone( $mk['phone'] ) ) );
			$rows[] = array( 'jobs', $ok ? (int) $wpdb->insert_id : 0 );
		} elseif ( 'error_log' === $case ) {
			$logs = gcrmt_ctl_log( $tag, $mk['email'] . ' ' . gcrmt_fmt_phone( $mk['phone'] ) );
		} elseif ( 'secret_log' === $case ) {
			$logs = gcrmt_ctl_log( $tag, 'Authorization: Bearer ' . $mk['secret'] );
		}
		foreach ( $rows as $r ) {
			if ( ! $r[1] ) {
				$err = 'db_insert_failed:' . $r[0];
			}
		}
		$during = gcrmt_scan( $needles );
	} finally {
		foreach ( $rows as $r ) {
			if ( $r[1] ) {
				$wpdb->delete( \GcallsCrm\Schema::table( $r[0] ), array( 'id' => $r[1] ) );
			}
		}
		gcrmt_strip_log_tag( $tag );
	}
	$after = gcrmt_scan( $needles );
	return array(
		'case'         => $case,
		'sandbox'      => $during['sandbox'],
		'log_sources'  => $during['log_sources'],
		'log_rejected' => $during['log_rejected'],
		'injected'     => array( 'rows' => count( array_filter( $rows, static fn( $r ) => $r[1] > 0 ) ), 'logs' => $logs ),
		'inject_error' => $err,
		'during'       => array( 'hits' => $during['hits'], 'exempt' => $during['exempt'] ),
		'after'        => array( 'hits' => $after['hits'], 'exempt' => $after['exempt'] ),
		'cleanup_ok'   => array() === $after['hits'] && array() === $after['exempt'],
	);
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
		if ( str_contains( $path, '/properties/contacts' ) ) {
			$pm = (string) gcrmt( 'hs_prop', 'exists' );
			if ( 'GET' === $args['method'] ) {
				return 'exists' === $pm ? gcrmt_resp( 200, array( 'name' => 'gcalls_full_name' ) ) : gcrmt_resp( 404, array( 'category' => 'OBJECT_NOT_FOUND' ) );
			}
			if ( 'denied' === $pm ) {
				return gcrmt_resp( 403, array( 'category' => 'MISSING_SCOPES' ) );
			}
			gcrmt_set( 'hs_prop', 'exists' );
			gcrmt_set( 'hs_prop_created', 1 );
			return gcrmt_resp( 201, array( 'name' => 'gcalls_full_name' ) );
		}
		$find = static function ( $id ) use ( $contacts ) {
			foreach ( $contacts as $c ) {
				if ( (string) $c['id'] === (string) $id ) {
					return $c;
				}
			}
			return null;
		};
		if ( str_ends_with( $path, '/contacts/search' ) ) {
			$email = strtolower( (string) ( $body['filterGroups'][0]['filters'][0]['value'] ?? '' ) );
			return gcrmt_resp( 200, array( 'total' => isset( $contacts[ $email ] ) ? 1 : 0, 'results' => isset( $contacts[ $email ] ) ? array( $contacts[ $email ] ) : array() ) );
		}
		if ( 'POST' === $args['method'] && str_ends_with( $path, '/objects/contacts' ) ) {
			$email = strtolower( (string) $body['properties']['email'] );
			if ( isset( $contacts[ $email ] ) ) {
				return gcrmt_resp( 409, array( 'category' => 'CONFLICT', 'message' => 'Contact already exists. Existing ID: ' . $contacts[ $email ]['id'] ) );
			}
			$contacts[ $email ] = array( 'id' => (string) ( 5000 + count( $contacts ) ), 'properties' => $body['properties'] );
			gcrmt_set( 'hs_contacts', $contacts );
			return gcrmt_resp( 201, $contacts[ $email ] );
		}
		if ( preg_match( '#/objects/contacts/(\d+)#', $path, $m ) ) {
			$c = $find( $m[1] );
			if ( ! $c ) {
				return gcrmt_resp( 404, array( 'category' => 'OBJECT_NOT_FOUND' ) );
			}
			if ( 'PATCH' === $args['method'] ) {
				$email                              = strtolower( (string) $c['properties']['email'] );
				$contacts[ $email ]['properties']   = array_merge( $c['properties'], (array) $body['properties'] );
				$log                                = (array) gcrmt( 'hs_patches', array() );
				$log[]                              = array_keys( (array) $body['properties'] );
				gcrmt_set( 'hs_patches', $log );
				gcrmt_set( 'hs_contacts', $contacts );
				return gcrmt_resp( 200, $contacts[ $email ] );
			}
			return gcrmt_resp( 200, $c );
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
				foreach ( array( 'mail', 'http', 'lark_records', 'hs_contacts', 'hs_notes', 'notify', 'foreign', 'lark_fields', 'hs_patches', 'hs_prop', 'hs_prop_created' ) as $k ) {
					delete_option( 'gcalls_crmt_' . $k );
				}
				delete_transient( 'gcalls_crm_lark_tat' );
				delete_option( 'gcalls_crm_hs_prop_ok' );
				gcrmt_truncate_logs();
			}
			foreach ( array( 'ip', 'lark_mode', 'hs_mode', 'mail_mode', 'notify_mode', 'hs_prop', 'hs_contacts' ) as $k ) {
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
			foreach ( array( 'mail', 'http', 'lark_records', 'hs_contacts', 'hs_notes', 'notify', 'foreign', 'lark_fields', 'hs_patches', 'hs_prop', 'hs_prop_created' ) as $k ) {
				$d[ $k ] = gcrmt( $k, array() );
			}
			// Effective logs by label only (never their paths). Empty + log_sandbox=false outside the fixture.
			$ls                = gcrmt_log_sources();
			$d['logs']         = gcrmt_read_logs();
			$d['log_sources']  = array_values( $ls['sources'] );
			$d['log_rejected'] = $ls['rejected'];
			$d['log_sandbox']  = gcrmt_sandbox();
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
				case 'hs_reset_prop':
					delete_option( 'gcalls_crm_hs_prop_ok' );
					return array( 'ok' => true );
				case 'hs_test':
					return \GcallsCrm\HubSpot::test();
				case 'pii_scan':
					// Whole-database + effective-log proof: lead PII appears ONLY in gcalls_crm_leads; raw IP
					// and secrets appear nowhere. Hits are sanitised (source/type/count/prefix/marker).
					global $wpdb;
					$leads   = \GcallsCrm\Schema::table( 'leads' );
					$needles = array();
					foreach ( $wpdb->get_results( "SELECT full_name, email, phone, phone_display, company, message FROM {$leads}", ARRAY_A ) as $l ) {
						foreach ( $l as $col => $v ) {
							$v = mb_strtolower( trim( (string) $v ) );
							if ( mb_strlen( $v ) >= 6 ) {
								$type              = 'email' === $col ? 'email' : ( in_array( $col, array( 'phone', 'phone_display' ), true ) ? 'phone' : 'pii' );
								$needles[ $type . "\0" . $v ] = array( 'type' => $type, 'value' => $v );
							}
						}
					}
					$tokens = count( $needles );
					foreach ( array_filter( array_unique( array( (string) gcrmt( 'ip', '' ), '203.0.113.10', '198.51.100.7' ) ) ) as $x ) {
						$needles[] = array( 'type' => 'ip', 'value' => $x );
					}
					$needles[] = array( 'type' => 'secret', 'value' => 'SHOULD-NEVER-LEAK' );
					$scan      = gcrmt_scan( array_values( $needles ) );
					return array( 'tokens' => $tokens, 'tables' => $scan['tables'], 'sandbox' => $scan['sandbox'], 'log_sources' => $scan['log_sources'], 'log_rejected' => $scan['log_rejected'], 'hits' => $scan['hits'] );
				case 'pii_control':
					if ( ! gcrmt_sandbox() ) {
						return new WP_Error( 'not_sandbox', 'controls run only in the local Playground fixture', array( 'status' => 403 ) );
					}
					return gcrmt_control( (string) ( $p['case'] ?? '' ), (array) ( $p['markers'] ?? array() ) );
				case 'ctl_http_error':
					// Control D: a fake upstream error whose body carries the run marker. Nothing is stored or sent.
					if ( ! gcrmt_sandbox() ) {
						return new WP_Error( 'not_sandbox', 'controls run only in the local Playground fixture', array( 'status' => 403 ) );
					}
					$mk = gcrmt_markers( (array) ( $p['markers'] ?? array() ) );
					if ( ! $mk ) {
						return new WP_Error( 'bad_markers', 'bad markers', array( 'status' => 400 ) );
					}
					return new WP_Error( 'ctl_upstream_error', 'Upstream rejected contact ' . $mk['email'] . ' / ' . gcrmt_fmt_phone( $mk['phone'] ), array( 'status' => 502 ) );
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
					// An unpublished policy page, for the "draft page keeps the form closed" case.
					if ( ! get_page_by_path( 'chinh-sach-nhap' ) ) {
						wp_insert_post( array( 'post_type' => 'page', 'post_status' => 'draft', 'post_name' => 'chinh-sach-nhap', 'post_title' => 'TEST draft privacy' ) );
					}
					return array( 'ok' => true );
				case 'defaults':
					$def = \GcallsCrm\Settings::DEFAULTS;
					return array( 'flags' => array_filter( $def, static fn( $k ) => str_starts_with( $k, 'flag_' ), ARRAY_FILTER_USE_KEY ), 'privacy_url' => $def['privacy_url'] );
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
