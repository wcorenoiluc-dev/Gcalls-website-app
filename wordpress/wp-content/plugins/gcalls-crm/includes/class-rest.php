<?php
namespace GcallsCrm;

defined( 'ABSPATH' ) || exit;

/**
 * POST /wp-json/gcalls-crm/v1/leads — the only public route. No listing route exists;
 * the admin health route requires manage_gcalls_settings and returns no secrets/PII.
 */
final class Rest {
	const NS             = 'gcalls-crm/v1';
	const MAX_BODY_BYTES = 12288;

	public static function init(): void {
		add_action( 'rest_api_init', array( self::class, 'routes' ) );
	}

	public static function routes(): void {
		register_rest_route(
			self::NS,
			'/leads',
			array(
				'methods'             => 'POST',
				'callback'            => array( self::class, 'submit' ),
				'permission_callback' => '__return_true', // Public form; checks are inside (flag, origin, validation).
			)
		);
		register_rest_route(
			self::NS,
			'/health',
			array(
				'methods'             => 'GET',
				'callback'            => array( self::class, 'health' ),
				'permission_callback' => static fn() => current_user_can( 'manage_gcalls_settings' ),
			)
		);
	}

	public static function form_available(): string {
		if ( ! Settings::on( 'public_form' ) ) {
			return 'form_disabled';
		}
		if ( ! self::privacy_ready() ) {
			return 'privacy_policy_missing';
		}
		return '';
	}

	/** Consent link must resolve to a published page, else the public form stays off. */
	public static function privacy_ready(): bool {
		$path = (string) Settings::get( 'privacy_url' );
		$page = '' === $path ? null : get_page_by_path( trim( (string) wp_parse_url( $path, PHP_URL_PATH ), '/' ) );
		return $page instanceof \WP_Post && 'publish' === $page->post_status;
	}

	public static function same_origin(): bool {
		$allowed = array_filter( array_map( 'strtolower', array_merge( array( (string) wp_parse_url( home_url(), PHP_URL_HOST ) ), preg_split( '/[\s,]+/', (string) Settings::get( 'allowed_origins' ) ) ?: array() ) ) );
		$origin  = isset( $_SERVER['HTTP_ORIGIN'] ) ? wp_parse_url( sanitize_text_field( wp_unslash( (string) $_SERVER['HTTP_ORIGIN'] ) ), PHP_URL_HOST ) : null;
		if ( is_string( $origin ) && '' !== $origin ) {
			return in_array( strtolower( $origin ), $allowed, true );
		}
		$ref = isset( $_SERVER['HTTP_REFERER'] ) ? wp_parse_url( sanitize_text_field( wp_unslash( (string) $_SERVER['HTTP_REFERER'] ) ), PHP_URL_HOST ) : null;
		return is_string( $ref ) && in_array( strtolower( $ref ), $allowed, true );
	}

	/** HMAC of the IP (dedicated salt), 10-minute bucket. The raw IP is never stored. */
	public static function count_requester(): int {
		global $wpdb;
		$ip = isset( $_SERVER['REMOTE_ADDR'] ) ? (string) $_SERVER['REMOTE_ADDR'] : '';
		$ip = (string) apply_filters( 'gcalls_crm_requester_ip', $ip );
		if ( false === filter_var( $ip, FILTER_VALIDATE_IP ) ) {
			return 0;
		}
		$salt = get_option( 'gcalls_crm_rate_salt' );
		if ( ! is_string( $salt ) || strlen( $salt ) < 32 ) {
			$salt = wp_generate_password( 64, true, true );
			update_option( 'gcalls_crm_rate_salt', $salt, false );
		}
		$bucket = hash_hmac( 'sha256', $ip . '|' . (int) floor( time() / 600 ), $salt );
		$t      = Schema::table( 'rate' );
		$wpdb->query( $wpdb->prepare( "INSERT INTO {$t} (bucket, hits, expires_at) VALUES (%s, 1, %s) ON DUPLICATE KEY UPDATE hits = hits + 1", $bucket, gmdate( 'Y-m-d H:i:s', time() + 1200 ) ) );
		return (int) $wpdb->get_var( $wpdb->prepare( "SELECT hits FROM {$t} WHERE bucket = %s", $bucket ) ) - 1;
	}

	private static function error( string $code, int $status, array $fields = array() ): \WP_REST_Response {
		$r = new \WP_REST_Response( array( 'ok' => false, 'code' => $code, 'fields' => (object) $fields ), $status );
		$r->header( 'Cache-Control', 'no-store' );
		return $r;
	}

	public static function submit( \WP_REST_Request $req ): \WP_REST_Response {
		$blocked = self::form_available();
		if ( '' !== $blocked ) {
			return self::error( $blocked, 503 );
		}
		if ( ! self::same_origin() ) {
			return self::error( 'bad_origin', 403 );
		}
		if ( strlen( (string) $req->get_body() ) > self::MAX_BODY_BYTES ) {
			return self::error( 'too_large', 413 );
		}
		$data = $req->get_json_params();
		if ( ! is_array( $data ) ) {
			return self::error( 'bad_json', 400 );
		}

		list( $lead, $errors ) = Leads::parse( $data );
		if ( $errors ) {
			return self::error( 'validation', 400, $errors );
		}

		// Replay of the same submission: same answer, no new work.
		$existing = Leads::by_submission( $lead['submission_uuid'] );
		if ( $existing ) {
			return self::ok( $existing, true );
		}

		$spam                     = Leads::score( $lead, self::count_requester() );
		list( $saved, $created ) = Leads::insert( $lead, $spam );
		if ( ! $saved ) {
			return self::error( 'storage_failed', 500 );
		}
		if ( ! $created ) {
			return self::ok( $saved, true );
		}

		// Lead is committed. Nothing below may turn this into a failure for the visitor.
		$id = (int) $saved['id'];
		try {
			if ( Settings::on( 'email' ) ) {
				Mailer::confirm( $id );
			}
		} catch ( \Throwable $e ) {
			Leads::patch( $id, array( 'customer_email_status' => 'failed', 'customer_email_error_code' => 'exception' ) );
		}
		if ( Settings::on( 'lark' ) ) {
			Jobs::enqueue( $id, 'lark' );
			add_action( 'shutdown', static function () use ( $id ) {
				if ( function_exists( 'fastcgi_finish_request' ) ) {
					fastcgi_finish_request();
				}
				try {
					Jobs::run( $id, 'lark' );
				} catch ( \Throwable $e ) { // phpcs:ignore Generic.CodeAnalysis.EmptyStatement
				}
			} );
		}
		return self::ok( $saved, false );
	}

	private static function ok( array $lead, bool $replay ): \WP_REST_Response {
		$r = new \WP_REST_Response(
			array(
				'ok'        => true,
				'replay'    => $replay,
				'lead_code' => (string) $lead['lead_code'],
				'redirect'  => home_url( '/cam-on-dang-ky/' ),
			),
			$replay ? 200 : 201
		);
		$r->header( 'Cache-Control', 'no-store' );
		return $r;
	}

	public static function health(): \WP_REST_Response {
		return new \WP_REST_Response( Admin::health() );
	}
}
