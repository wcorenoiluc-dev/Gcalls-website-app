<?php
namespace GcallsCrm;

defined( 'ABSPATH' ) || exit;

/** PII-free audit log + per-lead event timeline. Every detail string passes through redact(). */
final class Audit {
	public static function log( string $action, ?string $lead_uuid = null, string $detail = '' ): void {
		global $wpdb;
		$wpdb->insert(
			Schema::table( 'audit' ),
			array(
				'created_at' => current_time( 'mysql', true ),
				'user_id'    => get_current_user_id(),
				'action'     => substr( $action, 0, 60 ),
				'lead_uuid'  => $lead_uuid,
				'detail'     => self::redact( $detail ),
			),
			array( '%s', '%d', '%s', '%s', '%s' )
		);
	}

	public static function event( int $lead_id, string $event, string $detail = '' ): void {
		global $wpdb;
		$wpdb->insert(
			Schema::table( 'events' ),
			array(
				'lead_id'    => $lead_id,
				'created_at' => current_time( 'mysql', true ),
				'event'      => substr( $event, 0, 60 ),
				'detail'     => self::redact( $detail ),
			),
			array( '%d', '%s', '%s', '%s' )
		);
	}

	/** Strip anything that looks like an email, phone, bearer token or long secret. */
	public static function redact( string $s ): string {
		$s = (string) preg_replace( '/[^\s@]+@[^\s@]+/', '[email]', $s );
		$s = (string) preg_replace( '/\+?\d[\d\s.\-]{7,}\d/', '[phone]', $s );
		$s = (string) preg_replace( '/(bearer|token|secret|password|key)\s*[:=]?\s*\S+/i', '$1=[redacted]', $s );
		$s = (string) preg_replace( '/\b[A-Za-z0-9_\-]{32,}\b/', '[redacted]', $s );
		$s = str_replace( array( "\r", "\n" ), ' ', $s );
		return mb_substr( $s, 0, 400 );
	}

	/** Error codes stored on leads: a short machine slug only. */
	public static function code( string $raw ): string {
		$c = strtolower( (string) preg_replace( '/[^A-Za-z0-9_]+/', '_', $raw ) );
		return substr( trim( $c, '_' ), 0, 60 );
	}
}
