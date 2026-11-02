<?php
/**
 * Plugin Name: Gcalls i18n guard
 * Description: Keeps non-approved languages out of the public site and out of SEO until the owner publishes them. Vietnamese only by default.
 *
 * Polylang (free) has no "hidden language" switch, so this is the policy layer:
 * - option `gcalls_public_languages` (default ['vi']) is the single source of truth;
 * - hreflang lists only public languages, and is omitted entirely when fewer than 2 remain;
 * - an anonymous request in a hidden language gets a real 404 (as before Polylang existed);
 *   editors can still preview it, always with noindex;
 * - Rank Math never puts a hidden-language URL in a sitemap.
 * Flip a language public only after owner-approved translated content exists.
 */
defined( 'ABSPATH' ) || exit;

// Language comes from the URL only (browser detection is off), so Polylang's
// language cookie has no job here; do not set a cookie on anonymous visitors.
// Only effective when this file loads before Polylang, i.e. as an mu-plugin.
if ( ! defined( 'PLL_COOKIE' ) ) {
	define( 'PLL_COOKIE', false );
}

function gcalls_i18n_public_languages() {
	$v = get_option( 'gcalls_public_languages', array( 'vi' ) );
	return is_array( $v ) && $v ? array_values( array_map( 'strval', $v ) ) : array( 'vi' );
}

function gcalls_i18n_is_hidden( $slug ) {
	return $slug && ! in_array( $slug, gcalls_i18n_public_languages(), true );
}

add_filter( 'pll_rel_hreflang_attributes', static function ( $hreflangs ) {
	if ( ! function_exists( 'PLL' ) || ! PLL() || ! isset( PLL()->model ) ) {
		return array();
	}
	$keep = array();
	foreach ( (array) $hreflangs as $code => $url ) {
		if ( 'x-default' === $code ) {
			continue;
		}
		foreach ( PLL()->model->get_languages_list() as $lang ) {
			if ( $lang->get_locale( 'display' ) === $code && ! gcalls_i18n_is_hidden( $lang->slug ) ) {
				$keep[ $code ] = $url;
			}
		}
	}
	if ( count( $keep ) < 2 ) {
		return array();
	}
	$default = function_exists( 'pll_default_language' ) ? pll_default_language( 'locale' ) : '';
	foreach ( $keep as $code => $url ) {
		if ( str_replace( '_', '-', (string) $default ) === $code ) {
			$keep['x-default'] = $url;
		}
	}
	return $keep;
}, 99 );

add_action( 'template_redirect', static function () {
	if ( ! function_exists( 'pll_current_language' ) ) {
		return;
	}
	$cur = pll_current_language( 'slug' );
	if ( ! gcalls_i18n_is_hidden( $cur ) ) {
		return;
	}
	header( 'X-Robots-Tag: noindex, nofollow', true );
	if ( current_user_can( 'edit_posts' ) ) {
		return; // editors may preview drafts of a translation
	}
	global $wp_query;
	$GLOBALS['gcalls_i18n_forced_404'] = true;
	$wp_query->set_404();
	status_header( 404 );
	nocache_headers();
}, 0 );

// Something later in the request (a template or another plugin) may re-send 200;
// a hidden language must stay a 404 for anonymous visitors whatever runs after us.
add_filter( 'status_header', static function ( $header, $code, $desc, $protocol ) {
	if ( ! empty( $GLOBALS['gcalls_i18n_forced_404'] ) && 404 !== (int) $code && (int) $code < 300 ) {
		return $protocol . ' 404 ' . get_status_header_desc( 404 );
	}
	return $header;
}, 99, 4 );

add_filter( 'wp_robots', static function ( $robots ) {
	if ( function_exists( 'pll_current_language' ) && gcalls_i18n_is_hidden( pll_current_language( 'slug' ) ) ) {
		$robots['noindex'] = true;
		$robots['nofollow'] = true;
		unset( $robots['index'], $robots['follow'] );
	}
	return $robots;
}, 99 );

add_filter( 'rank_math/frontend/robots', static function ( $robots ) {
	if ( function_exists( 'pll_current_language' ) && gcalls_i18n_is_hidden( pll_current_language( 'slug' ) ) ) {
		$robots['index'] = 'noindex';
		$robots['follow'] = 'nofollow';
	}
	return $robots;
}, 99 );

add_filter( 'rank_math/sitemap/entry', static function ( $url, $type, $object ) {
	if ( ! function_exists( 'pll_get_post_language' ) || ! is_object( $object ) ) {
		return $url;
	}
	if ( 'post' === $type && isset( $object->ID ) && gcalls_i18n_is_hidden( pll_get_post_language( $object->ID ) ) ) {
		return false;
	}
	if ( 'term' === $type && isset( $object->term_id ) && function_exists( 'pll_get_term_language' ) && gcalls_i18n_is_hidden( pll_get_term_language( $object->term_id ) ) ) {
		return false;
	}
	return $url;
}, 99, 3 );

/*
 * REST. Polylang (free) does not filter wp/v2 collections by language, so:
 * - `?lang=<slug>` on posts/pages narrows to that language (the Shell's locale queries);
 * - without it, anonymous requests only ever see public-language content, so a
 *   translation in a hidden language can never leak through the API.
 */
function gcalls_i18n_rest_query( $args, $request ) {
	if ( ! function_exists( 'pll_languages_list' ) || ! taxonomy_exists( 'language' ) ) {
		return $args;
	}
	$all  = (array) pll_languages_list( array( 'fields' => 'slug' ) );
	$want = sanitize_key( (string) $request->get_param( 'lang' ) );
	if ( $want && in_array( $want, $all, true ) ) {
		if ( gcalls_i18n_is_hidden( $want ) && ! current_user_can( 'edit_posts' ) ) {
			$args['post__in'] = array( 0 ); // a hidden language has no public content
			return $args;
		}
		$slugs = array( $want );
	} elseif ( current_user_can( 'edit_posts' ) ) {
		return $args;
	} else {
		$slugs = array_values( array_intersect( $all, gcalls_i18n_public_languages() ) );
	}
	$args['tax_query']   = isset( $args['tax_query'] ) && is_array( $args['tax_query'] ) ? $args['tax_query'] : array();
	$args['tax_query'][] = array( 'taxonomy' => 'language', 'field' => 'slug', 'terms' => $slugs );
	$args['lang']        = ''; // Polylang must not add its own language filter on top
	return $args;
}
add_filter( 'rest_post_query', 'gcalls_i18n_rest_query', 20, 2 );
add_filter( 'rest_page_query', 'gcalls_i18n_rest_query', 20, 2 );

// Polylang's own REST namespace lists every configured language, hidden ones
// included; it is an editor tool, not a public API.
add_filter( 'rest_pre_dispatch', static function ( $result, $server, $request ) {
	if ( null === $result && 0 === strpos( $request->get_route(), '/pll/' ) && ! current_user_can( 'edit_posts' ) ) {
		return new WP_Error( 'rest_forbidden', 'Not available.', array( 'status' => rest_authorization_required_code() ) );
	}
	return $result;
}, 10, 3 );

// Single-item REST reads (/wp/v2/posts/<id>) are not collection queries; close them too.
add_filter( 'rest_pre_dispatch', static function ( $result, $server, $request ) {
	if ( null !== $result || ! function_exists( 'pll_get_post_language' ) || current_user_can( 'edit_posts' ) ) {
		return $result;
	}
	if ( preg_match( '#^/wp/v2/(?:posts|pages)/(\d+)$#', $request->get_route(), $m ) && gcalls_i18n_is_hidden( pll_get_post_language( (int) $m[1] ) ) ) {
		return new WP_Error( 'rest_post_invalid_id', __( 'Invalid post ID.' ), array( 'status' => 404 ) );
	}
	return $result;
}, 10, 3 );

// Single choke point for "a page exists in language X": Polylang asks this for
// hreflang, its switcher, and Rank Math's og:locale:alternate. A hidden language
// has no public URL, so it must never be advertised (the front page otherwise
// lists every configured language even with zero translations).
add_filter( 'pll_translation_url', static function ( $url, $slug ) {
	return gcalls_i18n_is_hidden( $slug ) ? '' : $url;
}, 99, 2 );
