<?php
/**
 * Plugin Name: Gcalls P2 fixture harness
 * Description: FIXTURE ONLY. Drives the A–P media matrix with real attachments.
 *
 * Mounted as an mu-plugin by wordpress/fixture/boot.sh; never inside a shipped
 * plugin, so it cannot reach a release ZIP.
 *
 * It writes through `Schema::sanitize()` and `Store` — the same path the REST
 * editor uses — so a case that passes here passes because the product accepted
 * it, not because the harness wrote a row directly. Every case is applied to a
 * real composite group on a real route and published, then read back by the
 * browser from the public page.
 *
 * Reached at /?gcalls_p2=<case>, /?gcalls_p2_reset=1, /?gcalls_p2_state=1
 */

declare( strict_types = 1 );

use Gcalls\ContentStudio\Manifest;
use Gcalls\ContentStudio\Schema;
use Gcalls\ContentStudio\Store;

if ( ! defined( 'ABSPATH' ) ) { exit; }

/** The group every case is applied to: the home hero, five layers and a stage. */
const GCALLS_P2_ROUTE   = 'home';
const GCALLS_P2_SECTION = 'hero';
const GCALLS_P2_WHOLE   = 'stageVisual';

/** Layer keys in contract order. `heroImage` is the legacy main-dashboard slot. */
function gcalls_p2_layers(): array {
	return array( 'heroImage', 'recordingCard', 'kpiCard', 'incomingCallCard', 'dialPad' );
}

add_action( 'wp_loaded', static function (): void {
	if ( isset( $_GET['gcalls_p2_reset'] ) ) {
		header( 'Content-Type: application/json; charset=utf-8' );
		echo wp_json_encode( gcalls_p2_reset(), JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE );
		exit;
	}
	if ( isset( $_GET['gcalls_p2_state'] ) ) {
		header( 'Content-Type: application/json; charset=utf-8' );
		echo wp_json_encode( gcalls_p2_state(), JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE );
		exit;
	}
	if ( ! isset( $_GET['gcalls_p2'] ) ) { return; }
	header( 'Content-Type: application/json; charset=utf-8' );
	echo wp_json_encode( gcalls_p2_apply( sanitize_key( (string) $_GET['gcalls_p2'] ) ), JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE );
	exit;
} );

/**
 * A real attachment of the requested kind, reused across cases.
 *
 * Reused rather than recreated: sixteen cases each making fresh attachments
 * would leave sixteen sets of generated sizes behind and make "did the page
 * change?" depend on which run you were in.
 */
function gcalls_p2_attachment( string $kind ): int {
	$filename = "p2-{$kind}." . ( 'unsupported' === $kind ? 'gif' : $kind );
	$existing = get_posts( array(
		'post_type' => 'attachment', 'post_status' => 'inherit',
		'title' => $filename, 'posts_per_page' => 1, 'fields' => 'ids',
	) );
	if ( ! empty( $existing[0] ) ) { return (int) $existing[0]; }

	$bytes = gcalls_m7_bytes( 'unsupported' === $kind ? 'gif' : $kind );
	$upload = wp_upload_bits( $filename, null, $bytes );
	if ( ! empty( $upload['error'] ) ) { return 0; }
	$type = wp_check_filetype( $filename );
	$id = wp_insert_attachment( array(
		'post_mime_type' => $type['type'] ?: 'application/octet-stream',
		'post_title'     => $filename,
		'post_status'    => 'inherit',
	), $upload['file'] );
	if ( is_wp_error( $id ) || ! $id ) { return 0; }
	require_once ABSPATH . 'wp-admin/includes/image.php';
	wp_update_attachment_metadata( $id, wp_generate_attachment_metadata( $id, $upload['file'] ) );
	return (int) $id;
}

/** One slot's field values, as the editor would submit them. */
function gcalls_p2_slot( string $key, ?int $attachment, string $mode = 'contain', array $extra = array() ): array {
	$out = array(
		$key                 => null === $attachment ? null : array( 'id' => $attachment ),
		$key . 'Alt'         => null === $attachment ? '' : 'Ảnh kiểm thử ' . $key,
		$key . 'DisplayMode' => $mode,
		$key . 'VisualMode'  => null === $attachment ? 'default' : 'media',
		$key . 'FocalX'      => 'cover' === $mode ? 25 : 50,
		$key . 'FocalY'      => 'cover' === $mode ? 75 : 50,
	);
	return array_merge( $out, $extra );
}

/** Every layer set to its default (no image). */
function gcalls_p2_default_layers(): array {
	$fields = array();
	foreach ( gcalls_p2_layers() as $key ) {
		// `heroImage` is the legacy slot: no display mode, no focal, no
		// visual mode. Writing those keys would invent siblings it never had.
		$fields = array_merge( $fields, 'heroImage' === $key
			? array( 'heroImage' => null, 'heroImageAlt' => '', 'heroImageDecorative' => false )
			: gcalls_p2_slot( $key, null ) );
	}
	return $fields;
}

function gcalls_p2_layer_fields( string $key, ?int $attachment, string $mode = 'contain' ): array {
	if ( 'heroImage' === $key ) {
		return array(
			'heroImage'    => null === $attachment ? null : array( 'id' => $attachment ),
			'heroImageAlt' => null === $attachment ? '' : 'Ảnh kiểm thử dashboard chính',
		);
	}
	return gcalls_p2_slot( $key, $attachment, $mode );
}

/**
 * Applies one matrix case and publishes it.
 *
 * @return array<string, mixed>
 */
function gcalls_p2_apply( string $case ): array {
	$png  = gcalls_p2_attachment( 'png' );
	$jpg  = gcalls_p2_attachment( 'jpg' );
	$webp = gcalls_p2_attachment( 'webp' );
	$gif  = gcalls_p2_attachment( 'unsupported' );

	$layers = gcalls_p2_layers();
	$fields = gcalls_p2_default_layers();
	$fields = array_merge( $fields, gcalls_p2_slot( GCALLS_P2_WHOLE, null ) );
	$note   = '';
	$deleted = null;

	switch ( $case ) {
		case 'a': // default whole + default children
			$note = 'every slot at its default';
			break;

		case 'b': // whole custom image, over CONFIGURED children
			/*
			 * The children are configured here on purpose. A whole image over
			 * empty children would render the same picture either way, so it
			 * would prove nothing about precedence — and case C, which removes
			 * the whole and expects the children back, would have nothing to
			 * come back to.
			 */
			foreach ( $layers as $key ) { $fields = array_merge( $fields, gcalls_p2_layer_fields( $key, $jpg ) ); }
			$fields = array_merge( $fields, gcalls_p2_slot( GCALLS_P2_WHOLE, $png ) );
			$note = 'whole active over five configured children';
			break;

		case 'c': // remove whole (children configured underneath)
			foreach ( $layers as $key ) { $fields = array_merge( $fields, gcalls_p2_layer_fields( $key, $jpg ) ); }
			$fields = array_merge( $fields, gcalls_p2_slot( GCALLS_P2_WHOLE, null ) );
			$note = 'whole removed, five configured children restored';
			break;

		case 'd': // one child custom image
			$fields = array_merge( $fields, gcalls_p2_layer_fields( 'kpiCard', $png ) );
			$note = 'one child replaced, four on their mockups';
			break;

		case 'e': // multiple child custom images
			foreach ( array( 'kpiCard', 'dialPad', 'recordingCard' ) as $key ) {
				$fields = array_merge( $fields, gcalls_p2_layer_fields( $key, $png ) );
			}
			$note = 'three children replaced';
			break;

		case 'f': // mixed custom/default children
			$fields = array_merge( $fields, gcalls_p2_layer_fields( 'heroImage', $jpg ) );
			$fields = array_merge( $fields, gcalls_p2_layer_fields( 'dialPad', $webp ) );
			$note = 'two children replaced, three default';
			break;

		case 'g': // contain
			$fields = array_merge( $fields, gcalls_p2_slot( GCALLS_P2_WHOLE, $png, 'contain' ) );
			$note = 'whole, contain';
			break;

		case 'h': // cover + focal point
			$fields = array_merge( $fields, gcalls_p2_slot( GCALLS_P2_WHOLE, $png, 'cover' ) );
			$note = 'whole, cover with focal 25/75';
			break;

		case 'i': // natural
			$fields = array_merge( $fields, gcalls_p2_slot( GCALLS_P2_WHOLE, $png, 'natural' ) );
			$note = 'whole, natural';
			break;

		case 'j': // deleted attachment
			$doomed = gcalls_p2_attachment( 'png' );
			$fields = array_merge( $fields, gcalls_p2_slot( GCALLS_P2_WHOLE, $doomed ) );
			foreach ( $layers as $key ) { $fields = array_merge( $fields, gcalls_p2_layer_fields( $key, $jpg ) ); }
			$deleted = $doomed;
			$note = 'whole points at an attachment deleted after the save';
			break;

		case 'k': // unsupported MIME on the whole
			$fields = array_merge( $fields, gcalls_p2_slot( GCALLS_P2_WHOLE, $gif ) );
			foreach ( $layers as $key ) { $fields = array_merge( $fields, gcalls_p2_layer_fields( $key, $jpg ) ); }
			$note = 'whole is a GIF, which is not publishable';
			break;

		case 'l': // blocked attachment
			$blocked = gcalls_p2_blocked_attachment();
			$fields  = array_merge( $fields, gcalls_p2_slot( GCALLS_P2_WHOLE, $blocked ) );
			foreach ( $layers as $key ) { $fields = array_merge( $fields, gcalls_p2_layer_fields( $key, $jpg ) ); }
			$note = 'whole is a PII-blocked filename';
			break;

		case 'm': // reset one child
			foreach ( $layers as $key ) { $fields = array_merge( $fields, gcalls_p2_layer_fields( $key, $jpg ) ); }
			$fields = array_merge( $fields, gcalls_p2_layer_fields( 'kpiCard', null ) );
			$note = 'one child reset to its mockup, four still replaced';
			break;

		case 'n': // reset entire group
			$note = 'entire group back to defaults';
			break;

		default:
			return array( 'case' => $case, 'applied' => false, 'error' => 'unknown case' );
	}

	/*
	 * The section's own defaults underneath the media fields.
	 *
	 * A publish enforces `required` on the whole section, and the hero's
	 * heading is required — so a payload of nothing but pictures is rejected,
	 * exactly as it would be from the editor. Starting from the defaults means
	 * each case changes the pictures and nothing else, which is also what makes
	 * "did the default output change?" answerable.
	 */
	$fields = array_merge( Manifest::defaults( GCALLS_P2_ROUTE, GCALLS_P2_SECTION ), $fields );

	$store = new Store();
	[ $clean, $errors ] = Schema::sanitize( GCALLS_P2_ROUTE, GCALLS_P2_SECTION, $fields );
	$store->save_draft( GCALLS_P2_ROUTE, GCALLS_P2_SECTION, $clean, 1, null );
	[ $ok, $publish_errors ] = $store->publish( GCALLS_P2_ROUTE, 1, null );

	/*
	 * The deletion happens AFTER the publish, on purpose: case J is about a row
	 * that was valid when it was written and is not any more, which is the only
	 * way the live site ever meets a deleted attachment.
	 */
	if ( null !== $deleted ) {
		wp_delete_attachment( $deleted, true );
	}

	return array(
		'case'           => $case,
		'note'           => $note,
		'applied'        => true,
		'published'      => (bool) $ok,
		'sanitizeErrors' => $errors,
		'publishErrors'  => $publish_errors,
		'storedKeys'     => array_keys( $clean ),
	);
}

/** An attachment whose filename is on the manifest's PII block list. */
function gcalls_p2_blocked_attachment(): int {
	$blocked = Manifest::blocked_media();
	if ( empty( $blocked ) ) { return 0; }
	$name = (string) $blocked[0];
	$existing = get_posts( array(
		'post_type' => 'attachment', 'post_status' => 'inherit',
		'title' => $name, 'posts_per_page' => 1, 'fields' => 'ids',
	) );
	if ( ! empty( $existing[0] ) ) { return (int) $existing[0]; }
	$ext = strtolower( (string) pathinfo( $name, PATHINFO_EXTENSION ) );
	$upload = wp_upload_bits( $name, null, gcalls_m7_bytes( in_array( $ext, array( 'png', 'jpg', 'webp' ), true ) ? $ext : 'png' ) );
	if ( ! empty( $upload['error'] ) ) { return 0; }
	$type = wp_check_filetype( $name );
	$id = wp_insert_attachment( array(
		'post_mime_type' => $type['type'] ?: 'image/png',
		'post_title'     => $name,
		'post_status'    => 'inherit',
	), $upload['file'] );
	return is_wp_error( $id ) ? 0 : (int) $id;
}

/** Published values for the group, so a test can prove children were preserved. */
function gcalls_p2_state(): array {
	$store     = new Store();
	$published = $store->published( GCALLS_P2_ROUTE );
	$section   = $published['sections'][ GCALLS_P2_SECTION ] ?? array();
	$out       = array( 'whole' => null, 'layers' => array() );
	$out['whole'] = $section[ GCALLS_P2_WHOLE ] ?? null;
	foreach ( gcalls_p2_layers() as $key ) {
		$out['layers'][ $key ] = array(
			'value' => $section[ $key ] ?? null,
			'alt'   => $section[ $key . 'Alt' ] ?? null,
		);
	}
	return $out;
}

function gcalls_p2_reset(): array {
	$store = new Store();
	$store->restore_defaults( GCALLS_P2_ROUTE, GCALLS_P2_SECTION, 1 );
	return array( 'reset' => true, 'state' => gcalls_p2_state() );
}
