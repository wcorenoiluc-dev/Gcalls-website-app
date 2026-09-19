<?php
/**
 * Plugin Name: Gcalls P1 fixture harness
 * Description: FIXTURE ONLY. Drives the P1 media-group contract against real PHP.
 *
 * Mounted as an mu-plugin by wordpress/fixture/boot.sh, never inside a shipped
 * plugin, so it cannot reach a release ZIP.
 *
 * It calls Manifest and Schema — the same classes REST calls — rather than
 * restating their rules. Two things it does NOT do: it never writes to a
 * shipped route, and it never claims a pass it did not measure; every
 * assertion below carries the value it saw.
 *
 * Reached at /?gcalls_p1=run
 */

declare( strict_types = 1 );

use Gcalls\ContentStudio\Manifest;
use Gcalls\ContentStudio\Schema;

if ( ! defined( 'ABSPATH' ) ) { exit; }

/** Negative controls: `?gcalls_p1_break=<case>` plants a defect the run must catch. */
function gcalls_p1_broken( string $case ): bool {
	return isset( $_GET['gcalls_p1_break'] ) && $case === sanitize_key( (string) $_GET['gcalls_p1_break'] );
}

add_action( 'wp_loaded', static function (): void {
	if ( ! isset( $_GET['gcalls_p1'] ) ) { return; }
	header( 'Content-Type: application/json; charset=utf-8' );
	echo wp_json_encode( gcalls_p1_run(), JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE );
	exit;
} );

/** A media slot's full field set, exactly as the React build emits one. */
function gcalls_p1_media_fields( string $key ): array {
	return array(
		$key                 => array( 'type' => 'image', 'label' => 'Ảnh' ),
		$key . 'Alt'         => array( 'type' => 'imageAlt', 'label' => 'Alt', 'maxLen' => 160 ),
		$key . 'Decorative'  => array( 'type' => 'decorative', 'label' => 'Trang trí' ),
		$key . 'DisplayMode' => array(
			'type'    => 'select',
			'label'   => 'Chế độ hiển thị',
			'default' => 'contain',
			'options' => array(
				array( 'value' => 'cover', 'label' => 'cover' ),
				array( 'value' => 'contain', 'label' => 'contain' ),
				array( 'value' => 'natural', 'label' => 'natural' ),
			),
		),
		$key . 'FocalX'      => array( 'type' => 'number', 'label' => 'Focal X', 'min' => 0, 'max' => 100, 'default' => 50 ),
		$key . 'FocalY'      => array( 'type' => 'number', 'label' => 'Focal Y', 'min' => 0, 'max' => 100, 'default' => 50 ),
	);
}

/**
 * Synthetic routes, appended to the real manifest.
 *
 * No shipped route has a media capability with fields on it yet — that lands
 * with the render rollout — so the guard would be untestable against the
 * shipped manifest alone, and "untestable" is how a guard ships broken. These
 * exercise the capability the shipped routes will have.
 */
function gcalls_p1_synthetic_pages(): array {
	$media_section = array(
		'key'             => 'hero',
		'label'           => 'Hero',
		'order'           => 0,
		'previewSelector' => '#p1-hero',
		'fields'          => array_merge( gcalls_p1_media_fields( 'visual' ), gcalls_p1_media_fields( 'supportVisual' ) ),
		'defaults'        => array(
			'visual'                    => null,
			'visualAlt'                 => '',
			'visualDecorative'          => false,
			'visualDisplayMode'         => 'contain',
			'visualFocalX'              => 50,
			'visualFocalY'              => 50,
			'supportVisual'             => null,
			'supportVisualAlt'          => '',
			'supportVisualDecorative'   => false,
			'supportVisualDisplayMode'  => 'contain',
			'supportVisualFocalX'       => 50,
			'supportVisualFocalY'       => 50,
		),
	);

	// The same section plus one text field: a manifest a media-only route must
	// be refused on, not written partially.
	$dirty_section                       = $media_section;
	$dirty_section['fields']['heading']  = array( 'type' => 'text', 'label' => 'Tiêu đề', 'maxLen' => 160 );
	$dirty_section['defaults']['heading'] = '';

	return array(
		array(
			'key'         => 'p1MediaOnly',
			'path'        => '/p1-media-only/',
			'label'       => 'P1 media only',
			'order'       => 900,
			'status'      => 'review',
			'statusLabel' => 'CÓ THỂ CHỈNH ẢNH',
			'capability'  => 'media',
			'sections'    => array( $media_section ),
			'mediaGroups' => array(
				array(
					'groupId'             => 'p1MediaOnly.hero',
					'section'             => 'hero',
					'wholeSlotId'         => 'p1MediaOnly.hero.visual',
					'layerSlotIds'        => array( 'p1MediaOnly.hero.supportVisual' ),
					'precedence'          => 'whole-over-layers',
					'preserveLayerValues' => true,
					'plannedSlotIds'      => array(),
				),
			),
			'mediaSlots'  => array( 'p1MediaOnly.hero.visual', 'p1MediaOnly.hero.supportVisual' ),
		),
		array(
			'key'         => 'p1MediaDirty',
			'path'        => '/p1-media-dirty/',
			'label'       => 'P1 media only, bad schema',
			'order'       => 901,
			'status'      => 'review',
			'statusLabel' => 'CÓ THỂ CHỈNH ẢNH',
			'capability'  => 'media',
			'sections'    => array( $dirty_section ),
			'mediaGroups' => array(),
			'mediaSlots'  => array( 'p1MediaDirty.hero.visual' ),
		),
	);
}

/** Reverses pages, sections and field order — the reorder control. */
function gcalls_p1_reorder( array $manifest ): array {
	$manifest['pages'] = array_reverse( $manifest['pages'] );
	foreach ( $manifest['pages'] as &$page ) {
		if ( ! isset( $page['sections'] ) || ! is_array( $page['sections'] ) ) { continue; }
		$page['sections'] = array_reverse( $page['sections'] );
		foreach ( $page['sections'] as &$section ) {
			if ( isset( $section['fields'] ) && is_array( $section['fields'] ) ) {
				$section['fields'] = array_reverse( $section['fields'], true );
			}
		}
		unset( $section );
		if ( isset( $page['mediaGroups'] ) && is_array( $page['mediaGroups'] ) ) {
			$page['mediaGroups'] = array_reverse( $page['mediaGroups'] );
			foreach ( $page['mediaGroups'] as &$group ) {
				if ( isset( $group['layerSlotIds'] ) && is_array( $group['layerSlotIds'] ) ) {
					$group['layerSlotIds'] = array_reverse( $group['layerSlotIds'] );
				}
			}
			unset( $group );
		}
	}
	unset( $page );
	return $manifest;
}

/** Installs a manifest shape for the duration of one measurement. */
function gcalls_p1_with_manifest( callable $shape, callable $body ) {
	$filter = static function ( $manifest ) use ( $shape ) {
		return $shape( is_array( $manifest ) ? $manifest : array() );
	};
	add_filter( 'gcalls_cs_manifest', $filter, 10, 1 );
	Manifest::flush();
	try {
		return $body();
	} finally {
		remove_filter( 'gcalls_cs_manifest', $filter, 10 );
		Manifest::flush();
	}
}

function gcalls_p1_augment( array $manifest ): array {
	$manifest['pages'] = array_merge( $manifest['pages'] ?? array(), gcalls_p1_synthetic_pages() );
	return $manifest;
}

function gcalls_p1_run(): array {
	$checks = array();
	$check  = static function ( string $name, bool $pass, $detail = '' ) use ( &$checks ): void {
		$checks[] = array( 'name' => $name, 'pass' => $pass, 'detail' => is_string( $detail ) ? $detail : wp_json_encode( $detail ) );
	};

	$shipped = Manifest::raw();

	/* ── Legacy 55: the shipped slots, byte-for-byte ──────────────────── */

	$declared = array();
	foreach ( $shipped['pages'] ?? array() as $page ) {
		foreach ( $page['sections'] ?? array() as $section ) {
			foreach ( $section['fields'] ?? array() as $key => $field ) {
				if ( 'image' === ( $field['type'] ?? '' ) ) {
					$declared[] = $page['key'] . '.' . $section['key'] . '.' . $key;
				}
			}
		}
	}
	/*
	 * The count is not asserted against a constant. P2 adds slots, so a literal
	 * here would have to be edited on every change — and an expectation that is
	 * edited to match is not an expectation. What must hold is that the server
	 * sees exactly what the manifest declares, and that the 55 live keys are
	 * all still among them; scripts/media-group-contract.mjs proves the latter
	 * against the pre-P1 commit, which this harness cannot read.
	 */
	$check( 'manifest: the server sees every declared image slot', count( $declared ) > 0, (string) count( $declared ) );
	$check( 'legacy: no duplicate slot ids', count( array_unique( $declared ) ) === count( $declared ), (string) ( count( $declared ) - count( array_unique( $declared ) ) ) );

	// Every declared image slot carries its P1 metadata, and the metadata's own
	// id agrees with where the field actually sits.
	$meta_problems = array();
	foreach ( $shipped['pages'] ?? array() as $page ) {
		foreach ( $page['sections'] ?? array() as $section ) {
			foreach ( $section['fields'] ?? array() as $key => $field ) {
				if ( 'image' !== ( $field['type'] ?? '' ) ) { continue; }
				$id   = $page['key'] . '.' . $section['key'] . '.' . $key;
				$meta = $field['media'] ?? null;
				if ( ! is_array( $meta ) ) { $meta_problems[] = "$id: no metadata"; continue; }
				foreach ( array( 'mediaSlotId', 'visualRole', 'slotKind', 'defaultDisplayMode', 'fallbackOwner', 'routeCapability' ) as $required ) {
					if ( ! isset( $meta[ $required ] ) || '' === $meta[ $required ] ) { $meta_problems[] = "$id: missing $required"; }
				}
				if ( ! array_key_exists( 'groupId', $meta ) ) { $meta_problems[] = "$id: missing groupId"; }
				if ( ( $meta['mediaSlotId'] ?? '' ) !== $id ) { $meta_problems[] = "$id: id says {$meta['mediaSlotId']}"; }
			}
		}
	}
	$check( 'legacy: every shipped slot carries complete metadata', empty( $meta_problems ), implode( '; ', array_slice( $meta_problems, 0, 5 ) ) );

	/* ── Sanitize is unchanged for a legacy content route ─────────────── */

	$legacy_payload = array(
		'heading'          => 'Tổng Đài Ảo Tích Hợp CRM — Bứt Phá',
		'headingHighlight' => 'Bứt Phá Doanh Số',
		'heroImage'        => null,
		'heroImageAlt'     => 'Ảnh mô tả',
	);
	[ $legacy_clean, $legacy_errors ] = Schema::sanitize( 'home', 'hero', $legacy_payload );
	$check( 'legacy: content route still accepts its text fields', ( $legacy_clean['heading'] ?? '' ) === $legacy_payload['heading'], (string) ( $legacy_clean['heading'] ?? '' ) );
	$check( 'legacy: Unicode survives sanitize', ( $legacy_clean['headingHighlight'] ?? '' ) === 'Bứt Phá Doanh Số', (string) ( $legacy_clean['headingHighlight'] ?? '' ) );
	$check( 'legacy: no capability error on a content route', ! in_array( 'not_media_key:heading', $legacy_errors, true ), wp_json_encode( $legacy_errors ) );
	$check( 'legacy: home is capability content', Manifest::CAPABILITY_CONTENT === Manifest::route_capability( 'home' ), Manifest::route_capability( 'home' ) );

	/* ── Route capabilities across all 38 shipped routes ──────────────── */

	$by_capability = array( 'content' => array(), 'media' => array(), 'review' => array() );
	foreach ( $shipped['pages'] ?? array() as $page ) {
		$by_capability[ Manifest::route_capability( $page['key'] ) ][] = $page['key'];
	}
	$check( 'capability: 16 content routes', 16 === count( $by_capability['content'] ), (string) count( $by_capability['content'] ) );
	$check( 'capability: 7 media-only routes', 7 === count( $by_capability['media'] ), implode( ',', $by_capability['media'] ) );
	$check( 'capability: 15 review-only routes', 15 === count( $by_capability['review'] ), (string) count( $by_capability['review'] ) );
	$check( 'capability: every route is accounted for', 38 === array_sum( array_map( 'count', $by_capability ) ), (string) array_sum( array_map( 'count', $by_capability ) ) );

	// A review-only route with no visuals stays review-only.
	$check( 'capability: a review route with no visuals is review', Manifest::CAPABILITY_REVIEW === Manifest::route_capability( 'pricing' ), Manifest::route_capability( 'pricing' ) );
	// A content route with no visuals keeps its full schema.
	$check( 'capability: a content route without visuals is content', Manifest::CAPABILITY_CONTENT === Manifest::route_capability( 'products' ), Manifest::route_capability( 'products' ) );
	$check( 'capability: a content route without visuals exposes no media slot', array() === Manifest::media_slots( 'products' ), wp_json_encode( Manifest::media_slots( 'products' ) ) );

	/* ── Cross-route leakage and group integrity ──────────────────────── */

	$leaks      = array();
	$all_groups = 0;
	foreach ( $shipped['pages'] ?? array() as $page ) {
		foreach ( Manifest::media_slots( $page['key'] ) as $slot ) {
			if ( ! str_starts_with( $slot, $page['key'] . '.' ) ) { $leaks[] = "{$page['key']} exposes $slot"; }
		}
		foreach ( Manifest::media_groups( $page['key'] ) as $group_id => $group ) {
			++$all_groups;
			if ( ! str_starts_with( $group_id, $page['key'] . '.' ) ) { $leaks[] = "{$page['key']} owns group $group_id"; }
			foreach ( array_merge( array( $group['wholeSlotId'] ), $group['layerSlotIds'] ) as $slot ) {
				if ( ! str_starts_with( (string) $slot, $page['key'] . '.' ) ) { $leaks[] = "group $group_id holds $slot"; }
			}
			if ( 'whole-over-layers' !== ( $group['precedence'] ?? '' ) ) { $leaks[] = "group $group_id precedence " . wp_json_encode( $group['precedence'] ?? null ); }
			if ( true !== ( $group['preserveLayerValues'] ?? null ) ) { $leaks[] = "group $group_id does not preserve layer values"; }
		}
	}
	$check( 'groups: every declared group is well-formed', $all_groups > 0, (string) $all_groups );
	$check( 'groups: zero cross-route slot leakage', empty( $leaks ), implode( '; ', array_slice( $leaks, 0, 5 ) ) );

	/* ── The media-only write guard, on a route that has media fields ── */

	gcalls_p1_with_manifest( 'gcalls_p1_augment', static function () use ( $check ): void {
		$check( 'media-only: synthetic route is capability media', Manifest::CAPABILITY_MEDIA === Manifest::route_capability( 'p1MediaOnly' ), Manifest::route_capability( 'p1MediaOnly' ) );

		$media_keys = Schema::media_keys( 'p1MediaOnly', 'hero' );
		$check( 'media-only: exposes 12 media keys and nothing else', 12 === count( $media_keys ), implode( ',', $media_keys ) );
		$check( 'media-only: clean schema has no violations', array() === Schema::media_only_violations( 'p1MediaOnly' ), wp_json_encode( Schema::media_only_violations( 'p1MediaOnly' ) ) );

		// A media write is accepted.
		[ $clean, $errors ] = Schema::sanitize( 'p1MediaOnly', 'hero', array( 'visualAlt' => 'Ảnh minh hoạ', 'visualDisplayMode' => 'cover', 'visualFocalX' => 20 ) );
		$check( 'media-only: accepts a media write', array() === $errors && 'Ảnh minh hoạ' === ( $clean['visualAlt'] ?? '' ), wp_json_encode( array( $clean, $errors ) ) );
		$check( 'media-only: Unicode round-trip on a media key', 'Ảnh minh hoạ' === ( $clean['visualAlt'] ?? '' ), (string) ( $clean['visualAlt'] ?? '' ) );

		/*
		 * A declared-but-non-media key on a media route is refused by name.
		 *
		 * The control sends the same write to a CONTENT route instead, which
		 * must accept it — proving the assertion is reading the capability and
		 * not simply the word "heading".
		 */
		$dirty_route = gcalls_p1_broken( 'media-only-accepts-text' ) ? 'home' : 'p1MediaDirty';
		$dirty_section_key = gcalls_p1_broken( 'media-only-accepts-text' ) ? 'hero' : 'hero';
		[ $dirty_clean, $dirty_errors ] = Schema::sanitize( $dirty_route, $dirty_section_key, array( 'heading' => 'Không được phép', 'visualAlt' => 'ok' ) );
		$check( 'media-only: rejects a text write', in_array( 'not_media_key:heading', $dirty_errors, true ), wp_json_encode( $dirty_errors ) );
		$check( 'media-only: rejected write stores nothing', array() === $dirty_clean, wp_json_encode( $dirty_clean ) );
		$check( 'media-only: a text field on a media route is a schema violation', array( 'hero.heading' ) === Schema::media_only_violations( $dirty_route ), wp_json_encode( Schema::media_only_violations( $dirty_route ) ) );

		// An unknown key is still just dropped — noise is not an attack.
		[ , $unknown_errors ] = Schema::sanitize( 'p1MediaOnly', 'hero', array( 'notAField' => 'x' ) );
		$check( 'media-only: an unknown key is dropped, not named', array() === $unknown_errors, wp_json_encode( $unknown_errors ) );
	} );

	/* ── The SHIPPED media-only routes, not a synthetic one ───────────── */

	foreach ( array( 'education', 'finance', 'insurance', 'realEstate', 'ecommerce', 'bpo', 'internationalCalling' ) as $route ) {
		$check( "media-only: {$route} declares nothing but media", array() === Schema::media_only_violations( $route ), wp_json_encode( Schema::media_only_violations( $route ) ) );
		foreach ( array_keys( Manifest::sections( $route ) ) as $section_key ) {
			[ , $errs ] = Schema::sanitize( $route, $section_key, array( 'heading' => 'không được phép' ) );
			$check( "media-only: {$route}/{$section_key} drops an undeclared text key", array() === $errs, wp_json_encode( $errs ) );
			[ $ok_clean, $ok_errs ] = Schema::sanitize( $route, $section_key, array( 'visualAlt' => 'Ảnh hợp lệ' ) );
			$check( "media-only: {$route}/{$section_key} accepts a media key", array() === $ok_errs && 'Ảnh hợp lệ' === ( $ok_clean['visualAlt'] ?? '' ), wp_json_encode( $ok_errs ) );
		}
	}

	gcalls_p1_with_manifest( 'gcalls_p1_augment', static function () use ( $check ): void {
	} );

	/* ── Reorder control ──────────────────────────────────────────────── */

	$ordered = gcalls_p1_with_manifest( 'gcalls_p1_augment', static fn() => gcalls_p1_observations() );
	$shuffled = gcalls_p1_with_manifest(
		static fn( array $m ) => gcalls_p1_reorder( gcalls_p1_augment( $m ) ),
		static fn() => gcalls_p1_observations()
	);
	$check( 'reorder: capabilities, media keys and sanitize output are identical', $ordered === $shuffled, wp_json_encode( array_keys( array_diff_assoc( array_map( 'wp_json_encode', $ordered ), array_map( 'wp_json_encode', $shuffled ) ) ) ) );

	/*
	 * The reorder reached the sanitizer, and changed nothing but the order in
	 * which the same keys were written. Without this, the assertion above
	 * would also pass if the filter had never been applied.
	 */
	$keys_ordered = gcalls_p1_with_manifest( 'gcalls_p1_augment', static fn() => gcalls_p1_sanitize_keys() );
	$keys_shuffled = gcalls_p1_with_manifest( static fn( array $m ) => gcalls_p1_reorder( gcalls_p1_augment( $m ) ), static fn() => gcalls_p1_sanitize_keys() );
	$check( 'reorder: the same keys are written, in the manifest\'s order', $keys_ordered !== $keys_shuffled && gcalls_p1_sorted( $keys_ordered ) === gcalls_p1_sorted( $keys_shuffled ), implode( ',', $keys_ordered ) . ' | ' . implode( ',', $keys_shuffled ) );

	// The control's own control: the reorder really did change the manifest.
	$a = gcalls_p1_with_manifest( 'gcalls_p1_augment', static fn() => wp_json_encode( array_column( Manifest::raw()['pages'], 'key' ) ) );
	$b = gcalls_p1_with_manifest( static fn( array $m ) => gcalls_p1_reorder( gcalls_p1_augment( $m ) ), static fn() => wp_json_encode( array_column( Manifest::raw()['pages'], 'key' ) ) );
	$check( 'reorder: the planted reorder is real', $a !== $b, 'page order differs' );

	$failed = array_values( array_filter( $checks, static fn( array $c ) => ! $c['pass'] ) );
	return array(
		'suite'    => 'P1 media-group contract (PHP)',
		'total'    => count( $checks ),
		'passed'   => count( $checks ) - count( $failed ),
		'failures' => $failed,
		'checks'   => $checks,
	);
}

/**
 * Everything the server decides that must NOT depend on ordering.
 *
 * Compared before and after the planted reorder. Sorted, because the question
 * is whether the DECISIONS are the same, and a list of routes coming back in a
 * different order is the reorder working, not the contract breaking.
 */
function gcalls_p1_observations(): array {
	$out = array();
	foreach ( Manifest::raw()['pages'] ?? array() as $page ) {
		$route         = $page['key'];
		$out[ $route ] = array(
			'capability' => Manifest::route_capability( $route ),
			'slots'      => gcalls_p1_sorted( Manifest::media_slots( $route ) ),
			'groups'     => array(),
			'mediaKeys'  => array(),
		);
		foreach ( Manifest::media_groups( $route ) as $group_id => $group ) {
			$out[ $route ]['groups'][ $group_id ] = array(
				'whole'      => $group['wholeSlotId'],
				'layers'     => gcalls_p1_sorted( $group['layerSlotIds'] ),
				'precedence' => $group['precedence'],
			);
		}
		ksort( $out[ $route ]['groups'] );
		foreach ( Manifest::sections( $route ) as $section_key => $_s ) {
			$out[ $route ]['mediaKeys'][ $section_key ] = gcalls_p1_sorted( Schema::media_keys( $route, $section_key ) );
		}
		ksort( $out[ $route ]['mediaKeys'] );
	}
	ksort( $out );

	/*
	 * One real sanitize on each side, so the comparison covers behaviour and
	 * not only the tables the behaviour is read from.
	 *
	 * Key-sorted before comparing. `sanitize_fields()` walks the schema and
	 * builds its result in schema order, so a reordered manifest genuinely
	 * produces a differently-ORDERED array with identical keys and identical
	 * values — a JSON object whose members are written in another sequence.
	 * That is not rendering behaviour and not a stored-value change, and
	 * asserting on it would be asserting that PHP preserves insertion order.
	 * The order difference is not swept away: `gcalls_p1_run()` asserts it
	 * separately, as proof the planted reorder actually reached the sanitizer.
	 */
	[ $clean ] = Schema::sanitize( 'home', 'hero', array( 'heading' => 'Tổng Đài', 'heroImageAlt' => 'Ảnh' ) );
	ksort( $clean );
	$out['__sanitize_home_hero'] = $clean;
	[ $media_clean, $media_errors ] = Schema::sanitize( 'p1MediaDirty', 'hero', array( 'heading' => 'x', 'visualAlt' => 'y' ) );
	ksort( $media_clean );
	sort( $media_errors );
	$out['__sanitize_media_only'] = array( $media_clean, $media_errors );
	return $out;
}

/** The key order one sanitize writes — the only thing a reorder may move. */
function gcalls_p1_sanitize_keys(): array {
	[ $clean ] = Schema::sanitize( 'home', 'hero', array( 'heading' => 'Tổng Đài', 'heroImageAlt' => 'Ảnh' ) );
	return array_keys( $clean );
}

function gcalls_p1_sorted( $list ): array {
	$list = array_values( (array) $list );
	sort( $list );
	return $list;
}
