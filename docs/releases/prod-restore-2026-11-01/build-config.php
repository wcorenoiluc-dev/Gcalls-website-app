<?php
// usage: php build-config.php <production wp-config> <rehearsal wp-config> <out>
// Copies ONLY the 4 DB_* define statements from the rehearsal config into the production config.
// Never prints a credential.
if ( $argc !== 4 ) { fwrite( STDERR, "usage\n" ); exit( 2 ); }
$p = file_get_contents( $argv[1] );
$r = file_get_contents( $argv[2] );
if ( $p === false || $r === false ) { fwrite( STDERR, "read failed\n" ); exit( 1 ); }
foreach ( array( 'DB_NAME', 'DB_USER', 'DB_PASSWORD', 'DB_HOST' ) as $k ) {
	$re = "/define\\(\\s*(['\"])" . $k . "\\1\\s*,\\s*(['\"])(?:\\\\.|(?!\\2).)*\\2\\s*\\)\\s*;/s";
	if ( preg_match_all( $re, $r, $m ) !== 1 ) { fwrite( STDERR, "$k: rehearsal match != 1\n" ); exit( 1 ); }
	$stmt = $m[0][0];
	$n = 0;
	$p = preg_replace_callback( $re, function () use ( $stmt ) { return $stmt; }, $p, -1, $n );
	if ( $n !== 1 ) { fwrite( STDERR, "$k: production match $n != 1\n" ); exit( 1 ); }
}
$anchor = "require_once ABSPATH . 'wp-settings.php';";
if ( substr_count( $p, $anchor ) !== 1 ) { fwrite( STDERR, "anchor count != 1\n" ); exit( 1 ); }
$add = "/* BEGIN gcalls rehearsal restore test (production copy) - never deploy */\n"
	. "defined( 'DISABLE_WP_CRON' ) || define( 'DISABLE_WP_CRON', true );\n"
	. "defined( 'WP_HTTP_BLOCK_EXTERNAL' ) || define( 'WP_HTTP_BLOCK_EXTERNAL', true );\n"
	. "defined( 'WP_ACCESSIBLE_HOSTS' ) || define( 'WP_ACCESSIBLE_HOSTS', 'gcalls.ashernguyenxuanthuy.com' );\n"
	. "defined( 'AUTOMATIC_UPDATER_DISABLED' ) || define( 'AUTOMATIC_UPDATER_DISABLED', true );\n"
	. "defined( 'WP_ENVIRONMENT_TYPE' ) || define( 'WP_ENVIRONMENT_TYPE', 'staging' );\n"
	. "defined( 'GCALLS_REHEARSAL' ) || define( 'GCALLS_REHEARSAL', true );\n"
	. "/* END gcalls rehearsal */\n";
$p = str_replace( $anchor, $add . $anchor, $p );
if ( file_put_contents( $argv[3], $p ) === false ) { fwrite( STDERR, "write failed\n" ); exit( 1 ); }
chmod( $argv[3], 0640 );
echo "BUILD_CONFIG_OK\n";
