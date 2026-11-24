<?php
namespace GcallsCrm;

defined( 'ABSPATH' ) || exit;

/**
 * Secret resolution order: PHP constant → environment → JSON file outside webroot
 * (GCALLS_CRM_SECRETS_FILE) → encrypted option.
 *
 * The encrypted option is only writable when GCALLS_CRM_ENCRYPTION_KEY is defined
 * (wp-config.php or env), so the key never lives next to the ciphertext in the DB.
 * Secrets are never returned to REST, never echoed into forms, never logged.
 */
final class Secrets {
	const NAMES = array(
		'smtp_password'     => 'GCALLS_CRM_SMTP_PASSWORD',
		'lark_app_id'       => 'GCALLS_CRM_LARK_APP_ID',
		'lark_app_secret'   => 'GCALLS_CRM_LARK_APP_SECRET',
		'lark_bot_webhook'  => 'GCALLS_CRM_LARK_BOT_WEBHOOK',
		'lark_bot_secret'   => 'GCALLS_CRM_LARK_BOT_SECRET',
		'hubspot_token'     => 'GCALLS_CRM_HUBSPOT_SERVICE_KEY',
	);

	const OPTION = 'gcalls_crm_secrets';

	public static function get( string $name ): string {
		if ( ! isset( self::NAMES[ $name ] ) ) {
			return '';
		}
		$const = self::NAMES[ $name ];
		if ( defined( $const ) && is_string( constant( $const ) ) && '' !== constant( $const ) ) {
			return constant( $const );
		}
		$env = getenv( $const );
		if ( is_string( $env ) && '' !== $env ) {
			return $env;
		}
		$file = self::file_values();
		if ( isset( $file[ $name ] ) && is_string( $file[ $name ] ) && '' !== $file[ $name ] ) {
			return $file[ $name ];
		}
		$stored = get_option( self::OPTION, array() );
		if ( is_array( $stored ) && isset( $stored[ $name ] ) ) {
			return self::decrypt( (string) $stored[ $name ] );
		}
		return '';
	}

	/** Where a value comes from, for the settings screen. Never the value. */
	public static function source( string $name ): string {
		$const = self::NAMES[ $name ] ?? '';
		if ( '' === $const ) {
			return 'unknown';
		}
		if ( defined( $const ) && '' !== (string) constant( $const ) ) {
			return 'constant';
		}
		if ( '' !== (string) getenv( $const ) ) {
			return 'env';
		}
		if ( '' !== (string) ( self::file_values()[ $name ] ?? '' ) ) {
			return 'file';
		}
		$stored = get_option( self::OPTION, array() );
		if ( is_array( $stored ) && isset( $stored[ $name ] ) ) {
			return '' === self::decrypt( (string) $stored[ $name ] ) ? 'undecryptable' : 'database_encrypted';
		}
		return 'missing';
	}

	public static function has( string $name ): bool {
		return '' !== self::get( $name );
	}

	public static function can_store(): bool {
		return '' !== self::key() && function_exists( 'sodium_crypto_secretbox' );
	}

	public static function store( string $name, string $value ): bool {
		if ( ! isset( self::NAMES[ $name ] ) || ! self::can_store() ) {
			return false;
		}
		$stored = get_option( self::OPTION, array() );
		$stored = is_array( $stored ) ? $stored : array();
		if ( '' === $value ) {
			unset( $stored[ $name ] );
		} else {
			$nonce           = random_bytes( SODIUM_CRYPTO_SECRETBOX_NONCEBYTES );
			$stored[ $name ] = base64_encode( $nonce . sodium_crypto_secretbox( $value, $nonce, self::key() ) );
		}
		return update_option( self::OPTION, $stored, false ) || true;
	}

	private static function key(): string {
		$raw = defined( 'GCALLS_CRM_ENCRYPTION_KEY' ) ? (string) GCALLS_CRM_ENCRYPTION_KEY : (string) getenv( 'GCALLS_CRM_ENCRYPTION_KEY' );
		return '' === $raw ? '' : hash( 'sha256', $raw, true );
	}

	private static function decrypt( string $blob ): string {
		if ( ! self::can_store() ) {
			return '';
		}
		$bin = base64_decode( $blob, true );
		if ( false === $bin || strlen( $bin ) <= SODIUM_CRYPTO_SECRETBOX_NONCEBYTES ) {
			return '';
		}
		$plain = sodium_crypto_secretbox_open( substr( $bin, SODIUM_CRYPTO_SECRETBOX_NONCEBYTES ), substr( $bin, 0, SODIUM_CRYPTO_SECRETBOX_NONCEBYTES ), self::key() );
		return false === $plain ? '' : $plain;
	}

	/** @return array<string,mixed> */
	private static function file_values(): array {
		static $cache = null;
		if ( null !== $cache ) {
			return $cache;
		}
		$cache = array();
		$path  = defined( 'GCALLS_CRM_SECRETS_FILE' ) ? (string) GCALLS_CRM_SECRETS_FILE : (string) getenv( 'GCALLS_CRM_SECRETS_FILE' );
		if ( '' === $path || ! is_readable( $path ) ) {
			return $cache;
		}
		// Refuse a secrets file inside the webroot.
		$real = realpath( $path );
		$root = realpath( ABSPATH );
		if ( false === $real || ( false !== $root && str_starts_with( $real, rtrim( $root, '/' ) . '/' ) ) ) {
			return $cache;
		}
		$json  = json_decode( (string) file_get_contents( $real ), true );
		$cache = is_array( $json ) ? $json : array();
		return $cache;
	}
}
