<?php
/**
 * The single source of truth for the measurement IDs and the delivery mode.
 *
 * Three layers, highest priority first:
 *
 *   1. the `GCALLS_GTM_ID` PHP constant (wp-config.php) — for environments that
 *      must be pinned and must not be editable from wp-admin;
 *   2. the `gcalls_measurement_container_id` filter — for a mu-plugin override;
 *   3. the `gcalls_measurement_container_id` option — what the settings screen
 *      writes, and the normal case.
 *
 * There is intentionally no fourth place. A container ID appearing anywhere
 * else in the codebase (a template, a React bundle, a hard-coded snippet) is a
 * bug: it is how a site ends up loading GTM twice.
 *
 * The same three layers apply to the GA4 Measurement ID (`GCALLS_GA4_ID` /
 * `gcalls_measurement_ga4_id`).
 *
 * TWO MODES, NEVER BOTH
 * ---------------------
 * The site can be measured either through a GTM container or by talking to GA4
 * directly with gtag.js. `mode()` picks exactly one:
 *
 *   - a GTM container ID set  -> 'gtm'  (GA4 is configured inside the container)
 *   - only a GA4 ID set       -> 'ga4'  (gtag.js loaded directly, no container)
 *   - neither                 -> ''     (inert: the plugin emits nothing)
 *
 * GTM wins when both are set, and the GA4 ID is then ignored rather than also
 * loaded. Loading both is the classic way to get two page_views for every page:
 * gtag.js would send one and the container's GA4 tag another, and the resulting
 * session and bounce numbers are wrong in a way that is not obvious from a
 * report. The settings screen says so when both fields are filled.
 *
 * Neither ID is a secret — both ship in the HTML of every page — but they are
 * configuration, so they live in one place and are validated on the way in.
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class Gcalls_Measurement_Settings {

	const OPTION_CONTAINER_ID = 'gcalls_measurement_container_id';
	const OPTION_GA4_ID       = 'gcalls_measurement_ga4_id';
	const OPTION_TRACK_ADMINS = 'gcalls_measurement_track_logged_in';

	public static function init(): void {
		add_action( 'admin_menu', array( __CLASS__, 'register_menu' ) );
		add_action( 'admin_init', array( __CLASS__, 'register_settings' ) );
	}

	/** The configured GTM container ID, or '' if there is none. */
	public static function container_id(): string {
		if ( defined( 'GCALLS_GTM_ID' ) && is_string( GCALLS_GTM_ID ) ) {
			return self::sanitize_container_id( GCALLS_GTM_ID );
		}

		$stored = get_option( self::OPTION_CONTAINER_ID, '' );
		$value  = apply_filters( self::OPTION_CONTAINER_ID, $stored );

		return self::sanitize_container_id( is_string( $value ) ? $value : '' );
	}

	/** The configured GA4 Measurement ID, or '' if there is none. */
	public static function ga4_id(): string {
		if ( defined( 'GCALLS_GA4_ID' ) && is_string( GCALLS_GA4_ID ) ) {
			return self::sanitize_ga4_id( GCALLS_GA4_ID );
		}

		$stored = get_option( self::OPTION_GA4_ID, '' );
		$value  = apply_filters( self::OPTION_GA4_ID, $stored );

		return self::sanitize_ga4_id( is_string( $value ) ? $value : '' );
	}

	/**
	 * How this site is measured: 'gtm', 'ga4', or '' for inert.
	 *
	 * This is the one function the rest of the plugin asks. Everything else —
	 * what goes in the head, what the tracking script does with an event — is
	 * derived from it, so the two modes cannot both be live at once.
	 */
	public static function mode(): string {
		if ( '' !== self::container_id() ) {
			return 'gtm';
		}
		if ( '' !== self::ga4_id() ) {
			return 'ga4';
		}

		return '';
	}

	/**
	 * Accepts only a well-formed `G-XXXXXXXXXX`.
	 *
	 * Same reasoning as the container ID: the value is interpolated into a
	 * <script src>, so anything malformed becomes '' here rather than reaching
	 * the page — even if the option were written straight into the database.
	 */
	public static function sanitize_ga4_id( string $value ): string {
		$value = strtoupper( trim( $value ) );

		return (bool) preg_match( '/^G-[A-Z0-9]{6,16}$/', $value ) ? $value : '';
	}

	/**
	 * Accepts only a well-formed `GTM-XXXXXXX`.
	 *
	 * Anything else becomes '' rather than being passed through. A malformed ID
	 * would be interpolated into a <script src>, so this is the boundary that
	 * keeps arbitrary text out of the page even if the option were written
	 * directly in the database.
	 */
	public static function sanitize_container_id( string $value ): string {
		$value = strtoupper( trim( $value ) );

		return (bool) preg_match( '/^GTM-[A-Z0-9]{4,12}$/', $value ) ? $value : '';
	}

	/**
	 * Whether logged-in users are measured.
	 *
	 * Off by default: the people who edit the site visit it constantly, and in
	 * Vietnam-timezone traffic of this volume a handful of editors is a visible
	 * distortion of Realtime and of session counts.
	 */
	public static function track_logged_in(): bool {
		return (bool) get_option( self::OPTION_TRACK_ADMINS, false );
	}

	public static function register_settings(): void {
		register_setting(
			'gcalls_measurement',
			self::OPTION_CONTAINER_ID,
			array(
				'type'              => 'string',
				'default'           => '',
				'sanitize_callback' => array( __CLASS__, 'sanitize_container_id' ),
			)
		);
		register_setting(
			'gcalls_measurement',
			self::OPTION_GA4_ID,
			array(
				'type'              => 'string',
				'default'           => '',
				'sanitize_callback' => array( __CLASS__, 'sanitize_ga4_id' ),
			)
		);
		register_setting(
			'gcalls_measurement',
			self::OPTION_TRACK_ADMINS,
			array(
				'type'              => 'boolean',
				'default'           => false,
				'sanitize_callback' => static fn( $v ): bool => (bool) $v,
			)
		);
	}

	public static function register_menu(): void {
		add_options_page(
			__( 'Gcalls Measurement', 'gcalls-measurement' ),
			__( 'Gcalls Measurement', 'gcalls-measurement' ),
			'manage_options',
			'gcalls-measurement',
			array( __CLASS__, 'render_page' )
		);
	}

	public static function render_page(): void {
		if ( ! current_user_can( 'manage_options' ) ) {
			return;
		}

		$pinned_gtm = defined( 'GCALLS_GTM_ID' );
		$pinned_ga4 = defined( 'GCALLS_GA4_ID' );
		$mode       = self::mode();
		$both       = '' !== self::container_id() && '' !== self::ga4_id();
		?>
		<div class="wrap">
			<h1><?php esc_html_e( 'Gcalls Measurement', 'gcalls-measurement' ); ?></h1>

			<p>
				<?php
				if ( 'gtm' === $mode ) {
					printf(
						/* translators: %s: GTM container ID. */
						esc_html__( 'Status: active via Google Tag Manager (%s). Configure GA4 inside the container.', 'gcalls-measurement' ),
						esc_html( self::container_id() )
					);
				} elseif ( 'ga4' === $mode ) {
					printf(
						/* translators: %s: GA4 Measurement ID. */
						esc_html__( 'Status: active — sending straight to GA4 (%s), no Tag Manager.', 'gcalls-measurement' ),
						esc_html( self::ga4_id() )
					);
				} else {
					esc_html_e( 'Status: inert — no ID configured, nothing is added to any page.', 'gcalls-measurement' );
				}
				?>
			</p>

			<?php if ( $both ) : ?>
				<div class="notice notice-warning inline">
					<p>
						<strong><?php esc_html_e( 'Both IDs are filled in, so the GA4 Measurement ID below is being ignored.', 'gcalls-measurement' ); ?></strong>
						<?php esc_html_e( 'Tag Manager takes priority, because loading both would send two page views for every page. Add GA4 as a tag inside the container instead, or clear the container ID to send to GA4 directly.', 'gcalls-measurement' ); ?>
					</p>
				</div>
			<?php endif; ?>

			<p>
				<?php esc_html_e( 'Fill in ONE of the two fields below. Tag Manager is the more flexible choice; the GA4 field is the quickest way to get data flowing without building a container.', 'gcalls-measurement' ); ?>
			</p>

			<?php if ( $pinned_gtm || $pinned_ga4 ) : ?>
				<p><em><?php esc_html_e( 'An ID pinned by a constant in wp-config.php cannot be changed here.', 'gcalls-measurement' ); ?></em></p>
			<?php endif; ?>

			<form method="post" action="options.php">
				<?php settings_fields( 'gcalls_measurement' ); ?>
				<table class="form-table" role="presentation">
					<tr>
						<th scope="row">
							<label for="gcalls-gtm-id"><?php esc_html_e( 'GTM container ID', 'gcalls-measurement' ); ?></label>
						</th>
						<td>
							<input
								name="<?php echo esc_attr( self::OPTION_CONTAINER_ID ); ?>"
								id="gcalls-gtm-id"
								type="text"
								class="regular-text code"
								placeholder="GTM-XXXXXXX"
								<?php disabled( $pinned_gtm ); ?>
								value="<?php echo esc_attr( get_option( self::OPTION_CONTAINER_ID, '' ) ); ?>"
							/>
							<p class="description"><?php esc_html_e( 'Preferred. Takes priority over the GA4 field below.', 'gcalls-measurement' ); ?></p>
						</td>
					</tr>
					<tr>
						<th scope="row">
							<label for="gcalls-ga4-id"><?php esc_html_e( 'GA4 Measurement ID', 'gcalls-measurement' ); ?></label>
						</th>
						<td>
							<input
								name="<?php echo esc_attr( self::OPTION_GA4_ID ); ?>"
								id="gcalls-ga4-id"
								type="text"
								class="regular-text code"
								placeholder="G-XXXXXXXXXX"
								<?php disabled( $pinned_ga4 ); ?>
								value="<?php echo esc_attr( get_option( self::OPTION_GA4_ID, '' ) ); ?>"
							/>
							<p class="description">
								<?php esc_html_e( 'Used only when the container ID above is empty. Found in GA4 under Admin -> Data streams -> your web stream.', 'gcalls-measurement' ); ?>
							</p>
						</td>
					</tr>
					<tr>
						<th scope="row"><?php esc_html_e( 'Switch everything off', 'gcalls-measurement' ); ?></th>
						<td>
							<p class="description"><?php esc_html_e( 'Clear both fields. The plugin then emits nothing at all.', 'gcalls-measurement' ); ?></p>
						</td>
					</tr>
					<tr>
						<th scope="row"><?php esc_html_e( 'Logged-in users', 'gcalls-measurement' ); ?></th>
						<td>
							<label>
								<input
									name="<?php echo esc_attr( self::OPTION_TRACK_ADMINS ); ?>"
									type="checkbox"
									value="1"
									<?php checked( self::track_logged_in() ); ?>
								/>
								<?php esc_html_e( 'Also measure visits from logged-in users (off by default, to keep editor traffic out of the data).', 'gcalls-measurement' ); ?>
							</label>
						</td>
					</tr>
				</table>
				<?php submit_button(); ?>
			</form>
		</div>
		<?php
	}
}
