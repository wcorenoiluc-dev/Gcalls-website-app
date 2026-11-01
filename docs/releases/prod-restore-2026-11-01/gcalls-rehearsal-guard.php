<?php
/**
 * Plugin Name: Gcalls rehearsal guard (production restore test)
 * Description: Rehearsal copy of gcalls.co ONLY. Unconditional: blocks mail, outbound HTTP, cron, Action Scheduler, HubSpot/leadin, FluentSMTP, Mailster, Fast Indexing API, CF7/Gravity Forms sends, browser trackers; forces noindex. Never deploy to production.
 */
if ( ! defined( 'ABSPATH' ) ) { exit; }

define( 'GCALLS_GUARD_HOST', 'gcalls.ashernguyenxuanthuy.com' );
define( 'GCALLS_GUARD_LOG', '/home/xvfjmtpchosting/gcalls-private-backups/prod-restore-guard.log' );

function gcalls_guard_log( $what, $detail = '' ) {
	@file_put_contents( GCALLS_GUARD_LOG, gmdate( 'c' ) . "\t" . $what . "\t" . substr( (string) $detail, 0, 200 ) . "\n", FILE_APPEND | LOCK_EX );
}

/* 1. Cron: never run (DISABLE_WP_CRON is also set; wp-cron.php is 403 in .htaccess). */
if ( defined( 'DOING_CRON' ) && DOING_CRON ) {
	gcalls_guard_log( 'cron_blocked' );
	exit;
}
add_filter( 'action_scheduler_allow_async_request_runner', '__return_false', PHP_INT_MAX );

/* 2. Plugins that write to the outside world are switched off at runtime (DB option untouched). */
function gcalls_guard_filter_plugins( $plugins ) {
	if ( ! is_array( $plugins ) ) { return $plugins; }
	$off = array( 'leadin/', 'fluent-smtp/', 'mailster', 'fast-indexing-api/' );
	$out = array();
	foreach ( $plugins as $k => $v ) {
		$file = is_string( $v ) ? $v : (string) $k;
		$hit  = false;
		foreach ( $off as $p ) { if ( 0 === strpos( $file, $p ) ) { $hit = true; break; } }
		if ( ! $hit ) { $out[ $k ] = $v; }
	}
	return ( array_values( $plugins ) === $plugins ) ? array_values( $out ) : $out;
}
add_filter( 'option_active_plugins', 'gcalls_guard_filter_plugins', PHP_INT_MAX );
add_filter( 'site_option_active_sitewide_plugins', 'gcalls_guard_filter_plugins', PHP_INT_MAX );

/* 3. Mail: own pluggable wp_mail (mu-plugins load before FluentSMTP), plus belts. */
if ( ! function_exists( 'wp_mail' ) ) {
	function wp_mail( $to, $subject, $message, $headers = '', $attachments = array() ) {
		gcalls_guard_log( 'mail_blocked', is_string( $subject ) ? $subject : '' );
		return false;
	}
}
add_filter( 'pre_wp_mail', function () { gcalls_guard_log( 'pre_wp_mail_blocked' ); return false; }, PHP_INT_MAX );
add_action( 'phpmailer_init', function ( $m ) { $m->clearAllRecipients(); gcalls_guard_log( 'phpmailer_cleared' ); }, PHP_INT_MAX );

/* 4. Outbound HTTP through the WP HTTP API: only the rehearsal host itself. */
add_filter( 'pre_http_request', function ( $pre, $args, $url ) {
	$host = wp_parse_url( (string) $url, PHP_URL_HOST );
	if ( $host && 0 !== strcasecmp( $host, GCALLS_GUARD_HOST ) ) {
		gcalls_guard_log( 'http_blocked', ( isset( $args['method'] ) ? $args['method'] : 'GET' ) . ' ' . $host );
		return new WP_Error( 'gcalls_rehearsal_blocked', 'Outbound HTTP blocked on rehearsal.' );
	}
	return $pre;
}, PHP_INT_MAX, 3 );

/* 5. Forms: CF7 and Gravity Forms submissions are rejected as spam, no mail. */
add_filter( 'wpcf7_skip_mail', '__return_true', PHP_INT_MAX );
add_filter( 'wpcf7_spam', function () { gcalls_guard_log( 'cf7_blocked' ); return true; }, PHP_INT_MAX );
add_filter( 'gform_entry_is_spam', function () { gcalls_guard_log( 'gform_blocked' ); return true; }, PHP_INT_MAX );
add_filter( 'gform_disable_notification', '__return_true', PHP_INT_MAX );

/* 6. Noindex everywhere. */
add_filter( 'pre_option_blog_public', function () { return '0'; }, PHP_INT_MAX );
add_filter( 'wp_robots', function ( $r ) {
	unset( $r['index'], $r['follow'], $r['max-image-preview'], $r['max-snippet'], $r['max-video-preview'] );
	$r['noindex'] = true; $r['nofollow'] = true;
	return $r;
}, PHP_INT_MAX );
add_filter( 'wpseo_robots', function () { return 'noindex, nofollow'; }, PHP_INT_MAX );
add_filter( 'robots_txt', function () { return "User-agent: *\nDisallow: /\n"; }, PHP_INT_MAX );
if ( PHP_SAPI !== 'cli' && ! headers_sent() ) {
	header( 'X-Robots-Tag: noindex, nofollow, noarchive, nosnippet, noimageindex', true );
	header( "Content-Security-Policy: connect-src 'self'; form-action 'self'", false );
}

/* 7. Browser-side trackers (GTM/GA/HubSpot/Meta/Clarity/Hotjar) stripped from front-end HTML. */
function gcalls_guard_strip_trackers( $html ) {
	if ( ! is_string( $html ) || '' === $html ) { return $html; }
	$pat = '#googletagmanager\.com|google-analytics\.com|gtag\(|GTM-[A-Z0-9]{4,}|hs-scripts\.com|hs-analytics\.net|hsforms\.(?:com|net)|hscollectedforms\.net|hs-banner\.com|usemessages\.com|js\.hubspot\.com|connect\.facebook\.net|fbq\(|clarity\.ms|hotjar\.com|doubleclick\.net|traffic1s\.com|what-on\.com|button\.gcalls\.co#i';
	$cb  = function ( $m ) use ( $pat ) { return preg_match( $pat, $m[0] ) ? '<!-- rehearsal: tracker removed -->' : $m[0]; };
	$out = preg_replace_callback( '#<script\b[^>]*>.*?</script>#is', $cb, $html );
	if ( null === $out ) { return $html; }
	$out2 = preg_replace_callback( '#<noscript\b[^>]*>.*?</noscript>#is', $cb, $out );
	return null === $out2 ? $out : $out2;
}
add_action( 'template_redirect', function () {
	@ini_set( 'pcre.backtrack_limit', '10000000' );
	ob_start( 'gcalls_guard_strip_trackers' );
}, 0 );
