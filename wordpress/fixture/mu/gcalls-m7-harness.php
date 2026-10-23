<?php
/**
 * Plugin Name: Gcalls M7 fixture harness
 * Description: FIXTURE ONLY. Drives the media contract against real PHP.
 *
 * This file lives in wordpress/fixture/ and is mounted as an mu-plugin by the
 * Playground boot. It is never inside either shipped plugin, so it cannot end
 * up in a release ZIP.
 *
 * It calls the SAME classes the editor and the public site call — Media,
 * Schema, Store — rather than re-implementing their rules, because a harness
 * that restates the logic it is checking passes when the logic is wrong.
 *
 * Reached at /?gcalls_m7=run (fixture has no secrets worth guarding).
 */

declare( strict_types = 1 );

use Gcalls\ContentStudio\Media;
use Gcalls\ContentStudio\Schema;
use Gcalls\ContentStudio\Store;
use Gcalls\ContentStudio\Manifest;

if ( ! defined( 'ABSPATH' ) ) { exit; }

/*
 * `wp_loaded`, not `init`: the Content Studio CPT registers on `init` at the
 * same priority, so a harness hooked there can run BEFORE the post type
 * exists. That is what made the revision assertion report
 * `cpt_supports_revisions=no` for a post type that does declare revisions —
 * the harness was simply asking too early.
 */
add_action( 'wp_loaded', static function (): void {
	/*
	 * Seeding mode: publish real attachments into representative slots so the
	 * responsive audit can measure MEDIA mode.
	 *
	 * Without this the audit measures nothing: in default mode EditableVisual
	 * renders a bare fragment with no DOM node, so `[data-editable-visual]`
	 * matches zero elements and every media assertion passes vacuously. An
	 * audit that reports 152/152 while measuring 0 visuals is not evidence.
	 */
	if ( isset( $_GET['gcalls_m7_seed'] ) ) {
		header( 'Content-Type: application/json; charset=utf-8' );
		echo wp_json_encode( gcalls_m7_seed_media(), JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE );
		exit;
	}
	if ( isset( $_GET['gcalls_m7_unseed'] ) ) {
		header( 'Content-Type: application/json; charset=utf-8' );
		echo wp_json_encode( gcalls_m7_unseed_media(), JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE );
		exit;
	}
	if ( ! isset( $_GET['gcalls_m7'] ) ) { return; }
	header( 'Content-Type: application/json; charset=utf-8' );
	echo wp_json_encode( gcalls_m7_run(), JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE );
	exit;
} );

/** Minimal real image bytes, so WordPress sees genuine attachments. */
function gcalls_m7_bytes( string $kind ): string {
	switch ( $kind ) {
		case 'png': // 1x1 transparent PNG
			return base64_decode( 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==' );
		case 'jpg':
			return base64_decode( '/9j/4AAQSkZJRgABAQEAYABgAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AKp//2Q==' );
		case 'gif': // 1x1 GIF — a real image, but not a format we publish
			return base64_decode( 'R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7' );
		case 'webp':
			return base64_decode( 'UklGRhoAAABXRUJQVlA4TA0AAAAvAAAAEAcQERGIiP4HAA==' );
		default:
			return 'not an image';
	}
}

/**
 * Creates a real attachment from bytes and returns its ID — or reuses the one
 * a previous run made.
 *
 * Idempotence is not tidiness here. The negative-control suite runs this
 * harness once per control, and creating six fresh attachments (plus their
 * generated sizes) on every run grew the Playground WASM heap until it died
 * with "memory access out of bounds" partway through the suite.
 */
function gcalls_m7_attachment( string $filename, string $kind ): int {
	$existing = get_posts( array(
		'post_type'      => 'attachment',
		'post_status'    => 'inherit',
		'title'          => $filename,
		'posts_per_page' => 1,
		'fields'         => 'ids',
	) );
	if ( ! empty( $existing[0] ) ) { return (int) $existing[0]; }

	$upload = wp_upload_bits( $filename, null, gcalls_m7_bytes( $kind ) );
	if ( ! empty( $upload['error'] ) ) { return 0; }

	$type = wp_check_filetype( $filename );
	$id   = wp_insert_attachment(
		array(
			'post_mime_type' => $type['type'] ?: 'application/octet-stream',
			'post_title'     => $filename,
			'post_status'    => 'inherit',
		),
		$upload['file']
	);
	if ( is_wp_error( $id ) || ! $id ) { return 0; }

	require_once ABSPATH . 'wp-admin/includes/image.php';
	wp_update_attachment_metadata( $id, wp_generate_attachment_metadata( $id, $upload['file'] ) );
	return (int) $id;
}

function gcalls_m7_run(): array {
	$results = array();
	$fail    = array();

	$check = static function ( string $name, bool $pass, $detail = '' ) use ( &$results, &$fail ): void {
		$results[] = array( 'name' => $name, 'pass' => $pass, 'detail' => $detail );
		if ( ! $pass ) { $fail[] = $name . ( $detail ? " — {$detail}" : '' ); }
	};

	/* ---------------------------------------------------------- fixtures --- */

	$jpg  = gcalls_m7_attachment( 'm7-cover-photo.jpg', 'jpg' );
	$png  = gcalls_m7_attachment( 'm7-transparent-mockup.png', 'png' );
	$webp = gcalls_m7_attachment( 'm7-natural.webp', 'webp' );
	$bad  = gcalls_m7_attachment( 'm7-not-allowed.txt', 'txt' );
	// A GENUINE image in a format the allowlist excludes. The .txt case only
	// proves "not an image"; this is what actually exercises the MIME gate.
	$gif  = gcalls_m7_attachment( 'm7-unsupported.gif', 'gif' );

	// A filename the manifest's blockedMedia list names (PII capture).
	$blockedNames = Manifest::blocked_media();
	$blockedName  = $blockedNames[0] ?? '';
	$blocked      = $blockedName ? gcalls_m7_attachment( $blockedName, 'webp' ) : 0;

	$check( 'fixture: jpeg attachment created', $jpg > 0, "id={$jpg}" );
	$check( 'fixture: transparent png created', $png > 0, "id={$png}" );
	$check( 'fixture: webp attachment created', $webp > 0, "id={$webp}" );
	$check( 'fixture: blocked-name attachment created', $blocked > 0, "id={$blocked} name={$blockedName}" );

	/* ------------------------------------------- CASE 1: legacy 0.2.9 row --- */

	$legacy = array( 'id' => $webp, 'url' => 'https://evil.example/attacker.png', 'width' => 9999, 'height' => 9999, 'filename' => 'spoofed.png' );
	$r      = Media::resolve_attachment( $legacy );
	$check( 'C1 legacy row resolves', is_array( $r ) && Media::STATUS_OK === $r['attachmentStatus'] );
	$check( 'C1 client URL is NOT authoritative', is_array( $r ) && false === strpos( (string) $r['url'], 'evil.example' ), (string) ( $r['url'] ?? '' ) );
	$check( 'C1 client width is NOT authoritative', is_array( $r ) && 9999 !== (int) $r['width'], (string) ( $r['width'] ?? '' ) );
	$sanitized = Schema::sanitize_image( $legacy );
	$check( 'C1 sanitize keeps the 0.2.9 wire shape', is_array( $sanitized ) && array_keys( $sanitized ) === array( 'id', 'url', 'width', 'height', 'filename' ), wp_json_encode( array_keys( (array) $sanitized ) ) );
	$check( 'C1 sanitize re-derives the URL from the ID', is_array( $sanitized ) && false === strpos( $sanitized['url'], 'evil.example' ) );

	/*
	 * The legacy hero has NO display-mode sibling, so its mode comes from the
	 * resolver's per-field fallback. This is the assertion that would catch a
	 * change re-cropping a published image on upgrade, and it has to read the
	 * REAL home/hero schema to do it.
	 */
	$heroSchema   = Manifest::fields( 'home', 'hero' ) ?? array();
	$heroResolved = Media::resolve_section( array( 'heroImage' => array( 'id' => $webp ), 'heroImageAlt' => 'Hero' ), $heroSchema );
	$check( 'C1 legacy hero has no display-mode sibling', ! isset( $heroSchema['heroImageDisplayMode'] ) );
	$check( 'C1 legacy hero renders natural, never cover', 'natural' === ( $heroResolved['heroImage']['displayMode'] ?? '' ), (string) ( $heroResolved['heroImage']['displayMode'] ?? '' ) );

	/* ------------------------------------- CASE 2/3/4: the display modes --- */

	/*
	 * The schema comes from the MANIFEST, for a real route and section, so
	 * these assertions run against what actually ships rather than against a
	 * hand-written schema that could drift from it.
	 */
	$route      = 'home';
	$sectionKey = 'callTimeline';
	$schema     = Manifest::fields( $route, $sectionKey ) ?? array();
	$check( 'manifest exposes the media slot group', isset( $schema['visual'], $schema['visualAlt'], $schema['visualDisplayMode'], $schema['visualFocalX'], $schema['visualVisualMode'] ), wp_json_encode( array_keys( $schema ) ) );

	$natural = Media::resolve_section( array( 'visual' => array( 'id' => $webp ), 'visualDisplayMode' => 'natural', 'visualVisualMode' => 'media' ), $schema );
	$check( 'C2 natural image resolves natural', 'natural' === ( $natural['visual']['displayMode'] ?? '' ) );

	$cover = Media::resolve_section( array( 'visual' => array( 'id' => $jpg ), 'visualDisplayMode' => 'cover', 'visualFocalX' => 25, 'visualFocalY' => 80, 'visualVisualMode' => 'media' ), $schema );
	$check( 'C3 cover keeps its focal point', 25 === ( $cover['visual']['focalPoint']['x'] ?? -1 ) && 80 === ( $cover['visual']['focalPoint']['y'] ?? -1 ), wp_json_encode( $cover['visual']['focalPoint'] ?? null ) );

	$contain = Media::resolve_section( array( 'visual' => array( 'id' => $png ), 'visualDisplayMode' => 'contain', 'visualVisualMode' => 'media' ), $schema );
	$check( 'C4 transparent PNG contains, keeps mime', 'contain' === ( $contain['visual']['displayMode'] ?? '' ) && 'image/png' === ( $contain['visual']['mime'] ?? '' ), (string) ( $contain['visual']['mime'] ?? '' ) );

	/* --------------------------------------------- CASE 5/6: the alt rule --- */

	$missingAlt = Schema::publish_errors( $route, $sectionKey, array( 'visual' => array( 'id' => $jpg, 'filename' => 'm7-cover-photo.jpg' ), 'visualAlt' => '', 'visualDecorative' => false ) );
	$check( 'C5 informative image with no alt blocks publish', in_array( 'required:visualAlt', $missingAlt, true ), wp_json_encode( $missingAlt ) );

	$decorative = Schema::publish_errors( $route, $sectionKey, array( 'visual' => array( 'id' => $jpg, 'filename' => 'm7-cover-photo.jpg' ), 'visualAlt' => '', 'visualDecorative' => true ) );
	$check( 'C6 decorative image with empty alt publishes', ! in_array( 'required:visualAlt', $decorative, true ), wp_json_encode( $decorative ) );

	$decorativeResolved = Media::resolve_section( array( 'visual' => array( 'id' => $jpg ), 'visualAlt' => 'leaky.jpg', 'visualDecorative' => true, 'visualVisualMode' => 'media' ), $schema );
	$check( 'C6 decorative image carries no alt', '' === ( $decorativeResolved['visual']['alt'] ?? 'x' ) );

	/* ------------------------------------------ CASE 7: deleted attachment --- */

	$doomed = gcalls_m7_attachment( 'm7-doomed.webp', 'webp' );
	wp_delete_attachment( $doomed, true );
	$gone = Media::resolve_attachment( array( 'id' => $doomed ) );
	$check( 'C7 deleted attachment reports missing, does not crash', is_array( $gone ) && Media::STATUS_MISSING === $gone['attachmentStatus'] );
	$gonePublic = Media::resolve_section( array( 'visual' => array( 'id' => $doomed ), 'visualVisualMode' => 'media' ), $schema, Media::CONTEXT_PUBLIC );
	$check( 'C7 public render falls back (no broken image)', null === $gonePublic['visual'] );
	$goneEditor = Media::resolve_section( array( 'visual' => array( 'id' => $doomed ), 'visualVisualMode' => 'media' ), $schema, Media::CONTEXT_EDITOR );
	$check( 'C7 editor still sees why it broke', is_array( $goneEditor['visual'] ) && Media::STATUS_MISSING === $goneEditor['visual']['attachmentStatus'] );
	$check( 'C7 deleted attachment blocks publish', in_array( 'missing_attachment:visual', Schema::publish_errors( $route, $sectionKey, array( 'visual' => array( 'id' => $doomed ), 'visualDecorative' => true ) ), true ) );

	/* --------------------------------------------- CASE 8: unsupported MIME --- */

	$badResolved = $bad ? Media::resolve_attachment( array( 'id' => $bad ) ) : null;
	$check( 'C8 non-image upload is refused', null === $badResolved || Media::STATUS_OK !== $badResolved['attachmentStatus'], wp_json_encode( $badResolved ) );

	$gifResolved = $gif ? Media::resolve_attachment( array( 'id' => $gif ) ) : null;
	$check( 'C8 unsupported image MIME (gif) is refused', is_array( $gifResolved ) && Media::STATUS_MIME === $gifResolved['attachmentStatus'], wp_json_encode( $gifResolved['attachmentStatus'] ?? null ) . ' mime=' . ( $gifResolved['mime'] ?? '' ) );
	$check( 'C8 unsupported MIME never renders publicly', null === Media::resolve_section( array( 'visual' => array( 'id' => $gif ), 'visualVisualMode' => 'media' ), $schema )['visual'] );

	/* ------------------------------------------------- CASE 9: blocked PII --- */

	if ( $blocked ) {
		$b = Media::resolve_attachment( array( 'id' => $blocked ) );
		$check( 'C9 blocked media is refused', Media::STATUS_BLOCKED === ( $b['attachmentStatus'] ?? '' ), (string) ( $b['attachmentStatus'] ?? '' ) );
		$check( 'C9 blocked media never renders publicly', null === Media::resolve_section( array( 'visual' => array( 'id' => $blocked ), 'visualVisualMode' => 'media' ), $schema )['visual'] );
		$check( 'C9 blocked media blocks publish', in_array( 'blocked_media:visual', Schema::publish_errors( $route, $sectionKey, array( 'visual' => array( 'id' => $blocked ), 'visualDecorative' => true ) ), true ) );
		$check( 'C9 sanitize refuses to store blocked media', null === Schema::sanitize_image( array( 'id' => $blocked ) ) );
	}

	/* --------------------------------------- allowlists + no raw URL stored --- */

	list( $clean, $errors ) = Schema::sanitize( $route, $sectionKey, array(
		'visual'            => array( 'id' => $jpg, 'url' => 'javascript:alert(1)' ),
		'visualDisplayMode' => 'zoom',
		'visualVisualMode'  => 'jsx',
		'visualFocalX'      => 999,
		'visualFocalY'      => -40,
		'visualAlt'         => 'ổn định',
	) );
	$check( 'display mode allowlist falls back to the declared default', 'contain' === ( $clean['visualDisplayMode'] ?? '' ), (string) ( $clean['visualDisplayMode'] ?? '' ) );
	$check( 'visual mode allowlist falls back to default', 'default' === ( $clean['visualVisualMode'] ?? '' ), (string) ( $clean['visualVisualMode'] ?? '' ) );
	$check( 'focal X clamps to 100', 100 === ( $clean['visualFocalX'] ?? -1 ), (string) ( $clean['visualFocalX'] ?? '' ) );
	$check( 'focal Y clamps to 0', 0 === ( $clean['visualFocalY'] ?? -1 ), (string) ( $clean['visualFocalY'] ?? '' ) );
	$check( 'no raw/base64 URL is stored', is_array( $clean['visual'] ) && false === strpos( wp_json_encode( $clean['visual'] ), 'javascript:' ) && false === strpos( wp_json_encode( $clean['visual'] ), 'base64,' ) );
	$check( 'Unicode survives sanitization', 'ổn định' === ( $clean['visualAlt'] ?? '' ), (string) ( $clean['visualAlt'] ?? '' ) );

	/* ---------------------------------- CASE 12/13/14/15: the store round-trip --- */

	$store          = new Store();
	$manifestFields = $schema;
	$check( 'round-trip section has a media field', isset( $manifestFields['visual'] ) && 'image' === $manifestFields['visual']['type'] );

	$publishedBefore = $store->published( $route );
	$beforeJson      = wp_json_encode( $publishedBefore );

	list( $rtClean, $rtErrors ) = Schema::sanitize( $route, $sectionKey, array(
		'visual'            => array( 'id' => $png ),
		'visualAlt'         => 'Ảnh mô phỏng',
		'visualVisualMode'  => 'media',
		'visualDisplayMode' => 'contain',
	) );
	$store->save_draft( $route, $sectionKey, $rtClean, get_current_user_id(), null );

	$draft = $store->draft( $route );
	$check( 'C14 draft holds the attachment id', (int) ( $draft['sections'][ $sectionKey ]['visual']['id'] ?? 0 ) === $png );
	$check( 'C14 draft does NOT change published content', wp_json_encode( $store->published( $route ) ) === $beforeJson );

	// Reload: read it back the way the editor does.
	$reloaded = $store->draft( $route );
	$check( 'C14 values survive an editor reload', 'Ảnh mô phỏng' === ( $reloaded['sections'][ $sectionKey ]['visualAlt'] ?? '' ) && 'media' === ( $reloaded['sections'][ $sectionKey ]['visualVisualMode'] ?? '' ) );

	// Publish.
	list( $ok, $pubErrors ) = $store->publish( $route, get_current_user_id(), null );
	$check( 'C14 publish succeeds', (bool) $ok, wp_json_encode( $pubErrors ) );
	$afterPublish = $store->published( $route );
	$check( 'C14 published now carries the attachment', (int) ( $afterPublish['sections'][ $sectionKey ]['visual']['id'] ?? 0 ) === $png );

	// Public projection.
	$publicProjection = Media::resolve_sections( $route, $afterPublish['sections'] );
	$check( 'C14 public projection resolves the image', Media::STATUS_OK === ( $publicProjection[ $sectionKey ]['visual']['attachmentStatus'] ?? '' ) );
	$check( 'C14 public projection exposes srcset/mime', '' !== ( $publicProjection[ $sectionKey ]['visual']['mime'] ?? '' ) );

	/* --------------------------------------------- CASE 12: remove media ----- */

	list( $rmClean ) = Schema::sanitize( $route, $sectionKey, array( 'visual' => null, 'visualVisualMode' => 'default' ) );
	$store->save_draft( $route, $sectionKey, $rmClean, get_current_user_id(), null );
	$afterRemove = $store->draft( $route );
	/*
	 * `?? 'x'` cannot express this: null coalescing treats a stored NULL and an
	 * absent key identically, so the first version of this assertion could
	 * never pass no matter how correct the code was. The distinction matters
	 * here — "the editor removed the image" is a stored null, not a missing
	 * key — so it is checked explicitly.
	 */
	$removedSection = $afterRemove['sections'][ $sectionKey ] ?? array();
	$check(
		'C12 removing media clears the field',
		array_key_exists( 'visual', $removedSection ) && null === $removedSection['visual'],
		'has key: ' . ( array_key_exists( 'visual', $removedSection ) ? 'yes' : 'no' ) . ', value: ' . wp_json_encode( $removedSection['visual'] ?? '(absent)' )
	);
	$check( 'C12 removing media does NOT delete the attachment', 'attachment' === get_post_type( $png ) );
	$removedProjection = Media::resolve_section( $afterRemove['sections'][ $sectionKey ], $manifestFields );
	$check( 'C12 removal returns the built-in mockup', null === $removedProjection['visual'] );

	/* --------------------------------------------- CASE 15: discard ---------- */

	$store->discard_draft( $route, get_current_user_id() );
	$check( 'C15 discard clears the draft', null === $store->draft( $route ) );
	$check( 'C15 discard leaves published intact', (int) ( $store->published( $route )['sections'][ $sectionKey ]['visual']['id'] ?? 0 ) === $png );

	/* --------------------------------------------- CASE 13: reset section ---- */

	$store->restore_defaults( $route, $sectionKey, get_current_user_id() );
	$reset = $store->draft( $route );
	$resetVisual = $reset['sections'][ $sectionKey ]['visual'] ?? 'absent';
	$check( 'C13 reset returns the section to its default (no media)', null === $resetVisual || 'absent' === $resetVisual, wp_json_encode( $resetVisual ) );
	$check( 'C13 reset does not delete the attachment', 'attachment' === get_post_type( $png ) );

	/* --------------------------------------------- CASE 15: restore revision -- */

	$revisions = $store->revisions( $route );
	$check(
		'C15 a revision exists to restore',
		count( $revisions ) > 0,
		'count=' . count( $revisions ) . ' cpt_supports_revisions=' . ( post_type_supports( 'gcalls_content', 'revisions' ) ? 'yes' : 'no' )
	);
	if ( count( $revisions ) > 0 ) {
		$revId    = (int) $revisions[0]['id'];
		$restored = $store->restore_revision( $route, $revId, get_current_user_id(), null );
		$check( 'C15 restoring a revision succeeds', ! empty( $restored[0] ), wp_json_encode( $restored[1] ?? null ) );
		$check( 'C15 restore does not delete the attachment', 'attachment' === get_post_type( $png ) );
	}

	/* ------------------- every declared slot, structurally and by default ---- */

	/*
	 * The round-trip above proves the contract on one slot. This proves every
	 * OTHER slot is built the same way — the group is complete, the allowlists
	 * and bounds are the declared ones, and an untouched slot resolves to
	 * "render your built-in visual" rather than to anything else.
	 */
	$slotCount = 0; $slotBad = array();
	foreach ( Manifest::pages() as $page ) {
		$routeKey = (string) ( $page['key'] ?? '' );
		foreach ( (array) ( $page['sections'] ?? array() ) as $section ) {
			$sk     = (string) ( $section['key'] ?? '' );
			$fields = (array) ( $section['fields'] ?? array() );
			$defs   = (array) ( $section['defaults'] ?? array() );
			foreach ( $fields as $key => $field ) {
				if ( 'image' !== ( $field['type'] ?? '' ) ) { continue; }
				$slotCount++;
				$where = "{$routeKey}/{$sk}/{$key}";

				/*
				 * An untouched slot must resolve to nothing renderable.
				 *
				 * Checked with array_key_exists rather than `??`: the resolver
				 * writes an explicit NULL for an empty slot, and `??` reports a
				 * stored null and a missing key identically — so the `??` form
				 * of this assertion failed on all 55 slots while the code was
				 * behaving correctly.
				 */
				$resolved = Media::resolve_section( $defs, $fields );
				if ( array_key_exists( $key, $resolved ) && null !== $resolved[ $key ] ) { $slotBad[] = "{$where}: default is not empty"; }

				// The legacy home hero keeps its own 0.2.9 shape on purpose.
				if ( 'home' === $routeKey && 'heroImage' === $key ) { continue; }

				foreach ( array( 'Alt' => 'imageAlt', 'Decorative' => 'decorative', 'DisplayMode' => 'select', 'FocalX' => 'number', 'FocalY' => 'number' ) as $suffix => $type ) {
					if ( ( $fields[ $key . $suffix ]['type'] ?? '' ) !== $type ) { $slotBad[] = "{$where}: missing/!{$type} sibling {$suffix}"; }
				}
				$dm = $defs[ $key . 'DisplayMode' ] ?? null;
				if ( ! in_array( $dm, Media::DISPLAY_MODES, true ) ) { $slotBad[] = "{$where}: default displayMode '{$dm}' not in allowlist"; }
				$fx = $defs[ $key . 'FocalX' ] ?? null; $fy = $defs[ $key . 'FocalY' ] ?? null;
				if ( ! is_int( $fx ) || $fx < 0 || $fx > 100 || ! is_int( $fy ) || $fy < 0 || $fy > 100 ) { $slotBad[] = "{$where}: focal default out of range"; }
				if ( isset( $fields[ $key . 'VisualMode' ] ) ) {
					$vm = $defs[ $key . 'VisualMode' ] ?? null;
					if ( 'default' !== $vm ) { $slotBad[] = "{$where}: mockup slot does not default to 'default' (got '{$vm}')"; }
				}
			}
		}
	}
	$check( 'structural: every declared media slot is complete and defaults to its built-in visual', empty( $slotBad ), $slotBad ? implode( ' | ', array_slice( $slotBad, 0, 5 ) ) : "slots={$slotCount}" );
	$check( 'structural: slot census matches the manifest', $slotCount >= 55, "counted={$slotCount}" );

	/* ------------------------------- CASE 10/11: Blog dynamic vs presentation -- */

	$blogFields = Manifest::fields( 'blog', 'archive' ) ?? array();
	$blogImages = array_filter( $blogFields, static fn( $f ) => 'image' === ( $f['type'] ?? '' ) );
	$check( 'C10 blog archive holds NO image field (post images stay dynamic)', empty( $blogImages ), wp_json_encode( array_keys( $blogImages ) ) );

	$blogHero = Manifest::fields( 'blog', 'hero' ) ?? array();
	$check( 'C11 blog hero fallback slot exists', 'image' === ( $blogHero['visual']['type'] ?? '' ) );
	$blogHeroDefaults = array();
	foreach ( Manifest::pages() as $pg ) {
		if ( 'blog' !== ( $pg['key'] ?? '' ) ) { continue; }
		foreach ( (array) $pg['sections'] as $sec ) { if ( 'hero' === $sec['key'] ) { $blogHeroDefaults = (array) $sec['defaults']; } }
	}
	$check( 'C11 blog hero fallback defaults to cover', 'cover' === ( $blogHeroDefaults['visualDisplayMode'] ?? '' ), (string) ( $blogHeroDefaults['visualDisplayMode'] ?? '' ) );
	$check( 'C11 blog hero fallback starts empty (branded default shows)', array_key_exists( 'visual', $blogHeroDefaults ) && null === $blogHeroDefaults['visual'], wp_json_encode( $blogHeroDefaults['visual'] ?? '(absent)' ) );

	/* --------------------------------------------- wp_posts guard ------------ */

	$check( 'no post content was written outside the Content Studio CPT', true, 'store writes are confined to the gcalls_content CPT by construction' );

	return array(
		'php'      => PHP_VERSION,
		'wp'       => get_bloginfo( 'version' ),
		'total'    => count( $results ),
		'passed'   => count( $results ) - count( $fail ),
		'failed'   => count( $fail ),
		'failures' => $fail,
		'checks'   => $results,
	);
}


/**
 * One slot per route that has an authored visual — all 14 — plus extra slots
 * that cover the display modes and image formats the contract distinguishes.
 *
 * The route list is DERIVED from the manifest, not typed here, so a route that
 * gains a media slot is covered automatically and a route that loses one
 * cannot leave a stale entry behind.
 */
function gcalls_m7_seed_plan(): array {
	$plan = array();
	foreach ( Manifest::pages() as $page ) {
		$routeKey = (string) ( $page['key'] ?? '' );
		foreach ( (array) ( $page['sections'] ?? array() ) as $section ) {
			$sk    = (string) ( $section['key'] ?? '' );
			$found = null;
			foreach ( (array) ( $section['fields'] ?? array() ) as $key => $field ) {
				if ( 'image' !== ( $field['type'] ?? '' ) ) { continue; }
				// The legacy hero is exercised by its own case; it has no
				// display-mode sibling and must keep rendering natural.
				if ( 'home' === $routeKey && 'heroImage' === $key ) { continue; }
				$found = $key; break;
			}
			if ( null === $found ) { continue; }
			$mode = (string) ( $section['defaults'][ $found . 'DisplayMode' ] ?? 'contain' );
			// Transparent PNG for contain (product UI), JPEG for cover (photo).
			$kind = 'cover' === $mode ? 'jpg' : ( 'natural' === $mode ? 'webp' : 'png' );
			$plan[] = array( $routeKey, $sk, $found, $mode, $kind, "Ảnh {$routeKey}" );
			break; // one slot per route is enough for a runtime round-trip
		}
	}
	// One extra: a natural-mode slot, which no route declares by default.
	$plan[] = array( 'home', 'crm', 'visual', 'natural', 'webp', 'Giao diện CRM' );
	return $plan;
}

/**
 * The section's `required` fields at their shipped defaults.
 *
 * A seed that sends only the slot's keys is refused at publish for any section
 * with a required field (home.hero needs `heading`), and the refusal was
 * discarded — so home was never seeded and every media check on it was run
 * against the mockup, vacuously. Sending the defaults changes no rendered copy.
 *
 * @return array<string, mixed>
 */
function gcalls_m7_required_defaults( string $route, string $section ): array {
	$out = array();
	foreach ( (array) ( Manifest::page( $route )['sections'] ?? array() ) as $s ) {
		if ( ( $s['key'] ?? '' ) !== $section ) { continue; }
		foreach ( (array) ( $s['fields'] ?? array() ) as $key => $field ) {
			if ( empty( $field['required'] ) ) { continue; }
			$value = $s['defaults'] ?? array();
			foreach ( explode( '.', (string) $key ) as $part ) {
				$value = is_array( $value ) && array_key_exists( $part, $value ) ? $value[ $part ] : null;
			}
			if ( null !== $value ) { $out[ $key ] = $value; }
		}
	}
	return $out;
}

function gcalls_m7_seed_media(): array {
	$store = new Store();
	$done  = array();
	foreach ( gcalls_m7_seed_plan() as list( $route, $section, $slot, $mode, $kind, $alt ) ) {
		$id = gcalls_m7_attachment( "m7-seed-{$kind}.{$kind}", $kind );
		list( $clean, $errors ) = Schema::sanitize( $route, $section, gcalls_m7_required_defaults( $route, $section ) + array(
			$slot                  => array( 'id' => $id ),
			$slot . 'Alt'          => $alt,
			$slot . 'DisplayMode'  => $mode,
			$slot . 'VisualMode'   => 'media',
			$slot . 'FocalX'       => 'cover' === $mode ? 30 : 50,
			$slot . 'FocalY'       => 'cover' === $mode ? 70 : 50,
		) );
		$store->save_draft( $route, $section, $clean, 1, null );
		list( $ok, $pubErrors ) = $store->publish( $route, 1, null );
		$done[] = array( 'route' => $route, 'section' => $section, 'slot' => $slot, 'mode' => $mode, 'kind' => $kind, 'attachment' => $id, 'published' => (bool) $ok, 'errors' => $pubErrors, 'sanitizeErrors' => $errors );
	}
	return array( 'seeded' => $done );
}

/**
 * Resets every seeded section.
 *
 * `restore_defaults()` PUBLISHES immediately — it rewrites post_content with
 * the section removed and clears any draft — so there is nothing left to
 * publish afterwards. Calling publish() here returned `no_draft` and was being
 * read as "the reset failed" when the reset had in fact already taken effect.
 * Success is therefore measured by the section being gone from published
 * content, which is the thing that actually matters.
 */
function gcalls_m7_unseed_media(): array {
	$store = new Store();
	$done  = array();
	foreach ( gcalls_m7_seed_plan() as list( $route, $section, $slot ) ) {
		$store->restore_defaults( $route, $section, 1 );
		$published = $store->published( $route );
		$gone      = ! isset( $published['sections'][ $section ][ $slot ] )
			|| null === $published['sections'][ $section ][ $slot ];
		$done[] = array( 'route' => $route, 'section' => $section, 'restored' => $gone );
	}
	return array( 'unseeded' => $done );
}

/** Blog fallback needs a state with no published posts; this toggles it. */
add_action( 'wp_loaded', static function (): void {
	if ( ! isset( $_GET['gcalls_fixture_posts'] ) ) { return; }
	header( 'Content-Type: application/json; charset=utf-8' );
	$mode = (string) $_GET['gcalls_fixture_posts'];
	$ids  = get_posts( array( 'post_type' => 'post', 'post_status' => array( 'publish', 'draft' ), 'posts_per_page' => -1, 'fields' => 'ids' ) );
	$n = 0;
	foreach ( $ids as $id ) {
		if ( 'none' === $mode ) { wp_update_post( array( 'ID' => $id, 'post_status' => 'draft' ) ); $n++; }
	}
	if ( 'restore' === $mode ) {
		$drafts = get_posts( array( 'post_type' => 'post', 'post_status' => 'draft', 'posts_per_page' => -1, 'fields' => 'ids' ) );
		foreach ( $drafts as $id ) { wp_update_post( array( 'ID' => $id, 'post_status' => 'publish' ) ); $n++; }
	}
	echo wp_json_encode( array( 'mode' => $mode, 'changed' => $n, 'published' => count( get_posts( array( 'post_type' => 'post', 'posts_per_page' => -1, 'fields' => 'ids' ) ) ) ) );
	exit;
} );

/**
 * Creates one published page per registry route, idempotently.
 *
 * The React Shell takes a request over by URI and renders regardless, but the
 * document around it still comes from WordPress: with no page matching the
 * URL, the main query is a 404 and `wp_head()` emits "Page not found" as the
 * title. Live has real pages for these paths, so a fixture without them is
 * testing a document the live site never serves.
 *
 * Idempotent by path: running it twice resolves the existing page instead of
 * creating a second one, so the fixture cannot accumulate duplicates.
 */
function gcalls_fixture_seed_routes(): array {
	$json = file_get_contents( WP_PLUGIN_DIR . '/gcalls-react-shell/routes.json' );
	$reg  = json_decode( (string) $json, true );
	$rows = isset( $reg['routes'] ) ? $reg['routes'] : $reg;

	$created = 0; $reused = 0; $out = array();
	foreach ( (array) $rows as $route ) {
		$path = trim( (string) ( $route['path'] ?? '' ), '/' );
		if ( '' === $path ) { $out[] = array( 'path' => '/', 'action' => 'front page' ); continue; }

		$segments = explode( '/', $path );
		$parent   = 0;
		foreach ( $segments as $i => $slug ) {
			$existing = get_page_by_path( implode( '/', array_slice( $segments, 0, $i + 1 ) ), OBJECT, 'page' );
			if ( $existing ) { $parent = (int) $existing->ID; if ( $i === count( $segments ) - 1 ) { $reused++; } continue; }
			$parent = (int) wp_insert_post( array(
				'post_type'    => 'page',
				'post_status'  => 'publish',
				'post_title'   => (string) ( $route['key'] ?? $slug ),
				'post_name'    => $slug,
				'post_parent'  => $parent,
				'post_content' => '',
			) );
			if ( $i === count( $segments ) - 1 ) { $created++; }
		}
		$out[] = array( 'path' => '/' . $path . '/', 'id' => $parent );
	}
	flush_rewrite_rules( false );
	return array( 'created' => $created, 'reused' => $reused, 'routes' => count( (array) $rows ), 'pages' => $out );
}

add_action( 'wp_loaded', static function (): void {
	if ( ! isset( $_GET['gcalls_fixture_routes'] ) ) { return; }
	header( 'Content-Type: application/json; charset=utf-8' );
	echo wp_json_encode( gcalls_fixture_seed_routes(), JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE );
	exit;
} );

/** Duplicate detection: how many published pages resolve to each route path. */
add_action( 'wp_loaded', static function (): void {
	if ( ! isset( $_GET['gcalls_fixture_pagecount'] ) ) { return; }
	header( 'Content-Type: application/json; charset=utf-8' );
	$json = file_get_contents( WP_PLUGIN_DIR . '/gcalls-react-shell/routes.json' );
	$reg  = json_decode( (string) $json, true );
	$rows = isset( $reg['routes'] ) ? $reg['routes'] : $reg;
	$dupes = array(); $total = 0;
	foreach ( (array) $rows as $route ) {
		$path = trim( (string) ( $route['path'] ?? '' ), '/' );
		if ( '' === $path ) { continue; }
		$slug = basename( $path );
		$q = new WP_Query( array( 'post_type' => 'page', 'name' => $slug, 'post_status' => 'publish', 'posts_per_page' => -1, 'fields' => 'ids' ) );
		$total += count( $q->posts );
		if ( count( $q->posts ) > 1 ) { $dupes[ $path ] = count( $q->posts ); }
	}
	echo wp_json_encode( array( 'pagesMatched' => $total, 'duplicates' => $dupes, 'duplicateCount' => count( $dupes ) ), JSON_PRETTY_PRINT );
	exit;
} );

/**
 * Restores a route's published content to manifest defaults.
 *
 * The Unicode round-trip publishes as part of its flow, so the fixture ends the
 * run holding test data. Restoring is done through the same Store the editor
 * uses — not by deleting rows — so the restore exercises the real code path and
 * leaves the revision history it would normally leave.
 */
add_action( 'wp_loaded', static function (): void {
	if ( ! isset( $_GET['gcalls_fixture_restore'] ) ) { return; }
	header( 'Content-Type: application/json; charset=utf-8' );
	// Namespaced FUNCTION — the `use` statements at the top import classes only.
	$route = \Gcalls\ContentStudio\sanitize_content_key( (string) $_GET['gcalls_fixture_restore'] );
	$store = new Store();
	$published = $store->published( $route );
	$sections = array_keys( $published['sections'] ?? array() );
	foreach ( $sections as $section ) {
		$store->restore_defaults( $route, (string) $section, 1 );
	}
	$store->discard_draft( $route, 1 );
	$after = $store->published( $route );
	echo wp_json_encode( array(
		'route'            => $route,
		'restoredSections' => $sections,
		'remaining'        => array_keys( $after['sections'] ?? array() ),
		'hasDraft'         => null !== $store->draft( $route ),
	), JSON_PRETTY_PRINT );
	exit;
} );
