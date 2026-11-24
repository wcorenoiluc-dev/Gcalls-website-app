<?php
namespace GcallsCrm;

defined( 'ABSPATH' ) || exit;

/**
 * Lark Base (Bitable) client for the `CRM - Website` table only.
 * Idempotency: create carries client_token = submission_uuid; before a create with
 * no stored record id we search by `Mã lead`; with a stored id we update.
 */
final class Lark {
	const PRIMARY = 'Mã lead';

	/** Field name => [Lark type, property]. 1 text, 2 number, 3 single select, 4 multi select, 5 datetime, 7 checkbox, 11 member, 15 url. */
	public static function schema(): array {
		$opts = static fn( array $names ) => array( 'options' => array_map( static fn( $n ) => array( 'name' => $n ), $names ) );
		return array(
			'Thời điểm đăng ký'        => array( 5, array( 'date_formatter' => 'yyyy/MM/dd HH:mm', 'auto_fill' => false ) ),
			'WordPress Lead ID'        => array( 1, null ),
			'Submission UUID'          => array( 1, null ),
			'Trạng thái xử lý'         => array( 3, $opts( array( 'Mới', 'Đang xử lý', 'Đã liên hệ', 'Hoàn tất', 'Nghi ngờ spam' ) ) ),
			'Người phụ trách'          => array( 11, array( 'multiple' => false ) ),
			'Ghi chú nội bộ'           => array( 1, null ),
			'Số lần đã đăng ký'        => array( 2, array( 'formatter' => '0' ) ),
			'Nghi ngờ spam'            => array( 7, null ),
			'Điểm spam'                => array( 2, array( 'formatter' => '0' ) ),
			'Lý do nghi ngờ'           => array( 1, null ),
			'Họ và tên'                => array( 1, null ),
			'Số điện thoại'            => array( 1, null ),
			'Email'                    => array( 1, null ),
			'Công ty'                  => array( 1, null ),
			'Chức vụ'                  => array( 1, null ),
			'Sản phẩm quan tâm'        => array( 4, $opts( array_values( Leads::products() ) ) ),
			'Nội dung cần tư vấn'      => array( 1, null ),
			'Đồng ý chính sách'        => array( 7, null ),
			'Thời điểm đồng ý'         => array( 5, array( 'date_formatter' => 'yyyy/MM/dd HH:mm', 'auto_fill' => false ) ),
			'Lead Source'              => array( 3, $opts( array( 'Facebook', 'LinkedIn', 'TikTok', 'Zalo', 'Google Ads', 'Google Organic', 'Email', 'Referral', 'Affiliate/Partner', 'Direct', 'Other/Unknown' ) ) ),
			'First Landing Page'       => array( 15, null ),
			'First Referrer'           => array( 15, null ),
			'First Source'             => array( 1, null ),
			'First Touch Time'         => array( 5, array( 'date_formatter' => 'yyyy/MM/dd HH:mm', 'auto_fill' => false ) ),
			'Form Page URL'            => array( 15, null ),
			'Form Page Title'          => array( 1, null ),
			'CTA ID'                   => array( 1, null ),
			'CTA Location'             => array( 1, null ),
			'Referrer URL'             => array( 15, null ),
			'UTM Source'               => array( 1, null ),
			'UTM Medium'               => array( 1, null ),
			'UTM Campaign'             => array( 1, null ),
			'UTM Content'              => array( 1, null ),
			'UTM Term'                 => array( 1, null ),
			'GCLID'                    => array( 1, null ),
			'FBCLID'                   => array( 1, null ),
			'Device Type'              => array( 3, $opts( array( 'desktop', 'mobile', 'tablet', 'unknown' ) ) ),
			'Email xác nhận'           => array( 3, $opts( array( 'pending', 'sent', 'failed', 'disabled' ) ) ),
			'Thời điểm gửi email'      => array( 5, array( 'date_formatter' => 'yyyy/MM/dd HH:mm', 'auto_fill' => false ) ),
			'Lark Sync Status'         => array( 3, $opts( array( 'synced', 'failed' ) ) ),
			'HubSpot Status'           => array( 3, $opts( array( 'not_synced', 'partial', 'complete', 'failed' ) ) ),
			'HubSpot Contact ID'       => array( 1, null ),
			'HubSpot Note ID'          => array( 1, null ),
			'Thời điểm đồng bộ HubSpot' => array( 5, array( 'date_formatter' => 'yyyy/MM/dd HH:mm', 'auto_fill' => false ) ),
			'Đã xóa PII WordPress'     => array( 7, null ),
			'Thời điểm xóa PII'        => array( 5, array( 'date_formatter' => 'yyyy/MM/dd HH:mm', 'auto_fill' => false ) ),
		);
	}

	public static function ready(): bool {
		return Secrets::has( 'lark_app_id' ) && Secrets::has( 'lark_app_secret' ) && '' !== (string) Settings::get( 'lark_app_token' ) && '' !== (string) Settings::get( 'lark_table_id' );
	}

	private static function base(): string {
		$d = (string) Settings::get( 'lark_domain' );
		return in_array( $d, array( 'https://open.larksuite.com', 'https://open.feishu.cn' ), true ) ? $d : 'https://open.larksuite.com';
	}

	/** @return array{ok:bool, status:int, body:array, error:string} */
	public static function request( string $method, string $path, ?array $body = null, bool $auth = true ): array {
		$headers = array( 'Content-Type' => 'application/json; charset=utf-8' );
		if ( $auth ) {
			$tok = self::token();
			if ( '' === $tok ) {
				return array( 'ok' => false, 'status' => 0, 'body' => array(), 'error' => 'lark_auth_failed' );
			}
			$headers['Authorization'] = 'Bearer ' . $tok;
		}
		$res = wp_remote_request( self::base() . $path, array( 'method' => $method, 'timeout' => 10, 'headers' => $headers, 'body' => null === $body ? null : wp_json_encode( $body ) ) );
		if ( is_wp_error( $res ) ) {
			return array( 'ok' => false, 'status' => 0, 'body' => array(), 'error' => 'lark_network_' . Audit::code( $res->get_error_code() ) );
		}
		$status = (int) wp_remote_retrieve_response_code( $res );
		$json   = json_decode( (string) wp_remote_retrieve_body( $res ), true );
		$json   = is_array( $json ) ? $json : array();
		$ok     = $status >= 200 && $status < 300 && 0 === (int) ( $json['code'] ?? -1 );
		return array( 'ok' => $ok, 'status' => $status, 'body' => $json, 'error' => $ok ? '' : 'lark_' . $status . '_' . (int) ( $json['code'] ?? 0 ) );
	}

	public static function token(): string {
		$cached = get_transient( 'gcalls_crm_lark_tat' );
		if ( is_string( $cached ) && '' !== $cached ) {
			return $cached;
		}
		if ( ! self::ready() ) {
			return '';
		}
		$r = self::request( 'POST', '/open-apis/auth/v3/tenant_access_token/internal', array( 'app_id' => Secrets::get( 'lark_app_id' ), 'app_secret' => Secrets::get( 'lark_app_secret' ) ), false );
		$t = (string) ( $r['body']['tenant_access_token'] ?? '' );
		if ( $r['ok'] && '' !== $t ) {
			set_transient( 'gcalls_crm_lark_tat', $t, max( 60, (int) ( $r['body']['expire'] ?? 7200 ) - 300 ) );
		}
		return $t;
	}

	private static function table_path( string $suffix = '' ): string {
		return '/open-apis/bitable/v1/apps/' . rawurlencode( (string) Settings::get( 'lark_app_token' ) ) . '/tables/' . rawurlencode( (string) Settings::get( 'lark_table_id' ) ) . $suffix;
	}

	/** Read-only connection test: token + list fields of the configured table. */
	public static function test(): array {
		delete_transient( 'gcalls_crm_lark_tat' );
		$r = self::request( 'GET', self::table_path( '/fields?page_size=100' ) );
		$names = array_map( static fn( $f ) => (string) ( $f['field_name'] ?? '' ), (array) ( $r['body']['data']['items'] ?? array() ) );
		return array( 'ok' => $r['ok'], 'error' => $r['error'], 'fields' => $names );
	}

	/**
	 * Provision the table: rename primary `Text` → `Mã lead`, add missing fields.
	 * Never deletes or retypes existing fields; never touches other tables.
	 * Returns the before-schema so the caller can keep it as evidence.
	 */
	public static function provision(): array {
		$r = self::request( 'GET', self::table_path( '/fields?page_size=100' ) );
		if ( ! $r['ok'] ) {
			return array( 'ok' => false, 'error' => $r['error'] );
		}
		$items  = (array) ( $r['body']['data']['items'] ?? array() );
		$before = array_map( static fn( $f ) => array( 'id' => $f['field_id'] ?? '', 'name' => $f['field_name'] ?? '', 'type' => $f['type'] ?? 0, 'primary' => ! empty( $f['is_primary'] ) ), $items );
		$names  = array_column( $before, 'name' );
		$log    = array();
		foreach ( $before as $f ) {
			if ( $f['primary'] && self::PRIMARY !== $f['name'] ) {
				$u     = self::request( 'PUT', self::table_path( '/fields/' . rawurlencode( $f['id'] ) ), array( 'field_name' => self::PRIMARY, 'type' => 1 ) );
				$log[] = 'rename_primary:' . ( $u['ok'] ? 'ok' : $u['error'] );
				$names[] = self::PRIMARY;
			}
		}
		foreach ( self::schema() as $name => $def ) {
			if ( in_array( $name, $names, true ) ) {
				continue;
			}
			$body = array( 'field_name' => $name, 'type' => $def[0] );
			if ( null !== $def[1] ) {
				$body['property'] = $def[1];
			}
			$c     = self::request( 'POST', self::table_path( '/fields' ), $body );
			$log[] = $name . ':' . ( $c['ok'] ? 'ok' : $c['error'] );
		}
		$fails = array_filter( $log, static fn( $l ) => ! str_ends_with( $l, ':ok' ) );
		return array( 'ok' => ! $fails, 'before' => $before, 'log' => $log );
	}

	private static function ms( ?string $mysql ): ?int {
		return $mysql ? strtotime( $mysql . ' UTC' ) * 1000 : null;
	}

	private static function link( ?string $url ): ?array {
		return $url ? array( 'link' => $url, 'text' => $url ) : null;
	}

	public static function fields( array $l ): array {
		$purged = 'purged' === $l['local_pii_status'];
		$status = array( 'new' => 'Mới', 'in_progress' => 'Đang xử lý', 'contacted' => 'Đã liên hệ', 'done' => 'Hoàn tất' );
		$f      = array(
			self::PRIMARY              => (string) $l['lead_code'],
			'Thời điểm đăng ký'        => self::ms( $l['created_at'] ),
			'WordPress Lead ID'        => (string) $l['id'],
			'Submission UUID'          => (string) $l['submission_uuid'],
			'Trạng thái xử lý'         => $l['suspected_spam'] && 'new' === $l['processing_status'] ? 'Nghi ngờ spam' : ( $status[ $l['processing_status'] ] ?? 'Mới' ),
			'Số lần đã đăng ký'        => (int) $l['repeat_count'],
			'Nghi ngờ spam'            => (bool) $l['suspected_spam'],
			'Điểm spam'                => (int) $l['spam_score'],
			'Lý do nghi ngờ'           => trim( (string) $l['spam_reasons'] . ( (int) $l['repeat_count'] > 0 ? ' | Khách đã từng đăng ký' : '' ), ' |' ),
			'Email xác nhận'           => (string) $l['customer_email_status'],
			'Thời điểm gửi email'      => self::ms( $l['customer_email_sent_at'] ),
			'Lark Sync Status'         => 'synced',
			'HubSpot Status'           => (string) $l['hubspot_sync_status'],
			'HubSpot Contact ID'       => (string) $l['hubspot_contact_id'],
			'HubSpot Note ID'          => (string) $l['hubspot_note_id'],
			'Thời điểm đồng bộ HubSpot' => self::ms( $l['hubspot_synced_at'] ),
			'Đã xóa PII WordPress'     => $purged,
			'Thời điểm xóa PII'        => self::ms( $l['pii_deleted_at'] ),
			'Lead Source'              => (string) $l['lead_source'],
			'Device Type'              => (string) ( $l['device_type'] ?: 'unknown' ),
			'CTA ID'                   => (string) $l['cta_id'],
			'CTA Location'             => (string) $l['cta_location'],
			'Đồng ý chính sách'        => (bool) $l['consent'],
			'Thời điểm đồng ý'         => self::ms( $l['consent_at'] ),
		);
		// After a WordPress purge, Lark keeps its own copy: never send blanks over it.
		if ( ! $purged ) {
			$labels = array();
			foreach ( array_filter( explode( ',', (string) $l['interested_products'] ) ) as $k ) {
				$labels[] = Leads::products()[ $k ] ?? $k;
			}
			$f += array(
				'Họ và tên'           => (string) $l['full_name'],
				'Số điện thoại'       => (string) $l['phone_display'],
				'Email'               => (string) $l['email'],
				'Công ty'             => (string) $l['company'],
				'Chức vụ'             => (string) $l['job_title'],
				'Sản phẩm quan tâm'   => $labels,
				'Nội dung cần tư vấn' => (string) $l['message'],
				'First Landing Page'  => self::link( $l['first_landing_page'] ),
				'First Referrer'      => self::link( $l['first_referrer'] ),
				'First Source'        => (string) $l['first_source'],
				'First Touch Time'    => self::ms( $l['first_touch_at'] ),
				'Form Page URL'       => self::link( $l['form_page_url'] ),
				'Form Page Title'     => (string) $l['form_page_title'],
				'Referrer URL'        => self::link( $l['referrer_url'] ),
				'UTM Source'          => (string) $l['utm_source'],
				'UTM Medium'          => (string) $l['utm_medium'],
				'UTM Campaign'        => (string) $l['utm_campaign'],
				'UTM Content'         => (string) $l['utm_content'],
				'UTM Term'            => (string) $l['utm_term'],
				'GCLID'               => (string) $l['gclid'],
				'FBCLID'              => (string) $l['fbclid'],
			);
		}
		return array_filter( $f, static fn( $v ) => null !== $v && '' !== $v && array() !== $v );
	}

	public static function find_by_code( string $code ): array {
		$r = self::request( 'POST', self::table_path( '/records/search?page_size=2' ), array( 'filter' => array( 'conjunction' => 'and', 'conditions' => array( array( 'field_name' => self::PRIMARY, 'operator' => 'is', 'value' => array( $code ) ) ) ), 'field_names' => array( self::PRIMARY ) ) );
		if ( ! $r['ok'] ) {
			return array( 'ok' => false, 'error' => $r['error'], 'id' => '' );
		}
		return array( 'ok' => true, 'error' => '', 'id' => (string) ( $r['body']['data']['items'][0]['record_id'] ?? '' ) );
	}

	public static function sync_lead( int $lead_id ): array {
		$l = Leads::get( $lead_id );
		if ( ! $l ) {
			return array( 'ok' => false, 'error' => 'lead_missing' );
		}
		if ( ! Settings::on( 'lark' ) || ! self::ready() ) {
			Leads::patch( $lead_id, array( 'lark_sync_status' => 'disabled' ) );
			return array( 'ok' => true, 'error' => '' ); // Not an error: owner has not enabled Lark yet.
		}
		$id = (string) $l['lark_record_id'];
		if ( '' === $id ) {
			$found = self::find_by_code( (string) $l['lead_code'] );
			if ( ! $found['ok'] ) {
				return self::fail( $lead_id, $found['error'] );
			}
			$id = $found['id'];
		}
		$fields = self::fields( $l );
		if ( '' !== $id ) {
			$r = self::request( 'PUT', self::table_path( '/records/' . rawurlencode( $id ) ), array( 'fields' => $fields ) );
		} else {
			$r  = self::request( 'POST', self::table_path( '/records?client_token=' . rawurlencode( (string) $l['submission_uuid'] ) ), array( 'fields' => $fields ) );
			$id = (string) ( $r['body']['data']['record']['record_id'] ?? '' );
		}
		if ( ! $r['ok'] || '' === $id ) {
			return self::fail( $lead_id, $r['error'] ?: 'lark_no_record_id' );
		}
		$first = '' === (string) $l['lark_record_id'];
		Leads::patch( $lead_id, array( 'lark_record_id' => $id, 'lark_sync_status' => 'synced', 'lark_synced_at' => current_time( 'mysql', true ), 'lark_error_code' => null ) );
		Audit::event( $lead_id, 'lark_synced', $first ? 'created' : 'updated' );
		if ( $first && Settings::on( 'lark_notify' ) ) {
			Jobs::enqueue( $lead_id, 'notify' );
		}
		return array( 'ok' => true, 'error' => '' );
	}

	private static function fail( int $lead_id, string $error ): array {
		Leads::patch( $lead_id, array( 'lark_sync_status' => 'failed', 'lark_error_code' => Audit::code( $error ) ) );
		Audit::event( $lead_id, 'lark_failed', $error );
		return array( 'ok' => false, 'error' => $error );
	}

	public static function notify_status(): string {
		if ( ! Settings::on( 'lark_notify' ) ) {
			return 'DISABLED';
		}
		return self::webhook_valid( Secrets::get( 'lark_bot_webhook' ) ) ? 'ENABLED' : 'DISABLED_PENDING_BOT';
	}

	/** Only a custom-bot hook URL is accepted — a group join link is rejected. */
	public static function webhook_valid( string $url ): bool {
		return 1 === preg_match( '#^https://open\.(larksuite\.com|feishu\.cn)/open-apis/bot/v2/hook/[A-Za-z0-9\-]+$#', $url );
	}

	/** Group message without full email/phone. */
	public static function notify( int $lead_id ): array {
		$l   = Leads::get( $lead_id );
		$url = Secrets::get( 'lark_bot_webhook' );
		if ( ! $l || 'ENABLED' !== self::notify_status() ) {
			return array( 'ok' => true, 'error' => '' );
		}
		$text = "🔔 Có đăng ký tư vấn Gcalls mới\n\nMã lead: {$l['lead_code']}\nKhách hàng: {$l['full_name']}\nSản phẩm quan tâm: " . ( Leads::product_labels( (string) $l['interested_products'] ) ?: '—' )
			. "\nNguồn: {$l['lead_source']} / " . ( $l['utm_campaign'] ?: '—' ) . "\nTrang đăng ký: " . ( $l['form_page_title'] ?: '—' )
			. "\nThời gian: " . get_date_from_gmt( $l['created_at'], 'd/m/Y H:i' ) . "\nTrạng thái: " . ( $l['suspected_spam'] ? 'Nghi ngờ spam' : 'Mới' ) . "\n\nMở hồ sơ trong Gcalls CRM.";
		$body = array( 'msg_type' => 'text', 'content' => array( 'text' => $text ) );
		$sec  = Secrets::get( 'lark_bot_secret' );
		if ( '' !== $sec ) {
			$ts             = (string) time();
			$body['timestamp'] = $ts;
			$body['sign']   = base64_encode( hash_hmac( 'sha256', '', $ts . "\n" . $sec, true ) );
		}
		$res  = wp_remote_post( $url, array( 'timeout' => 8, 'headers' => array( 'Content-Type' => 'application/json' ), 'body' => wp_json_encode( $body ) ) );
		$json = is_wp_error( $res ) ? array() : (array) json_decode( (string) wp_remote_retrieve_body( $res ), true );
		$ok   = ! is_wp_error( $res ) && 200 === (int) wp_remote_retrieve_response_code( $res ) && 0 === (int) ( $json['code'] ?? $json['StatusCode'] ?? -1 );
		Audit::event( $lead_id, $ok ? 'lark_notified' : 'lark_notify_failed', $ok ? '' : 'code=' . (int) ( $json['code'] ?? 0 ) );
		return array( 'ok' => $ok, 'error' => $ok ? '' : 'notify_failed' );
	}
}
