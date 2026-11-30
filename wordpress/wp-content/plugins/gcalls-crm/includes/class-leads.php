<?php
namespace GcallsCrm;

defined( 'ABSPATH' ) || exit;

/**
 * Lead intake: allowlist, normalization, validation, attribution, spam scoring,
 * repeat detection and the idempotent insert.
 *
 * Counting policy (approved by the site owner, 2026-11-30):
 *
 *   - Same email + phone + interested products, sent again LESS THAN 10 minutes
 *     after the FIRST of those submissions: one lead row is kept and its
 *     submission_count goes up. The first lead's content is never overwritten.
 *   - 10 minutes or more after the first submission, or a different product
 *     selection: a new lead row. It is not marked as a duplicate.
 *   - A retry carrying the SAME submission_uuid adds no row and does not move
 *     the counter, even when the retries arrive at the same moment.
 *
 * Nothing is merged, blocked or deleted for looking like spam.
 *
 * The window is anchored on the first row's created_at and is never extended by
 * a later submission, so ten minutes after the first send the visitor always
 * gets a fresh lead no matter how often they pressed the button in between.
 */
final class Leads {
	const CAPS = array(
		'full_name'       => 120,
		'phone'           => 32,
		'email'           => 254,
		'company'         => 160,
		'job_title'       => 120,
		'message'         => 2000,
		'form_page_title' => 200,
		'cta_id'          => 120,
		'cta_location'    => 120,
		'utm'             => 200,
		'url'             => 500,
	);

	const ALLOWED_KEYS = array(
		'submission_uuid', 'full_name', 'phone', 'email', 'company', 'job_title', 'interested_products', 'message',
		'consent', 'website', 'form_opened_at', 'attribution',
	);

	const ATTR_KEYS = array(
		'first_landing_page', 'first_referrer', 'first_touch_at', 'first_utm',
		'form_page_url', 'form_page_title', 'cta_id', 'cta_location', 'referrer_url',
		'utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'gclid', 'fbclid', 'device_type',
	);

	const UTM_KEYS = array( 'utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term' );

	/** 3 products + solutions (GCALLS-028 taxonomy: Voicebot is a solution). */
	public static function products(): array {
		return array(
			'gcalls_plus_webphone'   => 'Gcalls Plus Webphone',
			'qa_qc_center'           => 'QA/QC Center – QC Bot AI',
			'gcalls_cx'              => 'Gcalls CX',
			'voicebot_ai'            => 'Voicebot AI',
			'crm_erp_integration'    => 'Tổng đài tích hợp CRM/ERP',
			'helpdesk_integration'   => 'Tổng đài tích hợp Helpdesk',
			'pos_integration'        => 'Tổng đài tích hợp POS',
			'international_calling'  => 'Tổng đài quốc tế',
			'cloud_call_center'      => 'Cloud Call Center',
			'hotline_1800_1900_voip' => 'Đầu số 1800/1900/VoIP',
			'contact_center'         => 'Contact Center',
			'outsourcing'            => 'Thuê ngoài nhân sự',
			'other'                  => 'Khác / Chưa xác định',
		);
	}

	public static function product_labels( string $csv ): string {
		$labels = array();
		foreach ( array_filter( explode( ',', $csv ) ) as $k ) {
			$labels[] = self::products()[ $k ] ?? $k;
		}
		return implode( ', ', $labels );
	}

	// ------------------------------------------------------------------ parsing

	/** One line of plain text: no tags, no CR/LF/control chars, collapsed whitespace. */
	public static function line( $v, int $cap ): string {
		if ( ! is_string( $v ) ) {
			return '';
		}
		$v = (string) preg_replace( '/[\x00-\x1F\x7F\x{2028}\x{2029}]/u', ' ', $v );
		$v = wp_strip_all_tags( $v );
		$v = trim( (string) preg_replace( '/\s+/u', ' ', $v ) );
		return mb_substr( $v, 0, $cap + 1 );
	}

	public static function multiline( $v, int $cap ): string {
		if ( ! is_string( $v ) ) {
			return '';
		}
		$v = str_replace( "\r\n", "\n", $v );
		$v = (string) preg_replace( '/[\x00-\x09\x0B-\x1F\x7F]/u', ' ', $v );
		$v = wp_strip_all_tags( $v );
		$v = trim( (string) preg_replace( "/\n{3,}/", "\n\n", $v ) );
		return mb_substr( $v, 0, $cap + 1 );
	}

	public static function normalize_email( string $raw ): string {
		$v = trim( $raw, " \t" );
		if ( '' === $v || strlen( $v ) > self::CAPS['email'] || 1 === preg_match( '/[\x00-\x20\x7F]|[\x{200E}\x{200F}\x{202A}-\x{202E}\x{2066}-\x{2069}]/u', $v ) ) {
			return '';
		}
		$at = strrpos( $v, '@' );
		if ( false === $at ) {
			return '';
		}
		$v = substr( $v, 0, $at ) . '@' . strtolower( substr( $v, $at + 1 ) );
		return false !== is_email( $v ) ? $v : '';
	}

	/** Vietnamese-first normalization, ported from Core 0.10.17 (reviewed). */
	public static function normalize_phone( string $raw ): array {
		$none = array( 'e164' => '', 'display' => '' );
		$raw  = trim( $raw );
		if ( '' === $raw || mb_strlen( $raw ) > 32 || 1 !== preg_match( '/^[\s(]*\+?[\d\s.\-()]+$/', $raw ) ) {
			return $none;
		}
		$plus   = str_starts_with( ltrim( $raw, " (\t" ), '+' );
		$digits = (string) preg_replace( '/\D+/', '', $raw );
		$nsn    = null;
		if ( $plus && str_starts_with( $digits, '84' ) ) {
			$nsn = substr( $digits, 2 );
		} elseif ( ! $plus && str_starts_with( $digits, '84' ) && in_array( strlen( $digits ), array( 11, 12 ), true ) ) {
			$nsn = substr( $digits, 2 );
		} elseif ( ! $plus && str_starts_with( $digits, '0' ) ) {
			$nsn = substr( $digits, 1 );
		}
		if ( null !== $nsn ) {
			if ( str_starts_with( $nsn, '0' ) && ( $plus || str_starts_with( $digits, '84' ) ) ) {
				$nsn = substr( $nsn, 1 );
			}
			if ( 1 === preg_match( '/^[35789]\d{8}$/', $nsn ) ) {
				$l = '0' . $nsn;
				return array( 'e164' => '+84' . $nsn, 'display' => substr( $l, 0, 4 ) . ' ' . substr( $l, 4, 3 ) . ' ' . substr( $l, 7 ) );
			}
			if ( 1 === preg_match( '/^2\d{9}$/', $nsn ) ) {
				$l    = '0' . $nsn;
				$area = in_array( substr( $l, 0, 3 ), array( '024', '028' ), true ) ? 3 : 4;
				$rest = substr( $l, $area );
				return array( 'e164' => '+84' . $nsn, 'display' => substr( $l, 0, $area ) . ' ' . substr( $rest, 0, 4 ) . ' ' . substr( $rest, 4 ) );
			}
			return $none;
		}
		if ( $plus && 1 === preg_match( '/^[1-9]\d{7,14}$/', $digits ) ) {
			return array( 'e164' => '+' . $digits, 'display' => '+' . $digits );
		}
		return $none;
	}

	/** Same-site URL only; query string is reduced to attribution keys so PII in a URL is never stored. */
	public static function site_url( $v ): string {
		$v = self::line( $v, self::CAPS['url'] );
		if ( '' === $v ) {
			return '';
		}
		$p    = wp_parse_url( $v );
		$home = wp_parse_url( home_url() );
		if ( ! is_array( $p ) || empty( $p['host'] ) || strtolower( $p['host'] ) !== strtolower( (string) ( $home['host'] ?? '' ) ) ) {
			return '';
		}
		return self::strip_query( $v );
	}

	/** Any http(s) URL (referrers), reduced to scheme+host+path plus allowlisted attribution params. */
	public static function any_url( $v ): string {
		$v = self::line( $v, self::CAPS['url'] );
		$p = wp_parse_url( $v );
		if ( ! is_array( $p ) || empty( $p['host'] ) || ! in_array( strtolower( (string) ( $p['scheme'] ?? '' ) ), array( 'http', 'https' ), true ) ) {
			return '';
		}
		return self::strip_query( $v );
	}

	private static function strip_query( string $url ): string {
		$p    = wp_parse_url( $url );
		$base = strtolower( $p['scheme'] ?? 'https' ) . '://' . strtolower( $p['host'] ) . ( isset( $p['port'] ) ? ':' . (int) $p['port'] : '' ) . ( $p['path'] ?? '/' );
		$keep = array();
		if ( ! empty( $p['query'] ) ) {
			parse_str( $p['query'], $q );
			foreach ( array_merge( self::UTM_KEYS, array( 'gclid', 'fbclid' ) ) as $k ) {
				if ( isset( $q[ $k ] ) && is_string( $q[ $k ] ) ) {
					$val = self::attr_value( $q[ $k ] );
					if ( '' !== $val ) {
						$keep[ $k ] = $val;
					}
				}
			}
		}
		return mb_substr( $keep ? $base . '?' . http_build_query( $keep ) : $base, 0, self::CAPS['url'] );
	}

	/** UTM/click-id value; anything that looks like an email or phone number is dropped (PII in UTM). */
	public static function attr_value( $v ): string {
		$v = self::line( $v, self::CAPS['utm'] );
		$v = mb_substr( $v, 0, self::CAPS['utm'] );
		if ( 1 === preg_match( '/@|\+?\d[\d\s.\-]{8,}\d/', $v ) ) {
			return '';
		}
		return $v;
	}

	public static function iso_to_mysql( $v ): ?string {
		if ( ! is_string( $v ) || '' === $v ) {
			return null;
		}
		$t = strtotime( $v );
		if ( false === $t || $t > time() + 300 || $t < time() - 400 * DAY_IN_SECONDS ) {
			return null;
		}
		return gmdate( 'Y-m-d H:i:s', $t );
	}

	/**
	 * @return array{0: array<string,mixed>, 1: array<string,string>} [lead, errors]
	 */
	public static function parse( array $data ): array {
		$errors = array();
		foreach ( array_keys( $data ) as $k ) {
			if ( ! in_array( $k, self::ALLOWED_KEYS, true ) ) {
				$errors['_'] = 'unknown_field';
			}
		}

		$uuid = is_string( $data['submission_uuid'] ?? null ) ? strtolower( trim( $data['submission_uuid'] ) ) : '';
		if ( ! wp_is_uuid( $uuid ) ) {
			$errors['submission_uuid'] = 'invalid';
		}

		$name = self::line( $data['full_name'] ?? '', self::CAPS['full_name'] );
		if ( '' === $name ) {
			$errors['full_name'] = 'required';
		} elseif ( mb_strlen( $name ) > self::CAPS['full_name'] || 1 !== preg_match( '/\p{L}/u', $name ) ) {
			$errors['full_name'] = 'invalid';
		}

		$email_raw = is_string( $data['email'] ?? null ) ? $data['email'] : '';
		$email     = self::normalize_email( $email_raw );
		if ( '' === trim( $email_raw ) ) {
			$errors['email'] = 'required';
		} elseif ( '' === $email ) {
			$errors['email'] = 'invalid';
		}

		$phone_raw = is_string( $data['phone'] ?? null ) ? $data['phone'] : '';
		$phone     = self::normalize_phone( $phone_raw );
		if ( '' === trim( $phone_raw ) ) {
			$errors['phone'] = 'required';
		} elseif ( '' === $phone['e164'] ) {
			$errors['phone'] = 'invalid';
		}

		foreach ( array( 'company', 'job_title' ) as $k ) {
			$v = self::line( $data[ $k ] ?? '', self::CAPS[ $k ] );
			if ( mb_strlen( $v ) > self::CAPS[ $k ] ) {
				$errors[ $k ] = 'too_long';
			}
		}
		$message = self::multiline( $data['message'] ?? '', self::CAPS['message'] );
		if ( mb_strlen( $message ) > self::CAPS['message'] ) {
			$errors['message'] = 'too_long';
		}

		$products = array();
		$raw_p    = $data['interested_products'] ?? array();
		$raw_p    = is_string( $raw_p ) ? array( $raw_p ) : ( is_array( $raw_p ) ? $raw_p : array() );
		foreach ( $raw_p as $p ) {
			if ( is_string( $p ) && isset( self::products()[ $p ] ) ) {
				$products[ $p ] = true;
			} else {
				$errors['interested_products'] = 'invalid';
			}
		}

		if ( ! in_array( $data['consent'] ?? null, array( true, 1, '1' ), true ) ) {
			$errors['consent'] = 'required';
		}

		$attr_in = is_array( $data['attribution'] ?? null ) ? $data['attribution'] : array();
		$attr    = self::attribution( $attr_in );

		$lead = array(
			'submission_uuid'     => $uuid,
			'full_name'           => mb_substr( $name, 0, self::CAPS['full_name'] ),
			'email'               => $email,
			'phone'               => $phone['e164'],
			'phone_display'       => $phone['display'],
			'company'             => mb_substr( self::line( $data['company'] ?? '', self::CAPS['company'] ), 0, self::CAPS['company'] ),
			'job_title'           => mb_substr( self::line( $data['job_title'] ?? '', self::CAPS['job_title'] ), 0, self::CAPS['job_title'] ),
			'interested_products' => implode( ',', array_keys( $products ) ),
			'message'             => mb_substr( $message, 0, self::CAPS['message'] ),
			'consent'             => isset( $errors['consent'] ) ? 0 : 1,
			'honeypot_triggered'  => ( is_string( $data['website'] ?? null ) && '' !== trim( $data['website'] ) ) ? 1 : 0,
			'form_opened_at'      => is_numeric( $data['form_opened_at'] ?? null ) ? (int) $data['form_opened_at'] : 0,
			'raw_name'            => is_string( $data['full_name'] ?? null ) ? $data['full_name'] : '',
			'raw_message'         => is_string( $data['message'] ?? null ) ? $data['message'] : '',
		) + $attr;

		return array( $lead, $errors );
	}

	public static function attribution( array $a ): array {
		$out = array(
			'first_landing_page' => self::site_url( $a['first_landing_page'] ?? '' ),
			'first_referrer'     => self::any_url( $a['first_referrer'] ?? '' ),
			'first_touch_at'     => self::iso_to_mysql( $a['first_touch_at'] ?? '' ),
			'form_page_url'      => self::site_url( $a['form_page_url'] ?? '' ),
			'form_page_title'    => mb_substr( self::line( $a['form_page_title'] ?? '', self::CAPS['form_page_title'] ), 0, self::CAPS['form_page_title'] ),
			'cta_id'             => self::registry_id( $a['cta_id'] ?? '' ),
			'cta_location'       => self::registry_id( $a['cta_location'] ?? '' ),
			'referrer_url'       => self::any_url( $a['referrer_url'] ?? '' ),
			'device_type'        => in_array( $a['device_type'] ?? '', array( 'desktop', 'mobile', 'tablet' ), true ) ? $a['device_type'] : 'unknown',
		);
		foreach ( array_merge( self::UTM_KEYS, array( 'gclid', 'fbclid' ) ) as $k ) {
			$out[ $k ] = self::attr_value( $a[ $k ] ?? '' );
		}
		$first_utm = array();
		if ( is_array( $a['first_utm'] ?? null ) ) {
			foreach ( array_merge( self::UTM_KEYS, array( 'gclid', 'fbclid' ) ) as $k ) {
				$v = self::attr_value( $a['first_utm'][ $k ] ?? '' );
				if ( '' !== $v ) {
					$first_utm[ $k ] = $v;
				}
			}
		}
		$out['first_utm']    = $first_utm ? wp_json_encode( $first_utm ) : null;
		$out['first_source'] = self::classify( $first_utm, $first_utm['gclid'] ?? '', $first_utm['fbclid'] ?? '', $out['first_referrer'] );
		$out['lead_source']  = self::classify( array_intersect_key( $out, array_flip( self::UTM_KEYS ) ), $out['gclid'], $out['fbclid'], $out['referrer_url'] ?: $out['first_referrer'] );
		return $out;
	}

	/** Measurement-registry ids are lowercase slugs; anything else is dropped rather than invented. */
	public static function registry_id( $v ): string {
		$v = is_string( $v ) ? trim( $v ) : '';
		return 1 === preg_match( '/^[a-z0-9][a-z0-9_.:\-]{0,119}$/', $v ) ? $v : '';
	}

	/**
	 * Category labels, in filter order. 'Other/Unknown' is only read from rows saved
	 * before 0.1.3; classify() no longer produces it (an unmapped UTM is 'Other (UTM)'
	 * and its filtered value stays visible through origin()).
	 */
	const SOURCE_LABELS = array( 'Facebook', 'LinkedIn', 'TikTok', 'Zalo', 'Google Ads', 'Google Organic', 'AI Assistant', 'Email', 'Referral', 'Affiliate/Partner', 'Direct', 'Other (UTM)', 'Other/Unknown' );

	/** AI assistants that send visitors (utm_source value or referrer host). */
	const AI_SOURCE_RE = '/(^|[^a-z])(chatgpt|openai|perplexity|gemini|copilot|claude|bard)([^a-z]|$)/';
	const AI_HOST_RE   = '/(^|\.)(chatgpt\.com|openai\.com|perplexity\.ai|gemini\.google\.com|bard\.google\.com|copilot\.microsoft\.com|claude\.ai)$/';

	/**
	 * UTM first, then click id, then referrer, else Direct. Only the stored, already
	 * filtered values are read: nothing is guessed when there is no data.
	 */
	public static function classify( array $utm, string $gclid, string $fbclid, string $referrer ): string {
		$src = strtolower( (string) ( $utm['utm_source'] ?? '' ) );
		$med = strtolower( (string) ( $utm['utm_medium'] ?? '' ) );
		if ( '' !== $src || '' !== $med ) {
			if ( 1 === preg_match( '/google|adwords/', $src ) && 1 === preg_match( '/cpc|ppc|paid|ads/', $med ) ) {
				return 'Google Ads';
			}
			if ( 1 === preg_match( '/e-?mail|newsletter/', $med . ' ' . $src ) ) {
				return 'Email';
			}
			if ( 1 === preg_match( '/affiliate|partner/', $med . ' ' . $src ) ) {
				return 'Affiliate/Partner';
			}
			// Before Google Organic: gemini.google.com is an assistant, not search.
			if ( 1 === preg_match( self::AI_SOURCE_RE, $src ) ) {
				return 'AI Assistant';
			}
			$map = array(
				'Facebook'       => '/facebook|^fb$|instagram|meta/',
				'LinkedIn'       => '/linkedin|lnkd/',
				'TikTok'         => '/tiktok/',
				'Zalo'           => '/zalo/',
				'Google Organic' => '/google/',
			);
			foreach ( $map as $label => $re ) {
				if ( 1 === preg_match( $re, $src ) ) {
					return $label;
				}
			}
			return 'referral' === $med ? 'Referral' : 'Other (UTM)';
		}
		if ( '' !== $gclid ) {
			return 'Google Ads';
		}
		if ( '' !== $fbclid ) {
			return 'Facebook';
		}
		if ( '' === $referrer ) {
			return 'Direct';
		}
		$host = strtolower( (string) wp_parse_url( $referrer, PHP_URL_HOST ) );
		if ( $host === strtolower( (string) wp_parse_url( home_url(), PHP_URL_HOST ) ) ) {
			return 'Direct';
		}
		$hosts = array(
			'AI Assistant'   => self::AI_HOST_RE,
			'Email'          => '/^(mail\.google\.com|outlook\.live\.com|outlook\.office\.com|mail\.yahoo\.com)$/',
			'Facebook'       => '/(^|\.)(facebook\.com|fb\.com|instagram\.com|messenger\.com)$/',
			'LinkedIn'       => '/(^|\.)(linkedin\.com|lnkd\.in)$/',
			'TikTok'         => '/(^|\.)tiktok\.com$/',
			'Zalo'           => '/(^|\.)zalo\.(me|vn)$/',
			'Google Organic' => '/(^|\.)google\.[a-z.]+$/',
		);
		foreach ( $hosts as $label => $re ) {
			if ( 1 === preg_match( $re, $host ) ) {
				return $label;
			}
		}
		return 'Referral';
	}

	/**
	 * Where the label came from, built only from the stored (already filtered) columns,
	 * so an Admin can see e.g. "utm_source=chatgpt.com" next to the category. Empty
	 * string when the lead carried no UTM, click id or external referrer.
	 */
	public static function origin( array $l ): string {
		$parts = array();
		foreach ( array( 'utm_source', 'utm_medium', 'utm_campaign' ) as $k ) {
			if ( '' !== (string) ( $l[ $k ] ?? '' ) ) {
				$parts[] = $k . '=' . $l[ $k ];
			}
		}
		if ( ! $parts ) {
			if ( '' !== (string) ( $l['gclid'] ?? '' ) ) {
				$parts[] = 'gclid';
			} elseif ( '' !== (string) ( $l['fbclid'] ?? '' ) ) {
				$parts[] = 'fbclid';
			} else {
				$ref  = (string) ( $l['referrer_url'] ?? '' ) ?: (string) ( $l['first_referrer'] ?? '' );
				$host = '' !== $ref ? strtolower( (string) wp_parse_url( $ref, PHP_URL_HOST ) ) : '';
				if ( '' !== $host && $host !== strtolower( (string) wp_parse_url( home_url(), PHP_URL_HOST ) ) ) {
					$parts[] = 'referrer=' . $host;
				}
			}
		}
		return implode( ' · ', $parts );
	}

	// ------------------------------------------------------------------ spam

	public static function hash_identity( string $v ): string {
		return '' === $v ? '' : hash_hmac( 'sha256', strtolower( $v ), wp_salt( 'auth' ) . '|gcalls-crm-identity' );
	}

	/** How long one lead keeps absorbing repeats, counted from its own created_at. */
	const DEDUPE_WINDOW_SECONDS = 600;

	/**
	 * The identity of a submission for counting purposes: email + phone + products.
	 *
	 * Built from the ALREADY NORMALISED values, so "+84912..." and "0912 ..." and a
	 * capitalised mail domain all land on the same key. Products are sorted first:
	 * the stored list keeps the order the visitor ticked the boxes in, but ticking
	 * A then B must count as the same choice as B then A.
	 *
	 * Keyed material only — the column holds an HMAC, never an address or a number,
	 * so the dedupe index cannot become a second copy of the contact list.
	 */
	public static function dedupe_key( array $lead ): string {
		$products = array_filter( explode( ',', (string) ( $lead['interested_products'] ?? '' ) ) );
		sort( $products, SORT_STRING );
		return hash_hmac(
			'sha256',
			implode(
				'|',
				array(
					self::hash_identity( (string) $lead['email'] ),
					self::hash_identity( (string) $lead['phone'] ),
					implode( ',', $products ),
				)
			),
			wp_salt( 'auth' ) . '|gcalls-crm-dedupe'
		);
	}

	/** @return array{score:int, reasons:string[], rapid:int, invalid:int, repeat:int} */
	public static function score( array $lead, int $recent_from_requester ): array {
		global $wpdb;
		$t       = Schema::table( 'leads' );
		$reasons = array();
		$score   = 0;

		$repeat = (int) $wpdb->get_var(
			$wpdb->prepare(
				"SELECT COUNT(*) FROM {$t} WHERE (email_hash = %s OR phone_hash = %s) AND submission_uuid <> %s",
				self::hash_identity( $lead['email'] ),
				self::hash_identity( $lead['phone'] ),
				$lead['submission_uuid']
			)
		);

		if ( $lead['honeypot_triggered'] ) {
			$score    += 70;
			$reasons[] = 'honeypot';
		}

		$rapid = 0;
		if ( $lead['form_opened_at'] > 0 ) {
			$elapsed = time() - (int) floor( $lead['form_opened_at'] / 1000 );
			if ( $elapsed > -60 && $elapsed < 3 ) { // small negative = client clock skew
				$rapid = 1;
				$score    += 30;
				$reasons[] = 'filled_in_under_3s';
			}
		}
		if ( $recent_from_requester >= 5 ) {
			$rapid = 1;
			$score    += 30;
			$reasons[] = 'many_submissions_10min';
		}

		$invalid = 0;
		$markup  = static fn( string $v ): bool => 1 === preg_match( '#https?://|www\.|<[a-z/!]#i', $v );
		if ( $markup( $lead['raw_name'] ) || 1 === preg_match( '/@/', $lead['full_name'] ) ) {
			$invalid   = 1;
			$score    += 25;
			$reasons[] = 'name_has_link_or_markup';
		}
		if ( preg_match_all( '#https?://#i', $lead['raw_message'] ) >= 3 || 1 === preg_match( '#<script|<a\s#i', $lead['raw_message'] ) ) {
			$invalid   = 1;
			$score    += 25;
			$reasons[] = 'message_links_or_markup';
		}
		if ( 1 === preg_match( '/(.)\1{5,}/u', $lead['full_name'] ) ) {
			$invalid   = 1;
			$score    += 15;
			$reasons[] = 'repeated_characters';
		}

		return array(
			'score'   => min( 100, $score ),
			'reasons' => $reasons,
			'rapid'   => $rapid,
			'invalid' => $invalid,
			'repeat'  => $repeat,
		);
	}

	// ------------------------------------------------------------------ storage

	/**
	 * PORTABILITY NOTE for everything below.
	 *
	 * Production is MariaDB; the acceptance harness runs the same plugin on
	 * SQLite inside WordPress Playground. The first version of this code used
	 * DATE_SUB, FIND_IN_SET, CONCAT_WS and UPDATE ... ORDER BY ... LIMIT, all of
	 * which the SQLite layer silently does not apply: every submission quietly
	 * became its own lead and the counter never moved. So the window cutoff is
	 * computed in PHP, and the only statements used here are INSERT IGNORE,
	 * SELECT ... ORDER BY ... LIMIT 1 and UPDATE ... WHERE id = N.
	 */

	/** The oldest created_at that still belongs to an open window, as a SQL datetime. */
	private static function window_floor( string $now ): string {
		return gmdate( 'Y-m-d H:i:s', strtotime( $now . ' UTC' ) - self::DEDUPE_WINDOW_SECONDS );
	}

	/**
	 * Claim this submission_uuid exactly once, process-wide.
	 *
	 * The PRIMARY KEY does the work: of any number of simultaneous retries
	 * carrying the same uuid, exactly one INSERT lands and becomes the owner.
	 * Everyone else is told "already seen" and is handed the lead the owner
	 * ended up with, without touching the counter.
	 *
	 * @return array{0:bool,1:int} [we own this uuid?, lead already bound to it]
	 */
	private static function claim_submission( string $uuid, string $now ): array {
		global $wpdb;
		$t = Schema::table( 'submissions' );
		// phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared -- table name from prefix.
		$wpdb->query( $wpdb->prepare( "INSERT IGNORE INTO {$t} (submission_uuid, lead_id, created_at) VALUES (%s, 0, %s)", $uuid, $now ) );
		if ( 1 === (int) $wpdb->rows_affected ) {
			return array( true, 0 );
		}
		// phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared
		$bound = (int) $wpdb->get_var( $wpdb->prepare( "SELECT lead_id FROM {$t} WHERE submission_uuid = %s", $uuid ) );
		return array( false, $bound );
	}

	/** Give the uuid back when nothing was stored, so a retry is not made to wait. */
	private static function release_submission( string $uuid ): void {
		global $wpdb;
		$t = Schema::table( 'submissions' );
		// phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared
		$wpdb->query( $wpdb->prepare( "DELETE FROM {$t} WHERE submission_uuid = %s AND lead_id = 0", $uuid ) );
	}

	private static function bind_submission( string $uuid, int $lead_id ): void {
		global $wpdb;
		$t = Schema::table( 'submissions' );
		// phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared
		$wpdb->query( $wpdb->prepare( "UPDATE {$t} SET lead_id = %d WHERE submission_uuid = %s", $lead_id, $uuid ) );
	}

	/** The lead currently holding the open window for this identity, or 0. */
	private static function open_window_lead( string $dedupe_key, string $now ): int {
		global $wpdb;
		$t = Schema::table( 'leads' );
		// phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared
		return (int) $wpdb->get_var(
			$wpdb->prepare(
				"SELECT id FROM {$t}
				  WHERE dedupe_key = %s AND dedupe_key <> '' AND trashed_at IS NULL AND created_at > %s
				  ORDER BY id DESC LIMIT 1",
				$dedupe_key,
				self::window_floor( $now )
			)
		);
	}

	/**
	 * Count one more send against an existing lead.
	 *
	 * Increment by primary key, computed inside the database, so two owners that
	 * both found the same open window add one each instead of both writing the
	 * same number. `created_at` is never touched: the window belongs to the first
	 * submission and a repeat must not push its end further away.
	 */
	private static function count_into( int $lead_id, string $now ): void {
		global $wpdb;
		$t = Schema::table( 'leads' );
		// phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared
		$wpdb->query(
			$wpdb->prepare(
				"UPDATE {$t} SET submission_count = submission_count + 1, last_submission_at = %s, updated_at = %s WHERE id = %d",
				$now,
				$now,
				$lead_id
			)
		);
	}

	/** Submissions older than a day can no longer match a 10-minute window. */
	private static function prune_submissions( string $now ): void {
		global $wpdb;
		if ( 0 !== random_int( 0, 99 ) ) {
			return;
		}
		$t = Schema::table( 'submissions' );
		// phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared
		$wpdb->query( $wpdb->prepare( "DELETE FROM {$t} WHERE created_at < %s", gmdate( 'Y-m-d H:i:s', strtotime( $now . ' UTC' ) - DAY_IN_SECONDS ) ) );
	}

	/** Next window number for this identity: windows are numbered, not timestamped. */
	private static function next_slot( string $dedupe_key ): int {
		global $wpdb;
		$t = Schema::table( 'leads' );
		// phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared
		return 1 + (int) $wpdb->get_var(
			$wpdb->prepare( "SELECT COALESCE(MAX(dedupe_slot), -1) FROM {$t} WHERE dedupe_key = %s", $dedupe_key )
		);
	}

	/**
	 * Idempotent insert. Returns [lead row, created?].
	 *
	 * Order of business, which is what makes it correct:
	 *
	 *   0. Claim the submission_uuid. Only the claim owner may change anything;
	 *      every other retry of that uuid is handed the same lead and leaves the
	 *      counter where it is, however many arrive at once.
	 *   1. An open window for this identity -> count one more send into it.
	 *   2. Otherwise -> insert a new lead in the next window slot for the identity.
	 *
	 * Losing the UNIQUE race on (dedupe_key, dedupe_slot) is not an error: the
	 * next pass of the loop finds the winner's row and counts into it instead.
	 */
	public static function insert( array $lead, array $spam ): array {
		global $wpdb;
		$t   = Schema::table( 'leads' );
		$now = current_time( 'mysql', true );

		$row = array(
			'lead_uuid'           => wp_generate_uuid4(),
			'lead_code'           => self::new_code(),
			'submission_uuid'     => $lead['submission_uuid'],
			'dedupe_key'          => self::dedupe_key( $lead ),
			'dedupe_slot'         => 0,
			'submission_count'    => 1,
			'last_submission_at'  => $now,
			'created_at'          => $now,
			'updated_at'          => $now,
			'full_name'           => $lead['full_name'],
			'phone'               => $lead['phone'],
			'phone_display'       => $lead['phone_display'],
			'email'               => $lead['email'],
			'email_hash'          => self::hash_identity( $lead['email'] ),
			'phone_hash'          => self::hash_identity( $lead['phone'] ),
			'company'             => $lead['company'],
			'job_title'           => $lead['job_title'],
			'interested_products' => $lead['interested_products'],
			'message'             => $lead['message'],
			'consent'             => 1,
			'consent_at'          => $now,
			'repeat_count'        => $spam['repeat'],
			'spam_score'          => $spam['score'],
			'suspected_spam'      => $spam['score'] >= 50 ? 1 : 0,
			'spam_reasons'        => implode( ',', $spam['reasons'] ),
			'honeypot_triggered'  => $lead['honeypot_triggered'],
			'rapid_submission'    => $spam['rapid'],
			'invalid_pattern'     => $spam['invalid'],
			'lark_sync_status'    => Settings::on( 'lark' ) ? 'pending' : 'disabled',
			'customer_email_status' => Settings::on( 'email' ) ? 'pending' : 'disabled',
		);
		foreach ( Leads::ATTR_KEYS as $k ) {
			if ( array_key_exists( $k, $lead ) ) {
				$row[ $k ] = $lead[ $k ];
			}
		}
		$row['first_source'] = $lead['first_source'];
		$row['lead_source']  = $lead['lead_source'];

		$created = false;
		$saved   = null;

		// (0) Exactly one caller per submission_uuid gets to change anything.
		list( $owns, $bound ) = self::claim_submission( $lead['submission_uuid'], $now );
		if ( ! $owns ) {
			for ( $wait = 0; $wait < 10 && $bound <= 0; $wait++ ) {
				usleep( 30000 ); // the owner is mid-insert; give it a moment.
				list( , $bound ) = self::claim_submission( $lead['submission_uuid'], $now );
			}
			if ( $bound > 0 ) {
				return array( self::get( $bound ), false );
			}
			// The owner died before binding a lead. Fall through and store this one
			// rather than drop a real enquiry; at worst the visitor is counted twice.
		}
		self::prune_submissions( $now );
		// A failed INSERT must not put the query (name, email, phone) into the PHP error log:
		// wpdb::print_error() logs the full SQL. Errors are suppressed here and replaced by a
		// fixed, PII-free line; the visitor gets storage_failed and keeps the form to retry.
		$prev_suppress = $wpdb->suppress_errors( true );
		// A lead_code collision (UNIQUE) also makes INSERT IGNORE a no-op; that case
		// is told apart from a submission replay by the missing row, and retried.
		for ( $try = 0; $try < 6 && ! $created && ! $saved; $try++ ) {
			if ( $try > 0 ) {
				$row['lead_code'] = self::new_code();
			}

			// (1) the same person asking about the same thing again, inside the window.
			$open = self::open_window_lead( $row['dedupe_key'], $now );
			if ( $open > 0 ) {
				self::count_into( $open, $now );
				self::bind_submission( $lead['submission_uuid'], $open );
				$saved = self::get( $open );
				if ( $saved ) {
					Audit::event( $open, 'repeat_counted', 'submission_count=' . (int) $saved['submission_count'] );
					break;
				}
			}

			// (2) a new lead, in the next window for this identity.
			$row['dedupe_slot'] = self::next_slot( $row['dedupe_key'] );
			$cols  = array_keys( $row );
			$place = array();
			$vals  = array();
			foreach ( $row as $v ) {
				if ( null === $v ) {
					$place[] = 'NULL';
				} else {
					$place[] = is_int( $v ) ? '%d' : '%s';
					$vals[]  = $v;
				}
			}
			$sql = "INSERT IGNORE INTO {$t} (`" . implode( '`,`', $cols ) . '`) VALUES (' . implode( ',', $place ) . ')';
			// phpcs:ignore WordPress.DB.PreparedSQL.NotPrepared -- fixed column names + placeholders.
			$wpdb->query( $wpdb->prepare( $sql, $vals ) );
			$created = 1 === (int) $wpdb->rows_affected;
			$failed  = '' !== (string) $wpdb->last_error;
			$saved   = self::by_submission( $lead['submission_uuid'] );
			if ( $created && $saved ) {
				self::bind_submission( $lead['submission_uuid'], (int) $saved['id'] );
			}
			// A lost (dedupe_key, dedupe_slot) race leaves created=false and no row of
			// our own: that is the normal concurrent path, so loop and let pass (1) or
			// (2) above pick up the winner instead of reporting a storage failure.
			if ( $failed && ! $saved ) {
				error_log( 'gcalls-crm: lead insert failed (db_error)' ); // phpcs:ignore WordPress.PHP.DevelopmentFunctions.error_log_error_log
				break;
			}
		}
		$wpdb->suppress_errors( $prev_suppress );
		if ( ! $saved ) {
			self::release_submission( $lead['submission_uuid'] );
		}
		if ( $created && $saved ) {
			Audit::event( (int) $saved['id'], 'created', 'source=' . $row['lead_source'] . ' repeat=' . $row['repeat_count'] . ' spam=' . $row['spam_score'] );
			if ( $row['repeat_count'] > 0 ) {
				Audit::event( (int) $saved['id'], 'repeat', 'Khách đã từng đăng ký (' . $row['repeat_count'] . ')' );
			}
		}
		return array( $saved, $created );
	}

	/**
	 * "GC-261124-K7QMX": date + 5 chars from an alphabet without 0/O/1/I/L. Assigned
	 * in the same INSERT as the row, so a concurrent replay never sees an empty code.
	 * The letters also keep Audit::redact() from reading the code as a phone number.
	 */
	public static function new_code(): string {
		$abc  = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
		$tail = '';
		for ( $i = 0; $i < 5; $i++ ) {
			$tail .= $abc[ random_int( 0, strlen( $abc ) - 1 ) ];
		}
		if ( 1 !== preg_match( '/[A-Z]/', $tail ) ) {
			$tail[0] = 'K';
		}
		return 'GC-' . gmdate( 'ymd' ) . '-' . $tail;
	}

	public static function by_submission( string $uuid ): ?array {
		global $wpdb;
		$t = Schema::table( 'leads' );
		$r = $wpdb->get_row( $wpdb->prepare( "SELECT * FROM {$t} WHERE submission_uuid = %s", $uuid ), ARRAY_A );
		return $r ?: null;
	}

	public static function get( int $id ): ?array {
		global $wpdb;
		$t = Schema::table( 'leads' );
		$r = $wpdb->get_row( $wpdb->prepare( "SELECT * FROM {$t} WHERE id = %d", $id ), ARRAY_A );
		return $r ?: null;
	}

	public static function patch( int $id, array $fields ): void {
		global $wpdb;
		$fields['updated_at'] = current_time( 'mysql', true );
		$wpdb->update( Schema::table( 'leads' ), $fields, array( 'id' => $id ) );
	}

	// ------------------------------------------------------------------ PII lifecycle

	/** Deletion requires full HubSpot sync + Lark record. @return string '' when allowed, else reason code. */
	public static function delete_blocker( array $lead ): string {
		if ( ! Settings::on( 'pii_delete' ) ) {
			return 'feature_off';
		}
		if ( 'complete' !== $lead['hubspot_sync_status'] ) {
			return 'hubspot_not_complete';
		}
		if ( empty( $lead['hubspot_contact_id'] ) || empty( $lead['hubspot_note_id'] ) ) {
			return 'hubspot_ids_missing';
		}
		if ( empty( $lead['lark_record_id'] ) ) {
			return 'lark_record_missing';
		}
		if ( 'purged' === $lead['local_pii_status'] ) {
			return 'already_purged';
		}
		return '';
	}

	public static function trash( int $id ): string {
		$lead = self::get( $id );
		if ( ! $lead ) {
			return 'not_found';
		}
		$block = self::delete_blocker( $lead );
		if ( '' !== $block ) {
			return $block;
		}
		self::patch( $id, array( 'local_pii_status' => 'trashed', 'trashed_at' => current_time( 'mysql', true ) ) );
		Audit::log( 'pii_trash', $lead['lead_uuid'], 'code=' . $lead['lead_code'] );
		return '';
	}

	public static function restore( int $id ): string {
		$lead = self::get( $id );
		if ( ! $lead || 'trashed' !== $lead['local_pii_status'] ) {
			return 'not_trashed';
		}
		self::patch( $id, array( 'local_pii_status' => 'present', 'trashed_at' => null ) );
		Audit::log( 'pii_restore', $lead['lead_uuid'], 'code=' . $lead['lead_code'] );
		return '';
	}

	/** Manual purge after confirmation. $force skips the trash wait (admin confirmed). */
	public static function purge( int $id, bool $force = false ): string {
		global $wpdb;
		$lead = self::get( $id );
		if ( ! $lead ) {
			return 'not_found';
		}
		$block = self::delete_blocker( $lead );
		if ( '' !== $block ) {
			return $block;
		}
		if ( 'trashed' !== $lead['local_pii_status'] ) {
			return 'not_trashed';
		}
		$days = (int) Settings::get( 'trash_days' );
		if ( ! $force && strtotime( $lead['trashed_at'] . ' UTC' ) > time() - $days * DAY_IN_SECONDS ) {
			return 'retention_window';
		}
		$hash = hash( 'sha256', implode( '|', array( $lead['lead_uuid'], $lead['submission_uuid'], $lead['lead_code'], $lead['lark_record_id'], $lead['hubspot_contact_id'], $lead['hubspot_note_id'], $lead['created_at'] ) ) );
		$null = array();
		foreach ( array( 'full_name', 'phone', 'phone_display', 'email', 'email_hash', 'phone_hash', 'company', 'job_title', 'message', 'internal_note',
			'first_landing_page', 'first_referrer', 'first_utm', 'form_page_url', 'form_page_title', 'referrer_url',
			'utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'gclid', 'fbclid' ) as $c ) {
			$null[] = "`{$c}` = NULL";
		}
		$t = Schema::table( 'leads' );
		// phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared
		$wpdb->query( $wpdb->prepare( "UPDATE {$t} SET " . implode( ',', $null ) . ", local_pii_status = 'purged', pii_deleted_at = %s, pii_deleted_by = %d, audit_hash = %s, updated_at = %s WHERE id = %d", current_time( 'mysql', true ), get_current_user_id(), $hash, current_time( 'mysql', true ), $id ) );
		$wpdb->delete( Schema::table( 'events' ), array( 'lead_id' => $id ), array( '%d' ) );
		Audit::log( 'pii_purge', $lead['lead_uuid'], 'code=' . $lead['lead_code'] . ' audit_hash=' . substr( $hash, 0, 16 ) );
		if ( '' !== (string) $lead['lark_record_id'] ) {
			Jobs::rearm( $id, 'lark' ); // Flags "Đã xóa PII WordPress" in Lark; Lark's own data is kept.
		}
		return '';
	}
}
