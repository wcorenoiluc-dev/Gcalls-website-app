<?php
// Uninstall keeps every lead unless the owner explicitly opts in, because leads
// may not yet be in HubSpot. Opt in: define( 'GCALLS_CRM_UNINSTALL_DELETE_DATA', true ).
defined( 'WP_UNINSTALL_PLUGIN' ) || exit;

wp_clear_scheduled_hook( 'gcalls_crm_run_jobs' );

if ( ! defined( 'GCALLS_CRM_UNINSTALL_DELETE_DATA' ) || true !== GCALLS_CRM_UNINSTALL_DELETE_DATA ) {
	return;
}

global $wpdb;
foreach ( array( 'leads', 'events', 'jobs', 'audit', 'rate' ) as $t ) {
	$wpdb->query( 'DROP TABLE IF EXISTS ' . $wpdb->prefix . 'gcalls_crm_' . $t ); // phpcs:ignore
}
foreach ( array( 'gcalls_crm_settings', 'gcalls_crm_secrets', 'gcalls_crm_db_version', 'gcalls_crm_rate_salt', 'gcalls_crm_rewrite', 'gcalls_crm_lark_schema_before' ) as $o ) {
	delete_option( $o );
}
foreach ( wp_roles()->roles as $name => $_ ) {
	$role = get_role( $name );
	foreach ( array( 'view_gcalls_crm', 'manage_gcalls_crm', 'sync_gcalls_lark', 'sync_gcalls_hubspot', 'delete_gcalls_pii', 'manage_gcalls_settings' ) as $cap ) {
		$role && $role->remove_cap( $cap );
	}
}
