<?php
/**
 * Emits the GTM container and the page-context dataLayer on public pages.
 *
 * ONE CONTAINER, ONE LOAD
 * -----------------------
 * gcalls.co renders public HTML from two engines — the React Shell for the 37
 * marketing routes and the theme for the blog and everything else — but both
 * run through `wp_head`, so loading the tag here loads it exactly once on both
 * and guarantees they report into the same place. Nothing in the React bundle
 * loads a tag of its own, by design; see docs/measurement/MEASUREMENT-REGISTER.md.
 *
 * Either a GTM container or gtag.js is emitted, never both — the choice comes
 * from Gcalls_Measurement_Settings::mode(). See that class for why both at once
 * double-counts every page view.
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class Gcalls_Measurement {

	/** Printed in `wp_head`, so it must be resolved before `wp_body_open` reads it. */
	private static ?bool $should_emit = null;

	public static function init(): void {
		add_action( 'wp_head', array( __CLASS__, 'print_head' ), 1 );
		add_action( 'wp_body_open', array( __CLASS__, 'print_noscript' ), 1 );
		add_action( 'wp_enqueue_scripts', array( __CLASS__, 'enqueue' ) );
	}

	/**
	 * Whether this request is a public page view worth measuring.
	 *
	 * Deliberately conservative: anything that is not unmistakably a human
	 * loading a public page gets no tag. Note that 404s DO emit — a visitor
	 * landing on a dead URL from an old Fanpage link is exactly the traffic the
	 * redirect work needs to be able to see.
	 */
	public static function should_emit(): bool {
		if ( null !== self::$should_emit ) {
			return self::$should_emit;
		}

		$emit = true;

		if ( '' === Gcalls_Measurement_Settings::mode() ) {
			$emit = false;
		} elseif ( is_admin() || is_feed() || is_robots() || is_trackback() ) {
			$emit = false;
		} elseif ( ( defined( 'DOING_AJAX' ) && DOING_AJAX )
			|| ( defined( 'DOING_CRON' ) && DOING_CRON )
			|| ( defined( 'REST_REQUEST' ) && REST_REQUEST )
			|| ( defined( 'WP_CLI' ) && WP_CLI )
			|| ( defined( 'XMLRPC_REQUEST' ) && XMLRPC_REQUEST ) ) {
			$emit = false;
		} elseif ( function_exists( 'is_preview' ) && ( is_preview() || is_customize_preview() ) ) {
			$emit = false;
		} elseif ( is_user_logged_in() && ! Gcalls_Measurement_Settings::track_logged_in() ) {
			$emit = false;
		}

		/**
		 * Last word on whether this request is measured.
		 *
		 * Use to exclude a surface this plugin cannot know about (an uptime
		 * monitor's path, a partner iframe). Never use it to ADD a surface the
		 * checks above excluded.
		 */
		self::$should_emit = (bool) apply_filters( 'gcalls_measurement_should_emit', $emit );

		return self::$should_emit;
	}

	/**
	 * dataLayer initialisation, page context, then the container — in that order.
	 *
	 * The order is the whole point. `window.dataLayer` is created and the page
	 * context pushed BEFORE gtm.js is requested, so the very first tag GTM
	 * evaluates already sees page_type and language. Pushing them after the
	 * container would make them non-deterministically available: the GA4
	 * configuration tag often fires first and would send a page_view with the
	 * variables missing.
	 */
	public static function print_head(): void {
		if ( ! self::should_emit() ) {
			return;
		}

		$mode    = Gcalls_Measurement_Settings::mode();
		$page    = self::page_context();
		$context = wp_json_encode( $page );

		echo "\n<!-- Gcalls Measurement " . esc_html( GCALLS_MEASUREMENT_VERSION ) . ' (' . esc_html( $mode ) . ") -->\n";
		?>
<script>
window.dataLayer = window.dataLayer || [];
window.dataLayer.push(<?php echo $context; // phpcs:ignore WordPress.Security.EscapeOutput -- wp_json_encode output. ?>);
</script>
		<?php
		if ( 'gtm' === $mode ) {
			$container = Gcalls_Measurement_Settings::container_id();
			?>
<script>(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':new Date().getTime(),event:'gtm.js'});
var f=d.getElementsByTagName(s)[0],j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';
j.async=true;j.src='https://www.googletagmanager.com/gtm.js?id='+i+dl;f.parentNode.insertBefore(j,f);
})(window,document,'script','dataLayer','<?php echo esc_js( $container ); ?>');</script>
			<?php
		} else {
			/*
			 * Direct gtag.js.
			 *
			 * `page_location` is passed EXPLICITLY. Left to itself gtag sends
			 * `document.location.href`, which carries the whole query string —
			 * an inbound link with `?email=` would put that address into GA4.
			 *
			 * But it is NOT reduced to a bare path: GA4 reads campaign
			 * attribution out of this exact value, so stripping the query
			 * entirely would file every paid and campaign visit under
			 * direct/organic. `page_location()` therefore keeps the allowlisted
			 * campaign parameters and drops everything else — see CAMPAIGN_PARAMS.
			 *
			 * `page_path` stays path-only, which keeps GA4's page reports clean
			 * while attribution still works off `page_location`.
			 *
			 * page_type rides along as an event parameter of the page_view. To
			 * report on it, register it as a custom dimension in GA4
			 * (Admin -> Custom definitions); until then it is collected but not
			 * groupable. `language` is NOT sent on this page_view: gtag treats
			 * it as the reserved field behind `ul` (browser language), so it
			 * would overwrite the visitor's language rather than add a param.
			 */
			/*
			 * 0.4.1 — ORDER IS THE FIX.
			 *
			 * The live Google tag for this property is configured server-side:
			 * its container fires the GA4 destination, and that destination's
			 * page_view, while processing `gtag('js')` (event `gtm.init`). Any
			 * `gtag('config', …)` queued AFTER `js` arrives once the page_view
			 * is already on the wire and is then ignored as a duplicate config —
			 * so 0.4.0's filtered page_location and its page_type never reached
			 * GA4: production sent the raw `location.href` as `dl` and the raw
			 * `document.referrer` as `dr` (measured 2026-12-01, see
			 * docs/measurement/GA4-FIRST-HIT-0.4.1.md).
			 *
			 * What the container DOES read at gtm.init is everything `set`
			 * before `js`. So:
			 *   1. `set` page_location / page_referrer, both filtered, and
			 *      send_page_view:false — before `js`, so they hold from the
			 *      first hit on, for the container's auto events too;
			 *   2. `config` with send_page_view:false (ignored where the
			 *      container already configured the destination; required where
			 *      it did not — a container that waits for on-page config);
			 *   3. ONE explicit page_view carrying page_type.
			 * Custom parameters (page_type) are never sent from `set`, which is
			 * why the page_view is explicit rather than automatic.
			 *
			 * The inline block precedes the async gtag.js tag so the commands are
			 * queued before the library can possibly run.
			 */
			$ga4      = Gcalls_Measurement_Settings::ga4_id();
			$location = self::page_location();
			$referrer = self::page_referrer();
			?>
<script>
window.gtag = window.gtag || function(){window.dataLayer.push(arguments);};
gtag('set', {
  page_location: <?php echo wp_json_encode( $location ); // phpcs:ignore WordPress.Security.EscapeOutput ?>,
  page_referrer: <?php echo wp_json_encode( $referrer ); // phpcs:ignore WordPress.Security.EscapeOutput ?>,
  send_page_view: false
});
gtag('js', new Date());
gtag('config', <?php echo wp_json_encode( $ga4 ); // phpcs:ignore WordPress.Security.EscapeOutput ?>, { send_page_view: false });
gtag('event', 'page_view', {
  page_path: <?php echo wp_json_encode( $page['page_path'] ); // phpcs:ignore WordPress.Security.EscapeOutput ?>,
  page_type: <?php echo wp_json_encode( $page['page_type'] ); // phpcs:ignore WordPress.Security.EscapeOutput ?>
});
</script>
<script async src="https://www.googletagmanager.com/gtag/js?id=<?php echo rawurlencode( $ga4 ); ?>"></script>
			<?php
		}
		echo "\n<!-- /Gcalls Measurement -->\n";
	}

	/**
	 * The <noscript> iframe, immediately after <body>.
	 *
	 * Only useful to the small share of visitors with JavaScript disabled, and
	 * only when the active theme fires `wp_body_open`. If a template ever stops
	 * firing it this simply does not render — it must never be "fixed" by
	 * echoing into the middle of the document.
	 */
	public static function print_noscript(): void {
		/* gtag.js has no no-JS fallback, so this is a GTM-only concern. */
		if ( ! self::should_emit() || 'gtm' !== Gcalls_Measurement_Settings::mode() ) {
			return;
		}

		$container = Gcalls_Measurement_Settings::container_id();
		$src       = 'https://www.googletagmanager.com/ns.html?id=' . rawurlencode( $container );
		?>
<noscript><iframe src="<?php echo esc_url( $src ); ?>" height="0" width="0" style="display:none;visibility:hidden"></iframe></noscript>
		<?php
	}

	public static function enqueue(): void {
		if ( ! self::should_emit() ) {
			return;
		}

		wp_enqueue_script(
			'gcalls-measurement',
			GCALLS_MEASUREMENT_URL . 'assets/js/gcalls-measurement.js',
			array(),
			GCALLS_MEASUREMENT_VERSION,
			true
		);

		/*
		 * The script needs to know which mode is live, because an event reaches
		 * GA4 by a different route in each: a dataLayer push is enough for GTM,
		 * while gtag.js only sends what is handed to `gtag('event', ...)`.
		 */
		wp_add_inline_script(
			'gcalls-measurement',
			'window.gcallsMeasurement = ' . wp_json_encode(
				array(
					'mode'   => Gcalls_Measurement_Settings::mode(),
					'origin' => home_url( '/' ),
					/*
					 * Handed over rather than duplicated in the script, so a key
					 * added here cannot be missed by client-side navigations.
					 */
					'campaignParams' => self::CAMPAIGN_PARAMS,
				)
			) . ';',
			'before'
		);
	}

	/**
	 * Query parameters that may be carried through to GA4.
	 *
	 * WHY AN ALLOWLIST AND NOT "STRIP EVERYTHING"
	 * -------------------------------------------
	 * GA4 derives campaign attribution from the `page_location` it is given, not
	 * from the browser's own URL. Overriding `page_location` with a query-free
	 * URL — which is what 0.2.0 did — therefore throws away every utm_* value and
	 * every Google click id, and all paid and campaign traffic silently lands in
	 * reports as direct/organic. That is a worse failure than the one it was
	 * guarding against, because it is invisible: the events still arrive.
	 *
	 * So the rule is not "no query string", it is "only these keys". Each one is
	 * campaign metadata by definition — authored by marketing or appended by
	 * Google's own auto-tagging — and none of them is a field a visitor types.
	 * Anything not on this list (`?email=`, `?phone=`, a session token, a random
	 * crafted parameter) never reaches Google.
	 *
	 * `_gl` is the cross-domain linker parameter; dropping it would split one
	 * visitor's session in two the moment they cross a domain boundary.
	 *
	 * This list is the single source of truth: it is handed to the front-end
	 * script too, so client-side navigations filter on exactly the same keys.
	 */
	public const CAMPAIGN_PARAMS = array(
		// Manual tagging.
		'utm_source',
		'utm_medium',
		'utm_campaign',
		'utm_term',
		'utm_content',
		'utm_id',
		'utm_source_platform',
		'utm_creative_format',
		'utm_marketing_tactic',
		// Google click / ad identifiers (auto-tagging).
		'gclid',
		'gclsrc',
		'dclid',
		'gbraid',
		'wbraid',
		'gad_source',
		'srsltid',
		// Cross-domain session linker.
		'_gl',
	);

	/** gcalls-crm's ThankYou::SLUG route; the JS pageTypeFromPath() carries the same path. */
	public const THANK_YOU_PATH = '/cam-on-dang-ky/';

	/** Longest campaign value passed through; real ones are far shorter. */
	private const MAX_PARAM_LENGTH = 100;

	/**
	 * Whether one allowlisted value is safe to forward.
	 *
	 * Belt and braces. The keys above are campaign metadata, but anyone can
	 * craft a link — `?utm_source=someone@example.com` would otherwise put a
	 * real address into GA4 under a legitimate-looking key. A value that looks
	 * like an email or a phone number is dropped rather than cleaned, because a
	 * half-redacted campaign value is not worth keeping and silently altering
	 * one would corrupt the attribution it exists to carry.
	 */
	public static function is_safe_param_value( string $value ): bool {
		if ( '' === $value || strlen( $value ) > self::MAX_PARAM_LENGTH ) {
			return false;
		}
		// Control characters.
		if ( preg_match( '/[\x00-\x1f\x7f]/', $value ) ) {
			return false;
		}
		// Anything shaped like an email address.
		if ( preg_match( '/[^\s@]+@[^\s@]+\.[^\s@]+/', $value ) ) {
			return false;
		}
		// A run of digits long enough to be a phone number.
		if ( preg_match( '/\d{9,}/', (string) preg_replace( '/[\s.()+-]/', '', $value ) ) ) {
			return false;
		}

		return true;
	}

	/**
	 * The allowlisted campaign parameters on this request, canonically ordered.
	 *
	 * Ordered by CAMPAIGN_PARAMS rather than by how they appeared in the URL, so
	 * the same visit always produces a byte-identical `page_location`.
	 */
	public static function campaign_query(): array {
		$out = array();

		foreach ( self::CAMPAIGN_PARAMS as $key ) {
			if ( ! isset( $_GET[ $key ] ) ) { // phpcs:ignore WordPress.Security.NonceVerification.Recommended -- read-only, no state change.
				continue;
			}

			$raw = wp_unslash( $_GET[ $key ] ); // phpcs:ignore WordPress.Security.NonceVerification.Recommended, WordPress.Security.ValidatedSanitizedInput.InputNotSanitized -- validated below.
			if ( ! is_string( $raw ) ) {
				continue;
			}

			$value = sanitize_text_field( $raw );
			if ( self::is_safe_param_value( $value ) ) {
				$out[ $key ] = $value;
			}
		}

		return $out;
	}

	/**
	 * The URL handed to GA4: this page's path plus campaign parameters only.
	 *
	 * Never `document.location.href`, which is what gtag would use by itself.
	 */
	public static function page_location(): string {
		$url   = home_url( self::current_path() );
		$query = self::campaign_query();

		return $query ? $url . '?' . http_build_query( $query ) : $url;
	}

	/**
	 * The referrer handed to GA4 as page_referrer, filtered like page_location.
	 *
	 * Left alone, gtag sends `document.referrer` verbatim. For a same-site
	 * referrer that is the previous page's full URL — `/lien-he/?email=…` would
	 * travel to GA4 on the NEXT page's first hit. Read from the Referer header,
	 * which the browser derives under the same referrer policy as
	 * `document.referrer`.
	 */
	public static function page_referrer(): string {
		$raw = isset( $_SERVER['HTTP_REFERER'] ) ? (string) wp_unslash( $_SERVER['HTTP_REFERER'] ) : ''; // phpcs:ignore WordPress.Security.ValidatedSanitizedInput.InputNotSanitized -- reduced below.

		return self::clean_referrer( $raw );
	}

	/**
	 * Same site: origin + path + allowlisted campaign parameters (the rule of
	 * page_location). Another site: its origin only — GA4 attributes a referral
	 * by host, and a foreign path or query can carry anything. A non-web
	 * referrer (android-app://…) keeps scheme + host, which is what GA4 uses
	 * to name the app. Anything unparseable becomes ''.
	 */
	public static function clean_referrer( string $raw ): string {
		$raw = trim( $raw );
		if ( '' === $raw || strlen( $raw ) > 2048 ) {
			return '';
		}
		$p = wp_parse_url( $raw );
		if ( ! is_array( $p ) || empty( $p['scheme'] ) || empty( $p['host'] ) ) {
			return '';
		}
		$scheme = strtolower( (string) $p['scheme'] );
		$host   = strtolower( (string) $p['host'] );
		if ( ! preg_match( '/^[a-z0-9.-]+$/', $host ) ) {
			return '';
		}
		$origin = $scheme . '://' . $host . ( isset( $p['port'] ) ? ':' . (int) $p['port'] : '' );

		if ( 'http' !== $scheme && 'https' !== $scheme ) {
			return preg_match( '/^[a-z][a-z0-9+.-]*$/', $scheme ) ? $origin . '/' : '';
		}

		$home      = wp_parse_url( home_url( '/' ) );
		$home_host = strtolower( (string) ( $home['host'] ?? '' ) );
		$home_port = isset( $home['port'] ) ? (int) $home['port'] : null;
		$same      = $host === $home_host && ( isset( $p['port'] ) ? (int) $p['port'] : null ) === $home_port;
		if ( ! $same ) {
			return $origin . '/';
		}

		$path = isset( $p['path'] ) && '' !== $p['path'] ? (string) $p['path'] : '/';
		$args = array();
		if ( ! empty( $p['query'] ) ) {
			parse_str( (string) $p['query'], $args );
		}
		$out = array();
		foreach ( self::CAMPAIGN_PARAMS as $key ) {
			if ( isset( $args[ $key ] ) && is_string( $args[ $key ] ) ) {
				$value = sanitize_text_field( $args[ $key ] );
				if ( self::is_safe_param_value( $value ) ) {
					$out[ $key ] = $value;
				}
			}
		}

		return $origin . $path . ( $out ? '?' . http_build_query( $out ) : '' );
	}

	/** This request's path, without the query string. */
	private static function current_path(): string {
		$path = wp_parse_url( home_url( add_query_arg( array() ) ), PHP_URL_PATH );

		return is_string( $path ) && '' !== $path ? $path : '/';
	}

	/**
	 * Page-level variables shared by every event on the page.
	 *
	 * Everything here is categorical and derived from the route — never from a
	 * query string, a cookie, a logged-in identity or anything a visitor typed.
	 * `page_path` is taken from the resolved request path only, with the query
	 * string dropped, so a crafted `?email=` can never reach the dataLayer.
	 */
	public static function page_context(): array {
		return array(
			'page_type' => self::page_type(),
			'page_path' => self::current_path(),
			'language'  => self::language(),
		);
	}

	/**
	 * A small, stable vocabulary — NOT the WordPress template name.
	 *
	 * Reports group on this, so the values must stay comparable over time even
	 * as templates are renamed or a route moves between the Shell and the theme.
	 */
	private static function page_type(): string {
		/*
		 * The CRM's thank-you page is a virtual route (a rewrite to a query var,
		 * no post). WordPress resolves an otherwise empty query as the front
		 * page, so is_front_page() is true there and 0.4.0 reported it as
		 * 'home'. Checked first, by path; a disabled route 404s and stays
		 * not_found.
		 */
		if ( self::THANK_YOU_PATH === self::current_path() ) {
			return is_404() ? 'not_found' : 'thank_you';
		}
		if ( is_front_page() ) {
			return 'home';
		}
		if ( is_singular( 'post' ) ) {
			return 'blog_post';
		}
		if ( is_home() || is_category() || is_tag() || is_archive() || is_search() ) {
			return 'blog';
		}
		if ( is_404() ) {
			return 'not_found';
		}

		if ( is_page() ) {
			$path = self::current_path();

			foreach ( array(
				'/lien-he/'    => 'contact',
				'/san-pham/'   => 'product_hub',
				'/giai-phap/'  => 'solution_hub',
				'/tich-hop/'   => 'integration',
				'/nganh/'      => 'industry',
				'/tai-nguyen/' => 'resource',
				'/bang-gia/'   => 'pricing',
				'/cong-ty/'    => 'company',
			) as $prefix => $type ) {
				if ( str_starts_with( $path, $prefix ) ) {
					return $type;
				}
			}

			return 'page';
		}

		return 'other';
	}

	/**
	 * The Polylang language slug, falling back to the site locale's prefix.
	 *
	 * gcalls.co publishes Vietnamese only today; this reads the real value
	 * rather than hard-coding 'vi' so the switcher work cannot silently make
	 * every report say Vietnamese.
	 */
	private static function language(): string {
		if ( function_exists( 'pll_current_language' ) ) {
			$lang = pll_current_language( 'slug' );
			if ( is_string( $lang ) && '' !== $lang ) {
				return $lang;
			}
		}

		return substr( (string) get_locale(), 0, 2 ) ?: 'vi';
	}
}
