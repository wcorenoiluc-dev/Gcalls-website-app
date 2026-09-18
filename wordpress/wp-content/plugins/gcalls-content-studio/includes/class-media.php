<?php
/**
 * The media contract: one place that turns a STORED image value into the
 * RESOLVED value the React Shell renders.
 *
 * Two shapes exist on purpose and must not be confused.
 *
 * STORED (the wire format, unchanged since 0.2.9 so live data keeps working):
 *
 *     <key>            => array{id,url,width,height,filename}|null
 *     <key>Alt         => string          (type imageAlt)
 *     <key>Decorative  => bool            (type decorative)
 *     <key>DisplayMode => 'cover'|'contain'|'natural'   (type select)
 *     <key>FocalX      => int 0..100      (type number)
 *     <key>FocalY      => int 0..100      (type number)
 *     <key>VisualMode  => 'default'|'media'             (type select)
 *
 * RESOLVED (output only, never written back to the database):
 *
 *     array{attachmentId,url,width,height,filename,mime,srcset,sizes,
 *           attachmentStatus,alt,decorative,displayMode,focalPoint,visualMode}
 *
 * The attachment ID is the ONLY authoritative part of the stored value. Every
 * other resolved key is re-derived here from that ID, so a url/width/height a
 * client once wrote (or that drifted when the file was re-uploaded) can never
 * reach a visitor. The stored url/width/height stay in the row purely so that
 * downgrading to 0.2.9 finds the shape it expects.
 *
 * Nothing here migrates or rewrites stored data. Resolution is a read-time
 * projection; the row is untouched.
 *
 * @package Gcalls\ContentStudio
 */

declare( strict_types = 1 );

namespace Gcalls\ContentStudio;

defined( 'ABSPATH' ) || exit;

class Media {

	/** M2 allowlist. Anything else is coerced to the first entry. */
	public const DISPLAY_MODES = array( 'cover', 'contain', 'natural' );

	/** M2 allowlist. `default` renders the code mockup, `media` the attachment. */
	public const VISUAL_MODES = array( 'default', 'media' );

	/**
	 * Publishable image formats. SVG is deliberately absent: the plugin has no
	 * sanitizer, so an SVG could carry script. Adding one here without adding a
	 * sanitizer would be a stored-XSS hole, not a feature.
	 */
	public const ALLOWED_MIME = array( 'image/jpeg', 'image/png', 'image/webp' );

	/** Public/preview render vs. the editor, which must see broken picks. */
	public const CONTEXT_PUBLIC = 'public';
	public const CONTEXT_EDITOR = 'editor';

	public const STATUS_OK      = 'ok';
	public const STATUS_MISSING = 'missing';
	public const STATUS_BLOCKED = 'blocked';
	public const STATUS_MIME    = 'unsupported_mime';

	/** Sibling-key suffixes, in one place so the editor and the audit agree. */
	public const SUFFIX_ALT         = 'Alt';
	public const SUFFIX_DECORATIVE  = 'Decorative';
	public const SUFFIX_DISPLAYMODE = 'DisplayMode';
	public const SUFFIX_FOCAL_X     = 'FocalX';
	public const SUFFIX_FOCAL_Y     = 'FocalY';
	public const SUFFIX_VISUALMODE  = 'VisualMode';

	/**
	 * Resolves one attachment ID. Returns null only when there is no ID at all
	 * (the field is empty, which is legitimate — the Shell then renders its
	 * built-in visual). A NON-null return with a status other than `ok` means
	 * "the editor picked something, and it is no longer usable": the Shell
	 * falls back to its built-in visual and the editor shows a warning. That
	 * distinction is why a deleted attachment does not silently look identical
	 * to an empty field.
	 *
	 * @param mixed $stored Stored value: array{id,...} or null.
	 * @return array<string, mixed>|null
	 */
	public static function resolve_attachment( $stored ): ?array {
		$id = 0;
		if ( is_array( $stored ) && isset( $stored['id'] ) ) {
			$id = absint( $stored['id'] );
		}
		if ( 0 === $id ) {
			return null;
		}

		$base = array(
			'attachmentId'     => $id,
			'url'              => '',
			'width'            => 0,
			'height'           => 0,
			'filename'         => '',
			'mime'             => '',
			'srcset'           => '',
			'sizes'            => '',
			'attachmentStatus' => self::STATUS_MISSING,
		);

		// Deleted, trashed, or never an image: report missing, never crash.
		if ( 'attachment' !== get_post_type( $id ) || ! wp_attachment_is_image( $id ) ) {
			return $base;
		}

		$filename         = basename( (string) get_attached_file( $id ) );
		$base['filename'] = $filename;

		if ( Schema::filename_blocked( $filename ) ) {
			$base['attachmentStatus'] = self::STATUS_BLOCKED;
			return $base;
		}

		$mime         = (string) get_post_mime_type( $id );
		$base['mime'] = $mime;
		if ( ! in_array( $mime, self::ALLOWED_MIME, true ) ) {
			$base['attachmentStatus'] = self::STATUS_MIME;
			return $base;
		}

		$src = wp_get_attachment_image_src( $id, 'full' );
		if ( ! $src ) {
			return $base;
		}

		$base['url']    = esc_url_raw( (string) $src[0] );
		$base['width']  = (int) $src[1];
		$base['height'] = (int) $src[2];

		// Responsive sources come from WordPress's own generated sizes, so the
		// browser picks the right file at every one of the eight viewports.
		$srcset = wp_get_attachment_image_srcset( $id, 'full' );
		$sizes  = wp_get_attachment_image_sizes( $id, 'full' );
		$base['srcset'] = is_string( $srcset ) ? $srcset : '';
		$base['sizes']  = is_string( $sizes ) ? $sizes : '';

		$base['attachmentStatus'] = self::STATUS_OK;
		return $base;
	}

	/** Clamps a focal coordinate to 0..100, defaulting to centre. */
	public static function focal( $value ): int {
		if ( ! is_scalar( $value ) || '' === $value ) {
			return 50;
		}
		return max( 0, min( 100, (int) round( (float) $value ) ) );
	}

	/**
	 * @param mixed  $value
	 * @param string $fallback What this FIELD means by "unset" — not a global
	 *                         default. A field that predates the display-mode
	 *                         sibling (the 0.2.9 home hero) rendered at its
	 *                         natural size, so that is what it must keep
	 *                         rendering at; silently promoting it to `cover`
	 *                         would re-crop a live image on upgrade.
	 */
	public static function display_mode( $value, string $fallback = 'natural' ): string {
		$mode = is_scalar( $value ) ? (string) $value : '';
		if ( in_array( $mode, self::DISPLAY_MODES, true ) ) {
			return $mode;
		}
		return in_array( $fallback, self::DISPLAY_MODES, true ) ? $fallback : 'natural';
	}

	/** @param mixed $value */
	public static function visual_mode( $value ): string {
		$mode = is_scalar( $value ) ? (string) $value : '';
		return in_array( $mode, self::VISUAL_MODES, true ) ? $mode : self::VISUAL_MODES[0];
	}

	/**
	 * Projects every image field of one section into its resolved form,
	 * folding the sibling keys in. Non-image fields pass through untouched,
	 * and the sibling keys are LEFT IN PLACE as well: the editor still reads
	 * them as ordinary fields, and removing them would break the publish-time
	 * alt validator that looks them up by name.
	 *
	 * @param array<string, mixed> $fields  Stored section values.
	 * @param array<string, mixed> $schema  Manifest field definitions for this section.
	 * @return array<string, mixed>
	 */
	public static function resolve_section( array $fields, array $schema, string $context = self::CONTEXT_PUBLIC ): array {
		foreach ( $schema as $key => $field ) {
			if ( ! is_array( $field ) || 'image' !== ( $field['type'] ?? '' ) ) {
				continue;
			}

			$resolved = self::resolve_attachment( $fields[ $key ] ?? null );

			$decorative = ! empty( $fields[ $key . self::SUFFIX_DECORATIVE ] );
			$visual     = self::visual_mode( $fields[ $key . self::SUFFIX_VISUALMODE ] ?? null );

			// A field whose schema never offered a visual-mode toggle is a
			// plain image slot: picking an attachment IS choosing media. Only
			// a mockup-backed field (which declares the sibling) can sit in
			// `default` while holding an attachment.
			if ( ! isset( $schema[ $key . self::SUFFIX_VISUALMODE ] ) ) {
				$visual = null === $resolved ? 'default' : 'media';
			}

			if ( null === $resolved ) {
				$fields[ $key ] = null;
				continue;
			}

			$resolved['alt']         = $decorative ? '' : (string) ( $fields[ $key . self::SUFFIX_ALT ] ?? '' );
			$resolved['decorative']  = $decorative;
			$dm_field = $schema[ $key . self::SUFFIX_DISPLAYMODE ] ?? null;
			$dm_default = is_array( $dm_field ) && isset( $dm_field['default'] ) ? (string) $dm_field['default'] : 'natural';
			$resolved['displayMode'] = self::display_mode( $fields[ $key . self::SUFFIX_DISPLAYMODE ] ?? null, $dm_default );
			$resolved['focalPoint']  = array(
				'x' => self::focal( $fields[ $key . self::SUFFIX_FOCAL_X ] ?? null ),
				'y' => self::focal( $fields[ $key . self::SUFFIX_FOCAL_Y ] ?? null ),
			);
			$resolved['visualMode']  = $visual;

			// `id` is kept alongside `attachmentId` so React Shell 0.3.13 —
			// live during the Content-Studio-first deploy window — reads the
			// same value it always did from a superset it does not know about.
			$resolved['id'] = $resolved['attachmentId'];

			// On the public and preview paths an unusable attachment must
			// render as ABSENT, not as a broken <img>: the Shell's built-in
			// visual is the fallback. The editor gets the object anyway, so
			// it can tell the user WHY their pick stopped working.
			if ( self::CONTEXT_PUBLIC === $context && self::STATUS_OK !== $resolved['attachmentStatus'] ) {
				$fields[ $key ] = null;
				continue;
			}

			$fields[ $key ] = $resolved;
		}
		return $fields;
	}

	/**
	 * Same projection across a whole route payload.
	 *
	 * @param array<string, array<string, mixed>> $sections
	 * @return array<string, array<string, mixed>>
	 */
	public static function resolve_sections( string $route, array $sections, string $context = self::CONTEXT_PUBLIC ): array {
		foreach ( $sections as $section_key => $fields ) {
			if ( ! is_array( $fields ) ) {
				continue;
			}
			$schema = Manifest::fields( $route, (string) $section_key ) ?? array();
			if ( empty( $schema ) ) {
				continue;
			}
			$sections[ $section_key ] = self::resolve_section( $fields, $schema, $context );
		}
		return $sections;
	}
}
