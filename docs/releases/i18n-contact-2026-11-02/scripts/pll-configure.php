<?php
/**
 * Production Polylang configuration — run with: wp eval-file pll-configure.php DRY|apply
 * Adds the 6 planned languages (vi default, root URLs), assigns every existing
 * post/page/term to vi, never creates translations, never publishes anything.
 * Visibility is owned by mu-plugin gcalls-i18n-guard (gcalls_public_languages = ['vi']).
 */
$mode = isset( $args[0] ) && 'apply' === $args[0] ? 'apply' : 'DRY';
if ( ! class_exists( 'PLL_Admin_Model' ) ) { WP_CLI::error( 'Polylang not loaded' ); }
if ( ! function_exists( 'gcalls_i18n_public_languages' ) ) { WP_CLI::error( 'gcalls-i18n-guard mu-plugin not loaded — install it first' ); }

$plan = array(
	array( 'Tiếng Việt', 'vi', 'vi', 0, 'vn' ),
	array( 'English', 'en_US', 'en', 1, 'us' ),
	array( 'ไทย', 'th', 'th', 2, 'th' ),
	array( '日本語', 'ja', 'ja', 3, 'jp' ),
	array( '한국어', 'ko_KR', 'ko', 4, 'kr' ),
	array( '简体中文', 'zh_CN', 'zh-hans', 5, 'cn' ),
);
$model = function_exists( 'PLL' ) && PLL() && isset( PLL()->model ) && method_exists( PLL()->model, 'add_language' )
	? PLL()->model
	: new PLL_Admin_Model( new \WP_Syntex\Polylang\Options\Options() );

$out = array( 'mode' => $mode, 'public_languages' => gcalls_i18n_public_languages() );
foreach ( $plan as $p ) {
	list( $name, $locale, $slug, $order, $flag ) = $p;
	if ( $model->get_language( $slug ) ) { $out['langs'][ $slug ] = 'exists'; continue; }
	if ( 'DRY' === $mode ) { $out['langs'][ $slug ] = 'would-add ' . $locale; continue; }
	$res = $model->add_language( array( 'name' => $name, 'locale' => $locale, 'slug' => $slug, 'rtl' => false, 'term_group' => $order, 'flag' => $flag ) );
	$out['langs'][ $slug ] = is_wp_error( $res ) ? 'ERROR ' . $res->get_error_message() : 'added';
}

$nolang = $model->get_objects_with_no_lang( 100000 );
$out['objects_without_lang'] = array_map( 'gcalls_pll_cnt', (array) $nolang );

if ( 'apply' === $mode ) {
	$opts = $model->options;
	foreach ( array( 'default_lang' => 'vi', 'hide_default' => true, 'force_lang' => 1, 'rewrite' => true, 'redirect_lang' => false, 'browser' => false, 'media_support' => false ) as $k => $v ) {
		$opts[ $k ] = $v;
	}
	$opts->save();
	if ( is_callable( array( $model, "clean_languages_cache" ) ) ) { $model->clean_languages_cache(); }
	$model->set_language_in_mass( 'vi' );
	flush_rewrite_rules( false );
	$out['objects_without_lang_after'] = array_map( 'gcalls_pll_cnt', (array) $model->get_objects_with_no_lang( 100000 ) );
	$o = get_option( 'polylang' );
	$out['options'] = array_intersect_key( $o, array_flip( array( 'default_lang', 'hide_default', 'force_lang', 'rewrite', 'redirect_lang', 'browser', 'media_support', 'version' ) ) );
}
WP_CLI::line( wp_json_encode( $out, JSON_UNESCAPED_UNICODE ) );

function gcalls_pll_cnt( $v ) { return is_array( $v ) ? count( $v ) : $v; }
