<?php
namespace GcallsCrm;

defined( 'ABSPATH' ) || exit;

/** Non-secret configuration and feature flags. All flags default OFF. */
final class Settings {
	const OPTION = 'gcalls_crm_settings';

	const DEFAULTS = array(
		// Rollout flags, enabled in this order by the owner.
		'flag_email'          => false,
		'flag_thankyou'       => false,
		'flag_lark'           => false,
		'flag_public_form'    => false,
		'flag_hubspot'        => false,
		'flag_pii_delete'     => false,
		'flag_lark_notify'    => false,
		// Owner approval to overwrite firstname/lastname on an EXISTING HubSpot contact.
		'flag_hubspot_overwrite_names' => false,
		// Email.
		'smtp_host'           => '',
		'smtp_port'           => 587,
		'smtp_secure'         => 'tls',
		'smtp_username'       => '',
		'from_name'           => 'Gcalls',
		'from_email'          => 'info@gcalls.co',
		'reply_to'            => 'socialgcalls@gmail.com',
		'email_subject'       => 'Gcalls đã nhận đăng ký tư vấn của bạn',
		'smtp_last_test'      => '',
		// Lark.
		'lark_domain'         => 'https://open.larksuite.com',
		'lark_app_token'      => 'RVRMbi8eXapYBysq50Ej2gD6pUg',
		'lark_table_id'       => 'tblTKLaCUu57VkxI',
		'lark_view_id'        => 'vewE3eCaMJ',
		'lark_last_test'      => '',
		// HubSpot.
		'hubspot_last_test'   => '',
		// Privacy.
		'privacy_url'         => '/chinh-sach-bao-mat/',
		'trash_days'          => 30,
		'allowed_origins'     => '',
	);

	public static function all(): array {
		$v = get_option( self::OPTION, array() );
		return array_merge( self::DEFAULTS, is_array( $v ) ? $v : array() );
	}

	public static function get( string $key ) {
		return self::all()[ $key ] ?? null;
	}

	/**
	 * Flags that the storage-only build ignores (always off): everything that sends data
	 * out of WordPress or deletes it. public_form and thankyou (a local page) stay switchable.
	 */
	const LOCKED_IN_STORAGE_ONLY = array( 'email', 'lark', 'hubspot', 'pii_delete', 'lark_notify', 'hubspot_overwrite_names' );

	public static function storage_only(): bool {
		return defined( 'GCALLS_CRM_STORAGE_ONLY' ) && true === GCALLS_CRM_STORAGE_ONLY;
	}

	public static function on( string $flag ): bool {
		if ( self::storage_only() && in_array( $flag, self::LOCKED_IN_STORAGE_ONLY, true ) ) {
			return false;
		}
		return (bool) self::get( 'flag_' . $flag );
	}

	public static function update( array $patch ): void {
		$cur = self::all();
		foreach ( $patch as $k => $v ) {
			if ( array_key_exists( $k, self::DEFAULTS ) ) {
				$cur[ $k ] = $v;
			}
		}
		update_option( self::OPTION, $cur, false );
	}
}
