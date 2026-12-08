<?php
/**
 * 301s from the 2022 integration URLs to the restored platform pages (0.4.15).
 *
 * Until 0.4.15 these fifteen paths were 301'd by gcalls-core's
 * `gcalls_redirect_map` to the CRM / Helpdesk / POS hubs (or 404'd). The
 * Shell now serves a dedicated page for each, so the Shell owns the alias too:
 * this runs on `template_redirect` before both the Shell (priority 0) and
 * gcalls-core's map (priority 10), and only while the Shell serves every
 * route — with any narrower scope the target would not render, so the old
 * behaviour stays in charge.
 *
 * The query string is kept: the gcalls-core 301s drop utm_* and gclid
 * (docs/measurement/DEFECT-301-DROPS-UTM.md), and these must not.
 *
 * The map must equal `legacyPath → route` in src/data/platformIntegrations.ts;
 * scripts/platform-integrations-audit.mjs fails the build if it drifts.
 *
 * @package Gcalls_React_Shell
 */

defined( 'ABSPATH' ) || exit;

class Gcalls_React_Shell_Legacy_Redirects {

	/** @var array<string, string> legacy path => Shell route */
	public const MAP = array(
		'/gcalls-tich-hop-bitrix24/'           => '/tich-hop/bitrix24/',
		'/gcalls-tich-hop-freshsales/'         => '/tich-hop/freshsales/',
		'/gcalls-tich-hop-getfly/'             => '/tich-hop/getfly/',
		'/gcalls-tich-hop-odoo/'               => '/tich-hop/odoo/',
		'/gcalls-tich-hop-pipedrive/'          => '/tich-hop/pipedrive/',
		'/gcalls-tich-hop-jira/'               => '/tich-hop/jira/',
		'/gcalls-tich-hop-kustomer/'           => '/tich-hop/kustomer/',
		'/gcalls-tich-hop-servicenow/'         => '/tich-hop/servicenow/',
		'/gcalls-tich-hop-nhanhvn/'            => '/tich-hop/nhanh-vn/',
		'/gcalls-tich-hop-pancake-pos/'        => '/tich-hop/pancake-pos/',
		'/gcalls-tich-hop-sapo-pos/'           => '/tich-hop/sapo-pos/',
		'/gcalls-tich-hop-tao-quan/'           => '/tich-hop/tao-quan/',
		'/gcalls-tich-hop-infobip/'            => '/tich-hop/infobip/',
		'/gcalls-tich-hop-sms-vietguys/'       => '/tich-hop/sms-vietguys/',
		'/gcalls-tich-hop-google-data-studio/' => '/tich-hop/google-data-studio/',
	);

	public static function init() {
		add_action( 'template_redirect', array( __CLASS__, 'maybe_redirect' ), -1 );
	}

	public static function maybe_redirect() {
		if ( is_admin() || Gcalls_React_Shell_Settings::SCOPE_ALL !== Gcalls_React_Shell_Settings::get_scope() ) {
			return;
		}
		$uri  = isset( $_SERVER['REQUEST_URI'] ) ? (string) wp_unslash( $_SERVER['REQUEST_URI'] ) : '/'; // phpcs:ignore WordPress.Security.ValidatedSanitizedInput
		$path = (string) wp_parse_url( $uri, PHP_URL_PATH );
		$path = '/' . trim( strtolower( $path ), '/' ) . '/';
		if ( ! isset( self::MAP[ $path ] ) ) {
			return;
		}
		$query  = (string) wp_parse_url( $uri, PHP_URL_QUERY );
		$target = home_url( self::MAP[ $path ] ) . ( '' !== $query ? '?' . $query : '' );
		wp_safe_redirect( $target, 301, 'Gcalls React Shell' );
		exit;
	}
}
