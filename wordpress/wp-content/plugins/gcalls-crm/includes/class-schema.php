<?php
namespace GcallsCrm;

defined( 'ABSPATH' ) || exit;

/** Custom tables (dynamic prefix), capabilities, activation. PII never goes to posts/postmeta. */
final class Schema {
	const DB_VERSION = '4';

	const CAPS = array(
		'view_gcalls_crm',
		'manage_gcalls_crm',
		'sync_gcalls_lark',
		'sync_gcalls_hubspot',
		'delete_gcalls_pii',
		'manage_gcalls_settings',
	);

	public static function table( string $name ): string {
		global $wpdb;
		return $wpdb->prefix . 'gcalls_crm_' . $name;
	}

	public static function activate(): void {
		self::install();
		$admin = get_role( 'administrator' );
		if ( $admin ) {
			foreach ( self::CAPS as $cap ) {
				$admin->add_cap( $cap );
			}
		}
		Jobs::schedule();
	}

	public static function maybe_upgrade(): void {
		if ( get_option( 'gcalls_crm_db_version' ) !== self::DB_VERSION ) {
			self::install();
		}
	}

	/**
	 * Add the dedupe columns and give every pre-existing row a slot of its own
	 * BEFORE dbDelta tries to put a UNIQUE key on (dedupe_key, dedupe_slot).
	 *
	 * Old rows all have dedupe_key '' and would collide on slot 0, and dbDelta
	 * does not report the failed index — the table would silently keep working
	 * without the key the 10-minute rule depends on. Using the row id as the
	 * slot keeps them distinct and keeps them out of every future window, since
	 * a real window always carries a non-empty dedupe_key.
	 */
	private static function prepare_dedupe_columns(): void {
		global $wpdb;
		$t = self::table( 'leads' );
		// phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared -- table name from prefix.
		if ( (string) $wpdb->get_var( $wpdb->prepare( 'SHOW TABLES LIKE %s', $t ) ) !== $t ) {
			return; // fresh install: dbDelta creates the table complete.
		}
		// phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared
		$cols = $wpdb->get_col( "SHOW COLUMNS FROM {$t}" );
		if ( in_array( 'dedupe_key', (array) $cols, true ) ) {
			return;
		}
		// phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared
		$wpdb->query( "ALTER TABLE {$t}
			ADD COLUMN dedupe_key char(64) NOT NULL DEFAULT '',
			ADD COLUMN dedupe_slot int(10) unsigned NOT NULL DEFAULT 0,
			ADD COLUMN submission_count int(10) unsigned NOT NULL DEFAULT 1,
			ADD COLUMN last_submission_at datetime NULL" );
		// phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared
		$wpdb->query( "UPDATE {$t} SET dedupe_slot = id WHERE dedupe_key = ''" );
	}

	/**
	 * NOTE on the SQL below: dbDelta parses it line by line and does not
	 * understand SQL comments, so nothing in that string may be commented.
	 *
	 * The key that matters is UNIQUE KEY dedupe_window (dedupe_key, dedupe_slot).
	 * The whole concurrency story of the 10-minute rule rests on it: two
	 * simultaneous submissions of the same identity and product compute the same
	 * pair, the database lets exactly one INSERT through, and the loser counts
	 * itself against the winner instead of inserting. Without the UNIQUE a
	 * read-then-write check races and quietly produces two rows.
	 */
	public static function install(): void {
		global $wpdb;
		require_once ABSPATH . 'wp-admin/includes/upgrade.php';
		self::prepare_dedupe_columns();
		$c     = $wpdb->get_charset_collate();
		$leads = self::table( 'leads' );
		$ev    = self::table( 'events' );
		$jobs  = self::table( 'jobs' );
		$audit = self::table( 'audit' );
		$rate  = self::table( 'rate' );
		$subs  = self::table( 'submissions' );

		dbDelta(
			"CREATE TABLE {$leads} (
  id bigint(20) unsigned NOT NULL AUTO_INCREMENT,
  lead_uuid char(36) NOT NULL,
  lead_code varchar(20) NOT NULL DEFAULT '',
  submission_uuid char(36) NOT NULL,
  dedupe_key char(64) NOT NULL DEFAULT '',
  dedupe_slot int(10) unsigned NOT NULL DEFAULT 0,
  submission_count int(10) unsigned NOT NULL DEFAULT 1,
  last_submission_at datetime NULL,
  created_at datetime NOT NULL,
  updated_at datetime NOT NULL,
  full_name varchar(120) NULL,
  phone varchar(32) NULL,
  phone_display varchar(40) NULL,
  email varchar(254) NULL,
  email_hash char(64) NULL,
  phone_hash char(64) NULL,
  company varchar(160) NULL,
  job_title varchar(120) NULL,
  interested_products varchar(400) NULL,
  message text NULL,
  consent tinyint(1) NOT NULL DEFAULT 0,
  consent_at datetime NULL,
  first_landing_page varchar(500) NULL,
  first_referrer varchar(500) NULL,
  first_source varchar(60) NULL,
  first_touch_at datetime NULL,
  first_utm text NULL,
  form_page_url varchar(500) NULL,
  form_page_title varchar(200) NULL,
  cta_id varchar(120) NULL,
  cta_location varchar(120) NULL,
  referrer_url varchar(500) NULL,
  utm_source varchar(200) NULL,
  utm_medium varchar(200) NULL,
  utm_campaign varchar(200) NULL,
  utm_content varchar(200) NULL,
  utm_term varchar(200) NULL,
  gclid varchar(200) NULL,
  fbclid varchar(200) NULL,
  device_type varchar(20) NULL,
  lead_source varchar(40) NOT NULL DEFAULT 'Other/Unknown',
  repeat_count int(10) unsigned NOT NULL DEFAULT 0,
  suspected_spam tinyint(1) NOT NULL DEFAULT 0,
  spam_score smallint(5) unsigned NOT NULL DEFAULT 0,
  spam_reasons varchar(400) NOT NULL DEFAULT '',
  honeypot_triggered tinyint(1) NOT NULL DEFAULT 0,
  rapid_submission tinyint(1) NOT NULL DEFAULT 0,
  invalid_pattern tinyint(1) NOT NULL DEFAULT 0,
  processing_status varchar(20) NOT NULL DEFAULT 'new',
  assigned_user_id bigint(20) unsigned NULL,
  internal_note text NULL,
  customer_email_status varchar(20) NOT NULL DEFAULT 'pending',
  customer_email_sent_at datetime NULL,
  customer_email_error_code varchar(60) NULL,
  lark_sync_status varchar(20) NOT NULL DEFAULT 'pending',
  lark_record_id varchar(64) NULL,
  lark_synced_at datetime NULL,
  lark_error_code varchar(60) NULL,
  hubspot_sync_status varchar(20) NOT NULL DEFAULT 'not_synced',
  hubspot_spam_confirmed tinyint(1) NOT NULL DEFAULT 0,
  hubspot_contact_id varchar(40) NULL,
  hubspot_note_id varchar(40) NULL,
  hubspot_synced_at datetime NULL,
  hubspot_error_code varchar(60) NULL,
  local_pii_status varchar(20) NOT NULL DEFAULT 'present',
  trashed_at datetime NULL,
  pii_deleted_at datetime NULL,
  pii_deleted_by bigint(20) unsigned NULL,
  audit_hash char(64) NULL,
  PRIMARY KEY  (id),
  UNIQUE KEY submission_uuid (submission_uuid),
  UNIQUE KEY dedupe_window (dedupe_key,dedupe_slot),
  UNIQUE KEY lead_uuid (lead_uuid),
  UNIQUE KEY lead_code (lead_code),
  KEY created_at (created_at),
  KEY email_hash (email_hash),
  KEY phone_hash (phone_hash),
  KEY lark_sync_status (lark_sync_status),
  KEY hubspot_sync_status (hubspot_sync_status),
  KEY processing_status (processing_status)
) {$c};
CREATE TABLE {$subs} (
  submission_uuid char(36) NOT NULL,
  lead_id bigint(20) unsigned NOT NULL DEFAULT 0,
  created_at datetime NOT NULL,
  PRIMARY KEY  (submission_uuid),
  KEY created_at (created_at)
) {$c};
CREATE TABLE {$ev} (
  id bigint(20) unsigned NOT NULL AUTO_INCREMENT,
  lead_id bigint(20) unsigned NOT NULL,
  created_at datetime NOT NULL,
  event varchar(60) NOT NULL,
  detail varchar(400) NOT NULL DEFAULT '',
  PRIMARY KEY  (id),
  KEY lead_id (lead_id)
) {$c};
CREATE TABLE {$jobs} (
  id bigint(20) unsigned NOT NULL AUTO_INCREMENT,
  lead_id bigint(20) unsigned NOT NULL,
  kind varchar(20) NOT NULL,
  status varchar(20) NOT NULL DEFAULT 'queued',
  attempts smallint(5) unsigned NOT NULL DEFAULT 0,
  run_after datetime NOT NULL,
  locked_until datetime NULL,
  last_error varchar(60) NULL,
  created_at datetime NOT NULL,
  updated_at datetime NOT NULL,
  PRIMARY KEY  (id),
  UNIQUE KEY lead_kind (lead_id,kind),
  KEY due (status,run_after)
) {$c};
CREATE TABLE {$audit} (
  id bigint(20) unsigned NOT NULL AUTO_INCREMENT,
  created_at datetime NOT NULL,
  user_id bigint(20) unsigned NOT NULL DEFAULT 0,
  action varchar(60) NOT NULL,
  lead_uuid char(36) NULL,
  detail varchar(400) NOT NULL DEFAULT '',
  PRIMARY KEY  (id),
  KEY action (action),
  KEY lead_uuid (lead_uuid)
) {$c};
CREATE TABLE {$rate} (
  bucket char(64) NOT NULL,
  hits int(10) unsigned NOT NULL DEFAULT 0,
  expires_at datetime NOT NULL,
  PRIMARY KEY  (bucket),
  KEY expires_at (expires_at)
) {$c};"
		);
		update_option( 'gcalls_crm_db_version', self::DB_VERSION, false );
	}
}
