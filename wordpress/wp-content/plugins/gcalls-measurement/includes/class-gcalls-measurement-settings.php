<?php
/**
 * The single source of truth for the GTM container ID.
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
 * The container ID is NOT a secret — it ships in the HTML of every page — but
 * it is configuration, so it lives in one place and is validated on the way in.
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class Gcalls_Measurement_Settings {

	const OPTION_CONTAINER_ID = 'gcalls_measurement_container_id';
	const OPTION_TRACK_ADMINS = 'gcalls_measurement_track_logged_in';

	public static function init(): void {
		add_action( 'admin_menu', array( __CLASS__, 'register_menu' ) );
		add_action( 'admin_init', array( __CLASS__, 'register_settings' ) );
	}

	/**
	 * The configured container ID, or '' when measurement is switched off.
	 *
	 * Returning '' is the inert state the whole plugin keys on.
	 */
	public static function container_id(): string {
		if ( defined( 'GCALLS_GTM_ID' ) && is_string( GCALLS_GTM_ID ) ) {
			return self::sanitize_container_id( GCALLS_GTM_ID );
		}

		$stored = get_option( self::OPTION_CONTAINER_ID, '' );
		$value  = apply_filters( self::OPTION_CONTAINER_ID, $stored );

		return self::sanitize_container_id( is_string( $value ) ? $value : '' );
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

		$pinned = defined( 'GCALLS_GTM_ID' );
		$active = self::container_id();
		?>
		<div class="wrap">
			<h1><?php esc_html_e( 'Gcalls Measurement', 'gcalls-measurement' ); ?></h1>

			<p>
				<?php
				echo $active
					? esc_html__( 'Status: active — GTM is loading on public pages.', 'gcalls-measurement' )
					: esc_html__( 'Status: inert — no container ID, nothing is added to any page.', 'gcalls-measurement' );
				?>
			</p>

			<?php if ( $pinned ) : ?>
				<p><em><?php esc_html_e( 'The container ID is pinned by the GCALLS_GTM_ID constant in wp-config.php and cannot be changed here.', 'gcalls-measurement' ); ?></em></p>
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
								<?php disabled( $pinned ); ?>
								value="<?php echo esc_attr( get_option( self::OPTION_CONTAINER_ID, '' ) ); ?>"
							/>
							<p class="description"><?php esc_html_e( 'Leave empty to switch all measurement off.', 'gcalls-measurement' ); ?></p>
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
