<?php
namespace GcallsCrm;

defined( 'ABSPATH' ) || exit;

/**
 * Durable job queue (one row per lead+kind). Claiming is an atomic UPDATE, so two
 * runners never process the same job. Bounded exponential backoff, never infinite.
 */
final class Jobs {
	const HOOK         = 'gcalls_crm_run_jobs';
	const MAX_ATTEMPTS = 6;
	const LOCK_SECONDS = 120;

	public static function init(): void {
		if ( Settings::storage_only() ) {
			// No background work at all: no Lark/notify jobs exist, and no cron event is kept.
			add_action( 'init', array( self::class, 'unschedule' ) );
			return;
		}
		add_filter( 'cron_schedules', static function ( $s ) {
			$s['gcalls_crm_minute'] = array( 'interval' => 60, 'display' => 'Gcalls CRM every minute' );
			return $s;
		} );
		add_action( self::HOOK, array( self::class, 'run_due' ) );
		add_action( 'init', array( self::class, 'schedule' ) );
	}

	public static function schedule(): void {
		if ( Settings::storage_only() ) {
			return;
		}
		if ( ! wp_next_scheduled( self::HOOK ) ) {
			wp_schedule_event( time() + 60, 'gcalls_crm_minute', self::HOOK );
		}
	}

	public static function unschedule(): void {
		wp_clear_scheduled_hook( self::HOOK );
	}

	public static function enqueue( int $lead_id, string $kind ): void {
		global $wpdb;
		$t   = Schema::table( 'jobs' );
		$now = current_time( 'mysql', true );
		$wpdb->query( $wpdb->prepare( "INSERT IGNORE INTO {$t} (lead_id, kind, status, attempts, run_after, created_at, updated_at) VALUES (%d, %s, 'queued', 0, %s, %s, %s)", $lead_id, $kind, $now, $now, $now ) );
		if ( 0 === (int) $wpdb->rows_affected ) {
			// Existing job (manual retry): re-arm unless it is running right now.
			$wpdb->query( $wpdb->prepare( "UPDATE {$t} SET status = 'queued', attempts = 0, run_after = %s, updated_at = %s WHERE lead_id = %d AND kind = %s AND status <> 'done' AND (locked_until IS NULL OR locked_until < %s)", $now, $now, $lead_id, $kind, $now ) );
		}
	}

	/** Force re-run of a job that already completed (e.g. Lark update after status change). */
	public static function rearm( int $lead_id, string $kind ): void {
		global $wpdb;
		$t   = Schema::table( 'jobs' );
		$now = current_time( 'mysql', true );
		self::enqueue( $lead_id, $kind );
		$wpdb->query( $wpdb->prepare( "UPDATE {$t} SET status = 'queued', attempts = 0, run_after = %s WHERE lead_id = %d AND kind = %s AND status = 'done'", $now, $lead_id, $kind ) );
	}

	public static function claim( int $lead_id, string $kind ): bool {
		global $wpdb;
		$t     = Schema::table( 'jobs' );
		$now   = current_time( 'mysql', true );
		$until = gmdate( 'Y-m-d H:i:s', time() + self::LOCK_SECONDS );
		$wpdb->query( $wpdb->prepare( "UPDATE {$t} SET locked_until = %s, attempts = attempts + 1, updated_at = %s WHERE lead_id = %d AND kind = %s AND status IN ('queued','retry') AND run_after <= %s AND (locked_until IS NULL OR locked_until < %s)", $until, $now, $lead_id, $kind, $now, $now ) );
		return 1 === (int) $wpdb->rows_affected;
	}

	public static function finish( int $lead_id, string $kind, bool $ok, string $error = '' ): void {
		global $wpdb;
		$t   = Schema::table( 'jobs' );
		$job = $wpdb->get_row( $wpdb->prepare( "SELECT * FROM {$t} WHERE lead_id = %d AND kind = %s", $lead_id, $kind ), ARRAY_A );
		if ( ! $job ) {
			return;
		}
		if ( $ok ) {
			$status = 'done';
			$after  = current_time( 'mysql', true );
		} elseif ( (int) $job['attempts'] >= self::MAX_ATTEMPTS ) {
			$status = 'failed';
			$after  = current_time( 'mysql', true );
		} else {
			$status = 'retry';
			$after  = gmdate( 'Y-m-d H:i:s', time() + min( 3600, 60 * ( 2 ** ( (int) $job['attempts'] - 1 ) ) ) );
		}
		$wpdb->update( $t, array( 'status' => $status, 'run_after' => $after, 'locked_until' => null, 'last_error' => $ok ? null : Audit::code( $error ), 'updated_at' => current_time( 'mysql', true ) ), array( 'id' => (int) $job['id'] ) );
	}

	public static function run_due( int $limit = 10 ): int {
		global $wpdb;
		$t    = Schema::table( 'jobs' );
		$now  = current_time( 'mysql', true );
		$rows = $wpdb->get_results( $wpdb->prepare( "SELECT lead_id, kind FROM {$t} WHERE kind IN ('lark','notify') AND status IN ('queued','retry') AND run_after <= %s AND (locked_until IS NULL OR locked_until < %s) ORDER BY run_after ASC LIMIT %d", $now, $now, $limit ), ARRAY_A );
		$n    = 0;
		foreach ( $rows as $r ) {
			$n += self::run( (int) $r['lead_id'], $r['kind'] ) ? 1 : 0;
		}
		self::cleanup_rate();
		return $n;
	}

	public static function run( int $lead_id, string $kind ): bool {
		if ( ! self::claim( $lead_id, $kind ) ) {
			return false;
		}
		try {
			switch ( $kind ) {
				case 'lark':
					$res = Lark::sync_lead( $lead_id );
					break;
				case 'notify':
					$res = Lark::notify( $lead_id );
					break;
				default:
					$res = array( 'ok' => false, 'error' => 'unknown_kind' );
			}
		} catch ( \Throwable $e ) {
			$res = array( 'ok' => false, 'error' => 'exception' );
		}
		self::finish( $lead_id, $kind, (bool) $res['ok'], (string) ( $res['error'] ?? '' ) );
		return true;
	}

	/** Rate-limit buckets carry only HMACs and expire after minutes. */
	public static function cleanup_rate(): void {
		global $wpdb;
		$wpdb->query( $wpdb->prepare( 'DELETE FROM ' . Schema::table( 'rate' ) . ' WHERE expires_at < %s', current_time( 'mysql', true ) ) );
	}
}
