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
			 * page_type and language ride along as event parameters. To report on
			 * them, register each as a custom dimension in GA4
			 * (Admin -> Custom definitions); until then they are collected but
			 * not groupable.
			 */
			$ga4      = Gcalls_Measurement_Settings::ga4_id();
			$location = self::page_location();
			?>
<script async src="https://www.googletagmanager.com/gtag/js?id=<?php echo rawurlencode( $ga4 ); ?>"></script>
<script>
window.gtag = window.gtag || function(){window.dataLayer.push(arguments);};
gtag('js', new Date());
gtag('config', <?php echo wp_json_encode( $ga4 ); // phpcs:ignore WordPress.Security.EscapeOutput ?>, {
  page_path: <?php echo wp_json_encode( $page['page_path'] ); // phpcs:ignore WordPress.Security.EscapeOutput ?>,
  page_location: <?php echo wp_json_encode( $location ); // phpcs:ignore WordPress.Security.EscapeOutput ?>,
  page_type: <?php echo wp_json_encode( $page['page_type'] ); // phpcs:ignore WordPress.Security.EscapeOutput ?>,
  language: <?php echo wp_json_encode( $page['language'] ); // phpcs:ignore WordPress.Security.EscapeOutput ?>
});
</script>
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
