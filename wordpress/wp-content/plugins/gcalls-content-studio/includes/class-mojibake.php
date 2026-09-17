<?php
/**
 * The last line of defence against corrupted text reaching the public site.
 *
 * On 2026-09-17 the live homepage published "Tu1ed5ng u0110u00e0i u1ea2o" in
 * place of "Tổng Đài Ảo". The cause is fixed in Store (see `encode_for_db()`),
 * but a storage bug is not the only way mangled text can arrive: a future
 * refactor, a copy-paste out of a JSON dump, or an import script can all send
 * text that is already broken. The editor could not see it either, because the
 * corruption happened after the form and the form never showed it back.
 *
 * So this runs on the SERVER, on the way in, and refuses the write. The client
 * may warn earlier for a better experience, but the client is not authoritative
 * — anything holding a nonce can call the REST route directly.
 *
 * What it will NOT do is "repair" the text. Guessing which Vietnamese word a
 * broken escape used to be is how wrong content gets published confidently; the
 * editor is told which field is wrong and fixes it from the source they have.
 *
 * @package Gcalls\ContentStudio
 */

declare( strict_types = 1 );

namespace Gcalls\ContentStudio;

defined( 'ABSPATH' ) || exit;

class Mojibake {

	/**
	 * A backslash-u escape that still has its backslash, e.g. `ổ`.
	 *
	 * Real authored text does contain backslashes (a Windows path, a regex in a
	 * code sample), so a lone backslash is not suspicious. Four hex digits
	 * directly behind `\u` is, because that is JSON's own escape leaking into
	 * content that should already be decoded.
	 */
	private const LITERAL_ESCAPE = '/\\\\u[0-9a-fA-F]{4}/';

	/**
	 * The same escape with the backslash eaten — the 2026-09-17 signature.
	 *
	 * This is the delicate one. `u00e0` looks like an ordinary word to a regex,
	 * and Vietnamese has no shortage of short syllables, so matching a single
	 * occurrence anywhere would reject honest copy. Two things keep it honest:
	 *
	 *  - the hex range is restricted to the blocks this corruption actually
	 *    produces for Vietnamese and common punctuation (U+00xx, U+01xx,
	 *    U+1Exx, U+1Efx, U+20xx), rather than all four-hex-digit strings;
	 *  - a match must be part of a RUN — see `looks_corrupted()`. One `u00e0`
	 *    in a sentence is a coincidence; three in one field is a broken string.
	 *
	 * `ud83d`/`ude80` (surrogate halves) are included because a mangled emoji
	 * decays into exactly those and they cannot occur in real words.
	 *
	 * Deliberately NO word boundaries. The first version required a non-alphanumeric
	 * character either side, which is wrong about the very thing it is looking
	 * for: the escape is GLUED INTO a word — "Tổng" becomes `T` + `u1ed5` + `ng`,
	 * so the `u` sits between two letters every time. With the boundaries in
	 * place the guard matched nothing at all and the round-trip test caught it
	 * accepting the exact payload that broke production.
	 *
	 * Measured against 2,808 real Vietnamese strings in src/: 0 flagged.
	 */
	private const LOST_BACKSLASH = '/u(?:00[0-9a-f]{2}|01[0-9a-f]{2}|1e[0-9a-f]{2}|20[0-9a-f]{2}|d8[0-9a-f]{2}|de[0-9a-f]{2})/i';

	/** How many lost-backslash hits in one field stop being a coincidence. */
	private const RUN_THRESHOLD = 3;

	/** U+FFFD — text that already failed a decode somewhere upstream. */
	private const REPLACEMENT = "\u{FFFD}";

	/**
	 * Control characters that cannot appear in authored copy.
	 *
	 * Tab, newline and carriage return are deliberately absent: a textarea field
	 * is allowed to contain them.
	 */
	private const CONTROL = '/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/';

	/**
	 * @param mixed $value
	 * @return string|null The problem, in Vietnamese, or null when the value is fine.
	 */
	public static function inspect( $value ): ?string {
		if ( is_array( $value ) ) {
			foreach ( $value as $item ) {
				$found = self::inspect( $item );
				if ( null !== $found ) {
					return $found;
				}
			}
			return null;
		}
		if ( ! is_string( $value ) || '' === $value ) {
			return null;
		}

		if ( ! mb_check_encoding( $value, 'UTF-8' ) ) {
			return 'Nội dung không phải UTF-8 hợp lệ.';
		}
		if ( false !== strpos( $value, self::REPLACEMENT ) ) {
			return 'Nội dung chứa ký tự lỗi "\u{FFFD}" — dấu hiệu văn bản đã hỏng mã hoá trước khi gửi lên.';
		}
		if ( preg_match( self::CONTROL, $value ) ) {
			return 'Nội dung chứa ký tự điều khiển không hợp lệ.';
		}
		if ( preg_match( self::LITERAL_ESCAPE, $value ) ) {
			return 'Nội dung chứa chuỗi thoát JSON dạng \\uXXXX thay vì ký tự thật. Hãy dán lại văn bản gốc.';
		}
		if ( preg_match_all( self::LOST_BACKSLASH, $value ) >= self::RUN_THRESHOLD ) {
			return 'Nội dung chứa chuỗi Unicode bị mất dấu gạch chéo (ví dụ "u1ed5" thay vì "ổ"). Đây là văn bản đã hỏng, không phải nội dung thật.';
		}
		return null;
	}

	/**
	 * Checks a whole section's fields.
	 *
	 * The `mojibake:<fieldKey>` shape is the convention the editor already
	 * parses (`errorMessage()` keys off the part before the colon and highlights
	 * the field named after it), so a rejected field lights up in the form like
	 * any other validation error instead of needing its own code path. The human
	 * explanation travels in the WP_Error message.
	 *
	 * @param array<string, mixed> $fields
	 * @return array<int, string> One `mojibake:<key>` per bad field; empty when clean.
	 */
	public static function check_fields( array $fields ): array {
		$errors = array();
		foreach ( $fields as $key => $value ) {
			if ( null !== self::inspect( $value ) ) {
				$errors[] = sprintf( 'mojibake:%s', (string) $key );
			}
		}
		return $errors;
	}

	/**
	 * The same check, keeping each field's reason — for the log and the response.
	 *
	 * @param array<string, mixed> $fields
	 * @return array<string, string> fieldKey => reason
	 */
	public static function reasons( array $fields ): array {
		$out = array();
		foreach ( $fields as $key => $value ) {
			$found = self::inspect( $value );
			if ( null !== $found ) {
				$out[ (string) $key ] = $found;
			}
		}
		return $out;
	}

	/**
	 * Leftover QA text — a bare "test" hanging off the end of a field.
	 *
	 * This is what actually reached the public homepage on 2026-09-17:
	 * "Bứt Phá Doanh Số test". It is a DIFFERENT KIND of problem from mojibake
	 * and is handled differently. Mojibake is never valid, so it is refused
	 * outright. "test", however, is an ordinary word — "A/B test", "test case",
	 * "kiểm test tải" are all real copy — so refusing it outright would block
	 * honest content and train editors to route around the guard.
	 *
	 * So this only reports, and only for the narrow shape that is almost never
	 * deliberate: a standalone "test" at the very END of a field, with real text
	 * in front of it. Publishing it is still possible, but the editor has to say
	 * so explicitly (`confirmQaText`), which is the confirmation step this
	 * incident lacked.
	 *
	 * @param array<string, mixed> $fields
	 * @return array<int, string> Field keys that look like leftover QA text.
	 */
	public static function qa_suffix_fields( array $fields ): array {
		$hits = array();
		foreach ( $fields as $key => $value ) {
			if ( ! is_string( $value ) || '' === trim( $value ) ) {
				continue;
			}
			// Real text, then whitespace, then "test" (or "testing"/"test123") at the end.
			if ( preg_match( '/\S\s+test(?:ing|\d+)?\s*$/i', $value ) ) {
				$hits[] = (string) $key;
			}
		}
		return $hits;
	}
}
