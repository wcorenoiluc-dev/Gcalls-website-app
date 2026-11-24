<?php
/**
 * Plugin Name:       Gcalls CRM
 * Description:       Consultation leads: local storage, customer confirmation email, Lark Base sync, manual HubSpot sync and guarded PII deletion.
 * Version:           0.1.0
 * Requires at least: 6.4
 * Requires PHP:      8.1
 * Author:            Gcalls
 * Text Domain:       gcalls-crm
 * License:           GPL-2.0-or-later
 */

defined( 'ABSPATH' ) || exit;

define( 'GCALLS_CRM_VERSION', '0.1.0' );
define( 'GCALLS_CRM_FILE', __FILE__ );
define( 'GCALLS_CRM_DIR', __DIR__ );

foreach ( array( 'schema', 'audit', 'secrets', 'settings', 'leads', 'jobs', 'mailer', 'lark', 'hubspot', 'rest', 'thankyou', 'admin' ) as $gcalls_crm_part ) {
	require_once GCALLS_CRM_DIR . '/includes/class-' . $gcalls_crm_part . '.php';
}
unset( $gcalls_crm_part );

register_activation_hook( __FILE__, array( \GcallsCrm\Schema::class, 'activate' ) );
register_deactivation_hook( __FILE__, array( \GcallsCrm\Jobs::class, 'unschedule' ) );

add_action( 'plugins_loaded', array( \GcallsCrm\Schema::class, 'maybe_upgrade' ) );
\GcallsCrm\Rest::init();
\GcallsCrm\Jobs::init();
\GcallsCrm\ThankYou::init();
if ( is_admin() ) {
	\GcallsCrm\Admin::init();
}
