<?php
namespace GcallsCrm;

defined( 'ABSPATH' ) || exit;

/**
 * Manual HubSpot sync via CRM v3 objects API with a bearer token (HubSpot service
 * key; no legacy private-app or Forms API dependency).
 * Contact: one per email, found by id/email search; an existing contact keeps its
 * firstname/lastname/phone/company/jobtitle (only empty ones are filled) and always
 * gets gcalls_full_name.
 * Note: one per lead, found again by its lead code before any create, so a retry
 * never duplicates it. `complete` only after the note is read back associated to the contact.
 */
final class HubSpot {
	const API = 'https://api.hubapi.com';

	public static function ready(): bool {
		return Secrets::has( 'hubspot_token' );
	}

	public static function request( string $method, string $path, ?array $body = null ): array {
		$res = wp_remote_request(
			self::API . $path,
			array(
				'method'  => $method,
				'timeout' => 12,
				'headers' => array( 'Authorization' => 'Bearer ' . Secrets::get( 'hubspot_token' ), 'Content-Type' => 'application/json' ),
				'body'    => null === $body ? null : wp_json_encode( $body ),
			)
		);
		if ( is_wp_error( $res ) ) {
			return array( 'ok' => false, 'status' => 0, 'body' => array(), 'error' => 'hubspot_network_' . Audit::code( $res->get_error_code() ) );
		}
		$status = (int) wp_remote_retrieve_response_code( $res );
		$json   = json_decode( (string) wp_remote_retrieve_body( $res ), true );
		$ok     = $status >= 200 && $status < 300;
		return array( 'ok' => $ok, 'status' => $status, 'body' => is_array( $json ) ? $json : array(), 'error' => $ok ? '' : 'hubspot_' . $status . '_' . Audit::code( (string) ( is_array( $json ) ? ( $json['category'] ?? '' ) : '' ) ) );
	}

	public static function test(): array {
		if ( ! self::ready() ) {
			return array( 'ok' => false, 'error' => 'hubspot_not_configured' );
		}
		$r = self::request( 'GET', '/crm/v3/objects/contacts?limit=1&properties=email' );
		if ( ! $r['ok'] ) {
			return array( 'ok' => false, 'error' => $r['error'] );
		}
		return self::ensure_property();
	}

	public static function note_body( array $l ): string {
		$rows = array(
			'Mã lead'        => $l['lead_code'],
			'Thời gian'      => get_date_from_gmt( $l['created_at'], 'd/m/Y H:i' ),
			'Sản phẩm'       => Leads::product_labels( (string) $l['interested_products'] ),
			'Nội dung'       => $l['message'],
			'Nguồn'          => $l['lead_source'],
			'Trang đăng ký'  => trim( $l['form_page_title'] . ' ' . $l['form_page_url'] ),
			'CTA'            => trim( $l['cta_id'] . ' / ' . $l['cta_location'], ' /' ),
			'UTM'            => implode( ' | ', array_filter( array( $l['utm_source'], $l['utm_medium'], $l['utm_campaign'], $l['utm_content'], $l['utm_term'] ) ) ),
			'Số lần đăng ký trước' => (string) (int) $l['repeat_count'],
			'Nghi ngờ spam'  => $l['suspected_spam'] ? 'Có (' . $l['spam_reasons'] . ')' : 'Không',
		);
		$html = '<p><strong>Đăng ký tư vấn website Gcalls</strong></p>';
		foreach ( $rows as $k => $v ) {
			$html .= '<p><strong>' . esc_html( $k ) . ':</strong> ' . nl2br( esc_html( (string) $v ) ) . '</p>';
		}
		return $html;
	}

	const NAME_PROP = 'gcalls_full_name';

	/** Vietnamese split: given name is the last word. The full name always goes to gcalls_full_name. */
	public static function contact_props( array $l ): array {
		$parts = preg_split( '/\s+/u', trim( (string) $l['full_name'] ) ) ?: array();
		$first = (string) array_pop( $parts );
		return array_filter(
			array(
				'email'         => (string) $l['email'],
				self::NAME_PROP => trim( (string) $l['full_name'] ),
				'firstname'     => $first,
				'lastname'      => implode( ' ', $parts ),
				'phone'         => (string) $l['phone'],
				'company'       => (string) $l['company'],
				'jobtitle'      => (string) $l['job_title'],
			),
			static fn( $v ) => '' !== $v
		);
	}

	/**
	 * Properties to PATCH onto an existing contact: gcalls_full_name always; other
	 * fields only where the contact has no value. firstname/lastname are never
	 * overwritten unless the owner approved it (setting hubspot_overwrite_names).
	 */
	public static function patch_props( array $want, array $have ): array {
		$out       = array( self::NAME_PROP => $want[ self::NAME_PROP ] ?? '' );
		$overwrite = Settings::on( 'hubspot_overwrite_names' );
		$no_name   = '' === trim( (string) ( $have['firstname'] ?? '' ) ) && '' === trim( (string) ( $have['lastname'] ?? '' ) );
		foreach ( array( 'firstname', 'lastname' ) as $k ) {
			if ( isset( $want[ $k ] ) && ( $overwrite || $no_name ) ) {
				$out[ $k ] = $want[ $k ];
			}
		}
		foreach ( array( 'phone', 'company', 'jobtitle' ) as $k ) {
			if ( isset( $want[ $k ] ) && '' === trim( (string) ( $have[ $k ] ?? '' ) ) ) {
				$out[ $k ] = $want[ $k ];
			}
		}
		return array_filter( $out, static fn( $v ) => '' !== $v );
	}

	/** The custom contact property must exist; created once if missing (needs crm.schemas.contacts.write). */
	public static function ensure_property(): array {
		if ( get_option( 'gcalls_crm_hs_prop_ok' ) ) {
			return array( 'ok' => true, 'error' => '' );
		}
		$r = self::request( 'GET', '/crm/v3/properties/contacts/' . self::NAME_PROP );
		if ( ! $r['ok'] && 404 === $r['status'] ) {
			$r = self::request(
				'POST',
				'/crm/v3/properties/contacts',
				array( 'name' => self::NAME_PROP, 'label' => 'Gcalls full name', 'groupName' => 'contactinformation', 'type' => 'string', 'fieldType' => 'text', 'description' => 'Họ tên đầy đủ khách nhập trên website Gcalls' )
			);
			if ( ! $r['ok'] && 409 === $r['status'] ) {
				$r['ok'] = true; // Created concurrently.
			}
		}
		if ( ! $r['ok'] ) {
			return array( 'ok' => false, 'error' => 0 === $r['status'] ? $r['error'] : 'hubspot_property_missing_' . $r['status'] );
		}
		update_option( 'gcalls_crm_hs_prop_ok', 1, false );
		return array( 'ok' => true, 'error' => '' );
	}

	/** Find (by stored id, then by email), create if absent, otherwise patch without clobbering. */
	private static function upsert_contact( array $l ): array {
		$want  = self::contact_props( $l );
		$props = array( 'email', 'firstname', 'lastname', 'phone', 'company', 'jobtitle' );
		$found = null;
		if ( '' !== (string) $l['hubspot_contact_id'] ) {
			$g = self::request( 'GET', '/crm/v3/objects/contacts/' . rawurlencode( (string) $l['hubspot_contact_id'] ) . '?properties=' . implode( ',', $props ) );
			if ( $g['ok'] ) {
				$found = $g['body'];
			} elseif ( 404 !== $g['status'] ) {
				return array( 'id' => '', 'error' => $g['error'] );
			}
		}
		if ( ! $found ) {
			$s = self::request( 'POST', '/crm/v3/objects/contacts/search', array( 'filterGroups' => array( array( 'filters' => array( array( 'propertyName' => 'email', 'operator' => 'EQ', 'value' => (string) $l['email'] ) ) ) ), 'limit' => 1, 'properties' => $props ) );
			if ( ! $s['ok'] ) {
				return array( 'id' => '', 'error' => $s['error'] );
			}
			$found = $s['body']['results'][0] ?? null;
		}
		if ( ! $found ) {
			$c = self::request( 'POST', '/crm/v3/objects/contacts', array( 'properties' => $want ) );
			if ( $c['ok'] && '' !== (string) ( $c['body']['id'] ?? '' ) ) {
				return array( 'id' => (string) $c['body']['id'], 'error' => '' );
			}
			// 409: created meanwhile (search index lag or a parallel sync) — patch it instead.
			if ( 409 === $c['status'] && preg_match( '/Existing ID:\s*(\d+)/', (string) ( $c['body']['message'] ?? '' ), $m ) ) {
				$g = self::request( 'GET', '/crm/v3/objects/contacts/' . $m[1] . '?properties=' . implode( ',', $props ) );
				$found = $g['ok'] ? $g['body'] : array( 'id' => $m[1], 'properties' => array( 'firstname' => '?', 'lastname' => '?', 'phone' => '?', 'company' => '?', 'jobtitle' => '?' ) );
			} else {
				return array( 'id' => '', 'error' => $c['error'] ?: 'hubspot_no_contact_id' );
			}
		}
		$cid = (string) ( $found['id'] ?? '' );
		$p   = self::request( 'PATCH', '/crm/v3/objects/contacts/' . rawurlencode( $cid ), array( 'properties' => self::patch_props( $want, (array) ( $found['properties'] ?? array() ) ) ) );
		return $p['ok'] ? array( 'id' => $cid, 'error' => '' ) : array( 'id' => '', 'error' => $p['error'] );
	}

	/** @return array{ok:bool, status:string, error:string} */
	public static function sync( int $lead_id, bool $spam_confirmed = false ): array {
		$l = Leads::get( $lead_id );
		if ( ! $l ) {
			return array( 'ok' => false, 'status' => 'failed', 'error' => 'lead_missing' );
		}
		if ( ! Settings::on( 'hubspot' ) || ! self::ready() ) {
			return array( 'ok' => false, 'status' => $l['hubspot_sync_status'], 'error' => 'hubspot_not_configured' );
		}
		if ( 'present' !== $l['local_pii_status'] ) {
			return array( 'ok' => false, 'status' => $l['hubspot_sync_status'], 'error' => 'pii_not_present' );
		}
		if ( $l['suspected_spam'] && ! $spam_confirmed && ! $l['hubspot_spam_confirmed'] ) {
			return array( 'ok' => false, 'status' => $l['hubspot_sync_status'], 'error' => 'spam_confirmation_required' );
		}
		// One HubSpot run per lead at a time.
		Jobs::rearm( $lead_id, 'hubspot' );
		if ( ! Jobs::claim( $lead_id, 'hubspot' ) ) {
			return array( 'ok' => false, 'status' => $l['hubspot_sync_status'], 'error' => 'sync_in_progress' );
		}
		$res = self::do_sync( $l, $spam_confirmed );
		Jobs::finish( $lead_id, 'hubspot', $res['ok'], $res['error'] );
		// A manual sync must not be retried by the background runner.
		global $wpdb;
		$wpdb->query( $wpdb->prepare( 'UPDATE ' . Schema::table( 'jobs' ) . " SET status = IF(status = 'done', 'done', 'manual') WHERE lead_id = %d AND kind = 'hubspot'", $lead_id ) );
		if ( 'synced' === $l['lark_sync_status'] || '' !== (string) $l['lark_record_id'] ) {
			Jobs::rearm( $lead_id, 'lark' ); // Mirror HubSpot IDs/status into Lark.
		}
		return $res;
	}

	private static function do_sync( array $l, bool $spam_confirmed ): array {
		$id    = (int) $l['id'];
		$patch = array( 'hubspot_spam_confirmed' => ( $spam_confirmed || $l['hubspot_spam_confirmed'] ) ? 1 : 0 );

		$contact = (string) $l['hubspot_contact_id'];
		$prop    = self::ensure_property();
		if ( ! $prop['ok'] ) {
			return self::save( $id, $patch + array( 'hubspot_sync_status' => '' !== $contact ? 'partial' : 'failed', 'hubspot_error_code' => Audit::code( $prop['error'] ) ), false );
		}
		$c   = self::upsert_contact( $l );
		$cid = $c['id'];
		if ( '' === $cid ) {
			return self::save( $id, $patch + array( 'hubspot_sync_status' => '' !== $contact ? 'partial' : 'failed', 'hubspot_error_code' => Audit::code( $c['error'] ) ), false );
		}
		$patch['hubspot_contact_id'] = $cid;

		$note = (string) $l['hubspot_note_id'];
		if ( '' !== $note && ! self::note_ok( $note, $cid ) ) {
			$note = '';
		}
		if ( '' === $note ) {
			$s = self::request( 'POST', '/crm/v3/objects/notes/search', array( 'filterGroups' => array( array( 'filters' => array( array( 'propertyName' => 'hs_note_body', 'operator' => 'CONTAINS_TOKEN', 'value' => (string) $l['lead_code'] ) ) ) ), 'limit' => 1, 'properties' => array( 'hs_note_body' ) ) );
			if ( ! $s['ok'] ) {
				return self::save( $id, $patch + array( 'hubspot_sync_status' => 'partial', 'hubspot_error_code' => Audit::code( $s['error'] ) ), false );
			}
			$note = (string) ( $s['body']['results'][0]['id'] ?? '' );
		}
		if ( '' === $note ) {
			$n = self::request(
				'POST',
				'/crm/v3/objects/notes',
				array(
					'properties'   => array( 'hs_timestamp' => gmdate( 'Y-m-d\TH:i:s\Z', strtotime( $l['created_at'] . ' UTC' ) ), 'hs_note_body' => self::note_body( $l ) ),
					'associations' => array( array( 'to' => array( 'id' => $cid ), 'types' => array( array( 'associationCategory' => 'HUBSPOT_DEFINED', 'associationTypeId' => 202 ) ) ) ),
				)
			);
			$note = (string) ( $n['body']['id'] ?? '' );
			if ( ! $n['ok'] || '' === $note ) {
				return self::save( $id, $patch + array( 'hubspot_sync_status' => 'partial', 'hubspot_error_code' => Audit::code( $n['error'] ?: 'hubspot_no_note_id' ) ), false );
			}
		}
		$patch['hubspot_note_id'] = $note;
		if ( ! self::note_ok( $note, $cid ) ) {
			return self::save( $id, $patch + array( 'hubspot_sync_status' => 'partial', 'hubspot_error_code' => 'hubspot_readback_failed' ), false );
		}
		return self::save( $id, $patch + array( 'hubspot_sync_status' => 'complete', 'hubspot_synced_at' => current_time( 'mysql', true ), 'hubspot_error_code' => null ), true );
	}

	/** Readback: note exists and is associated to the contact. */
	private static function note_ok( string $note, string $cid ): bool {
		$r = self::request( 'GET', '/crm/v3/objects/notes/' . rawurlencode( $note ) . '?associations=contacts' );
		if ( ! $r['ok'] ) {
			return false;
		}
		foreach ( (array) ( $r['body']['associations']['contacts']['results'] ?? array() ) as $a ) {
			if ( (string) ( $a['id'] ?? '' ) === $cid ) {
				return true;
			}
		}
		return false;
	}

	private static function save( int $id, array $patch, bool $ok ): array {
		Leads::patch( $id, $patch );
		$lead = Leads::get( $id );
		Audit::event( $id, 'hubspot_' . $patch['hubspot_sync_status'], (string) ( $patch['hubspot_error_code'] ?? '' ) );
		Audit::log( 'hubspot_sync', $lead['lead_uuid'] ?? null, 'status=' . $patch['hubspot_sync_status'] . ' ' . (string) ( $patch['hubspot_error_code'] ?? '' ) );
		return array( 'ok' => $ok, 'status' => $patch['hubspot_sync_status'], 'error' => (string) ( $patch['hubspot_error_code'] ?? '' ) );
	}
}
