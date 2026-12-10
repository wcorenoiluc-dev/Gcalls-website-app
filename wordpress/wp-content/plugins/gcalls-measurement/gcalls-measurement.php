<?php
/**
 * Plugin Name: Gcalls Measurement
 * Description: Connects gcalls.co to GA4 — via Google Tag Manager or straight to GA4 — and emits a PII-free dataLayer (CTA, phone, messenger, zalo, SPA page_view). Inert until an ID is configured.
 * Version:           0.4.2
 * Requires at least: 6.0
 * Requires PHP: 8.0
 * Author: Gcalls
 * License: GPL-2.0-or-later
 * Text Domain: gcalls-measurement
 *
 * WHY A SEPARATE PLUGIN
 * ---------------------
 * Measurement is deliberately NOT part of gcalls-react-shell, gcalls-core or
 * the theme. Those three ship on their own release cadences and are each owned
 * by a different lane; folding a tag loader into any of them would couple an
 * analytics change to a product release and make "turn tracking off" mean
 * "roll back the website". As its own plugin, the entire measurement surface
 * has a one-click rollback (deactivate) that touches nothing else.
 *
 * SAFETY POSTURE
 * --------------
 * - With no container ID configured the plugin outputs NOTHING. Shipping it
 *   ahead of the Google-side setup is a no-op, not a half-installed tag.
 * - It refuses to emit on any non-public surface (admin, login, REST, cron,
 *   feeds, previews, 404s are still public so they DO emit).
 * - Nothing it pushes to the dataLayer is derived from user input. See
 *   assets/js/gcalls-measurement.js for the PII rules that govern every push.
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

define( 'GCALLS_MEASUREMENT_VERSION', '0.4.2' );
define( 'GCALLS_MEASUREMENT_FILE', __FILE__ );
define( 'GCALLS_MEASUREMENT_DIR', plugin_dir_path( __FILE__ ) );
define( 'GCALLS_MEASUREMENT_URL', plugin_dir_url( __FILE__ ) );

require_once GCALLS_MEASUREMENT_DIR . 'includes/class-gcalls-measurement-settings.php';
require_once GCALLS_MEASUREMENT_DIR . 'includes/class-gcalls-measurement.php';

add_action(
	'plugins_loaded',
	function () {
		Gcalls_Measurement_Settings::init();
		Gcalls_Measurement::init();
	}
);
