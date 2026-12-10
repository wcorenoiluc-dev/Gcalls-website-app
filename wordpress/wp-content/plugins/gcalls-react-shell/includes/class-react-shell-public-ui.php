<?php
/**
 * Site-wide public UI rendered by PHP (React Shell 0.4.7):
 *
 *  1. Contact widget — call + Messenger + Zalo OA — on EVERY public front-end page:
 *     React Shell routes AND theme-rendered pages (blog posts, archives,
 *     ordinary pages). It is printed in wp_footer, so it exists before and
 *     independently of the React bundle, Polylang, Content Studio, Core/forms
 *     or any config. React no longer renders its own copy, so it can never
 *     appear twice.
 *  2. Language switcher for theme-rendered pages (React renders its own in
 *     the Shell header). Same markup contract as the React one.
 *  3. Pre-mount fallback header for Shell routes, printed inside #root:
 *     logo + menu + switcher, replaced by React on mount. If the bundle is
 *     slow, 404s, or throws before rendering, the page still has a header.
 *
 * Data comes from public-ui.json, generated at build time from the TS sources
 * (src/config/navigation.ts, src/i18n/locales.ts, src/i18n/messages/vi.ts).
 * The constants below are only the last-resort fallback for a missing/corrupt
 * file; scripts/i18n-contract.mjs checks they match the generated data.
 *
 * Pending languages are never links: no href, no hreflang, nothing for a
 * crawler to follow. Nothing here adds a URL, a sitemap entry or a header.
 *
 * @package gcalls-react-shell
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

final class Gcalls_React_Shell_Public_UI {

	const FALLBACK_PHONE_HREF     = 'tel:+842873025469';
	const FALLBACK_PHONE          = '028 7302 5469';
	const FALLBACK_MESSENGER_HREF = 'https://m.me/gcallsvietnam';
	const FALLBACK_ZALO_HREF      = 'https://zalo.me/2550381247068031429';

	/** @var array<string,mixed>|null */
	private static $data = null;

	/** @var bool */
	private static $contact_printed = false;

	public static function init() {
		add_action( 'wp_enqueue_scripts', array( __CLASS__, 'enqueue' ), 5 );
		// Priority 5: before wp_print_footer_scripts (20), so public-ui.js finds this markup.
		add_action( 'wp_footer', array( __CLASS__, 'print_footer_ui' ), 5 );
	}

	/** Public front-end request that should carry the widget. */
	private static function is_public_request() {
		if ( is_admin() || wp_doing_ajax() || is_feed() || is_embed() ) {
			return false;
		}
		if ( defined( 'REST_REQUEST' ) && REST_REQUEST ) {
			return false;
		}
		if ( function_exists( 'is_customize_preview' ) && is_customize_preview() ) {
			return false;
		}
		return true;
	}

	/** @return array<string,mixed> */
	public static function data() {
		if ( null !== self::$data ) {
			return self::$data;
		}
		$fallback = array(
			'contact'    => array(
				'phone'         => self::FALLBACK_PHONE,
				'phoneHref'     => self::FALLBACK_PHONE_HREF,
				'messengerHref' => self::FALLBACK_MESSENGER_HREF,
				'zaloHref'      => self::FALLBACK_ZALO_HREF,
			),
			'primaryCta' => array( 'label' => 'Đăng ký tư vấn', 'path' => '/lien-he/' ),
			'navGroups'  => array(),
			'locales'    => array(
				array( 'code' => 'vi', 'bcp47' => 'vi', 'prefix' => '', 'label' => 'VI', 'name' => 'Tiếng Việt', 'public' => true ),
			),
			'strings'    => array(),
		);
		$file    = GCALLS_REACT_SHELL_DIR . 'public-ui.json';
		$decoded = is_readable( $file ) ? json_decode( (string) file_get_contents( $file ), true ) : null; // phpcs:ignore WordPress.WP.AlternativeFunctions.file_get_contents_file_get_contents -- local plugin asset.
		$data    = is_array( $decoded ) ? array_merge( $fallback, $decoded ) : $fallback;

		// Contact links are the one thing that must never be wrong or empty.
		$contact = is_array( $data['contact'] ) ? $data['contact'] : array();
		if ( empty( $contact['phoneHref'] ) || 0 !== strpos( (string) $contact['phoneHref'], 'tel:' ) ) {
			$contact['phoneHref'] = self::FALLBACK_PHONE_HREF;
		}
		if ( empty( $contact['messengerHref'] ) || 0 !== strpos( (string) $contact['messengerHref'], 'https://m.me/' ) ) {
			$contact['messengerHref'] = self::FALLBACK_MESSENGER_HREF;
		}
		if ( empty( $contact['zaloHref'] ) || 0 !== strpos( (string) $contact['zaloHref'], 'https://zalo.me/' ) ) {
			$contact['zaloHref'] = self::FALLBACK_ZALO_HREF;
		}
		if ( empty( $contact['phone'] ) ) {
			$contact['phone'] = self::FALLBACK_PHONE;
		}
		$data['contact'] = $contact;

		// Locales: always a list, always Vietnamese first and public.
		$locales = array();
		foreach ( is_array( $data['locales'] ) ? $data['locales'] : array() as $l ) {
			if ( is_array( $l ) && ! empty( $l['code'] ) && ! empty( $l['label'] ) ) {
				$locales[] = $l;
			}
		}
		$has_vi = false;
		foreach ( $locales as $i => $l ) {
			if ( 'vi' === $l['code'] ) {
				$has_vi                  = true;
				$locales[ $i ]['public'] = true;
			}
		}
		if ( ! $has_vi ) {
			array_unshift( $locales, $fallback['locales'][0] );
		}
		$data['locales'] = $locales;
		$data['strings'] = is_array( $data['strings'] ) ? $data['strings'] : array();

		self::$data = $data;
		return $data;
	}

	private static function s( $key, $default ) {
		$strings = self::data()['strings'];
		return isset( $strings[ $key ] ) && '' !== $strings[ $key ] ? (string) $strings[ $key ] : $default;
	}

	public static function enqueue() {
		if ( ! self::is_public_request() ) {
			return;
		}
		wp_enqueue_style( 'gcalls-public-ui', GCALLS_REACT_SHELL_URL . 'assets/public-ui.css', array(), GCALLS_REACT_SHELL_VERSION );
		wp_enqueue_script( 'gcalls-public-ui', GCALLS_REACT_SHELL_URL . 'assets/public-ui.js', array(), GCALLS_REACT_SHELL_VERSION, true );
	}

	public static function print_footer_ui() {
		if ( ! self::is_public_request() || self::$contact_printed ) {
			return;
		}
		self::$contact_printed = true;
		echo self::contact_markup(); // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- built with esc_* below.
		if ( ! Gcalls_React_Shell::is_serving_shell() ) {
			echo self::switcher_markup( 'theme' ); // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- built with esc_* below.
			echo self::fallback_menu_markup( 'theme' ); // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- built with esc_* below.
		}
	}

	private static function icon( $name, $class ) {
		$paths = array(
			'phone'     => '<path fill="currentColor" d="M6.6 2.5c.5-.5 1.3-.6 1.9-.2l2.4 1.6c.6.4.9 1.2.6 1.9l-.9 2.2c-.2.4-.1.9.2 1.2l3.9 3.9c.3.3.8.4 1.2.2l2.2-.9c.7-.3 1.5 0 1.9.6l1.6 2.4c.4.6.3 1.4-.2 1.9l-1.6 1.6c-1.2 1.2-3 1.6-4.6 1-3-1.1-5.6-2.8-7.8-5s-3.9-4.8-5-7.8c-.6-1.6-.2-3.4 1-4.6z"/>',
			'messenger' => '<path fill="currentColor" d="M12 2.2C6.4 2.2 2 6.3 2 11.6c0 2.8 1.2 5.2 3.3 6.9v3.3l3.1-1.7c1.1.3 2.3.5 3.6.5 5.6 0 10-4.1 10-9.4S17.6 2.2 12 2.2zm1 12.6-2.6-2.7-4.9 2.7 5.4-5.7 2.6 2.7 4.9-2.7-5.4 5.7z"/>',
			// Official Zalo wordmark (simple-icons, CC0), in Gcalls purple (owner, 2026-12-10).
			'zalo'      => '<path fill="currentColor" d="M12.49 10.2722v-.4496h1.3467v6.3218h-.7704a.576.576 0 01-.5763-.5729l-.0006.0005a3.273 3.273 0 01-1.9372.6321c-1.8138 0-3.2844-1.4697-3.2844-3.2823 0-1.8125 1.4706-3.2822 3.2844-3.2822a3.273 3.273 0 011.9372.6321l.0006.0005zM6.9188 7.7896v.205c0 .3823-.051.6944-.2995 1.0605l-.03.0343c-.0542.0615-.1815.206-.2421.2843L2.024 14.8h4.8948v.7682a.5764.5764 0 01-.5767.5761H0v-.3622c0-.4436.1102-.6414.2495-.8476L4.8582 9.23H.1922V7.7896h6.7266zm8.5513 8.3548a.4805.4805 0 01-.4803-.4798v-7.875h1.4416v8.3548H15.47zM20.6934 9.6C22.52 9.6 24 11.0807 24 12.9044c0 1.8252-1.4801 3.306-3.3066 3.306-1.8264 0-3.3066-1.4808-3.3066-3.306 0-1.8237 1.4802-3.3044 3.3066-3.3044zm-10.1412 5.253c1.0675 0 1.9324-.8645 1.9324-1.9312 0-1.065-.865-1.9295-1.9324-1.9295s-1.9324.8644-1.9324 1.9295c0 1.0667.865 1.9312 1.9324 1.9312zm10.1412-.0033c1.0737 0 1.945-.8707 1.945-1.9453 0-1.073-.8713-1.9436-1.945-1.9436-1.0753 0-1.945.8706-1.945 1.9436 0 1.0746.8697 1.9453 1.945 1.9453z"/>',
			'chevron'   => '<path fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" d="M7 10l5 5 5-5"/>',
			'globe'     => '<circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2"/><path fill="none" stroke="currentColor" stroke-width="2" d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>',
			'menu'      => '<path fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" d="M4 7h16M4 12h16M4 17h16"/>',
		);
		return '<svg viewBox="0 0 24 24" class="' . esc_attr( $class ) . '" aria-hidden="true" focusable="false">' . $paths[ $name ] . '</svg>';
	}

	public static function contact_markup() {
		$c      = self::data()['contact'];
		$tel    = esc_url( $c['phoneHref'], array( 'tel' ) );
		$msg    = esc_url( $c['messengerHref'] );
		$group  = esc_attr( self::s( 'contact.group.aria', 'Liên hệ nhanh với Gcalls' ) );
		$call_a = esc_attr( self::s( 'contact.call.aria', 'Gọi hotline Gcalls ' . $c['phone'] ) );
		$msg_a  = esc_attr( self::s( 'contact.messenger.aria', 'Nhắn tin cho Gcalls qua Messenger (mở tab mới)' ) );
		$zalo   = esc_url( $c['zaloHref'] );
		$zalo_a = esc_attr( self::s( 'contact.zalo.aria', 'Nhắn tin cho Gcalls Official Account qua Zalo (mở tab mới)' ) );

		$html  = '<div class="gcalls-contact" data-gcalls-contact data-collapsed="false">';
		$html .= '<div class="gcalls-floating-contact" role="group" aria-label="' . $group . '">';
		$html .= '<div class="gcalls-fc__item" data-fc-link><a class="gcalls-fc__btn gcalls-fc__btn--primary" href="' . $tel . '" aria-label="' . $call_a . '" data-contact="phone">' . self::icon( 'phone', 'gcalls-fc__icon' ) . '</a>';
		$html .= '<span class="gcalls-fc__label" aria-hidden="true">' . esc_html( self::s( 'contact.call.label', 'Gọi Gcalls' ) ) . '</span></div>';
		$html .= '<div class="gcalls-fc__item" data-fc-link><a class="gcalls-fc__btn gcalls-fc__btn--light" href="' . $msg . '" target="_blank" rel="noopener noreferrer" aria-label="' . $msg_a . '" data-contact="messenger">' . self::icon( 'messenger', 'gcalls-fc__icon gcalls-fc__icon--lg' ) . '</a>';
		$html .= '<span class="gcalls-fc__label" aria-hidden="true">' . esc_html( self::s( 'contact.messenger.label', 'Nhắn Messenger' ) ) . '</span></div>';
		$html .= '<div class="gcalls-fc__item" data-fc-link><a class="gcalls-fc__btn gcalls-fc__btn--light gcalls-fc__btn--zalo" href="' . $zalo . '" target="_blank" rel="noopener noreferrer" aria-label="' . $zalo_a . '" data-contact="zalo">' . self::icon( 'zalo', 'gcalls-fc__icon gcalls-fc__icon--zalo' ) . '</a>';
		$html .= '<span class="gcalls-fc__label" aria-hidden="true">' . esc_html( self::s( 'contact.zalo.label', 'Chat Zalo OA' ) ) . '</span></div>';
		// Collapse toggle: only useful with JS, so it starts hidden and the script reveals it.
		$html .= '<button type="button" class="gcalls-fc__toggle" data-contact="toggle" aria-expanded="true" hidden'
			. ' aria-label="' . esc_attr( self::s( 'contact.collapse', 'Thu gọn nút liên hệ' ) ) . '"'
			. ' data-label-collapse="' . esc_attr( self::s( 'contact.collapse', 'Thu gọn nút liên hệ' ) ) . '"'
			. ' data-label-expand="' . esc_attr( self::s( 'contact.expand', 'Mở nút liên hệ' ) ) . '">'
			. self::icon( 'chevron', 'gcalls-fc__icon gcalls-fc__icon--sm gcalls-fc__when-open' )
			. self::icon( 'phone', 'gcalls-fc__icon gcalls-fc__icon--sm gcalls-fc__when-collapsed' ) . '</button>';
		$html .= '</div>';
		$html .= '<div class="gcalls-contact-bar" role="group" aria-label="' . $group . '">';
		$html .= '<a class="gcalls-cb__btn gcalls-cb__btn--primary" href="' . $tel . '" aria-label="' . $call_a . '" data-contact="phone">' . self::icon( 'phone', 'gcalls-fc__icon gcalls-fc__icon--sm' ) . esc_html( self::s( 'contact.call.short', 'Gọi ngay' ) ) . '</a>';
		$html .= '<a class="gcalls-cb__btn gcalls-cb__btn--light" href="' . $msg . '" target="_blank" rel="noopener noreferrer" aria-label="' . $msg_a . '" data-contact="messenger">' . self::icon( 'messenger', 'gcalls-fc__icon gcalls-fc__icon--sm' ) . esc_html( self::s( 'contact.messenger.short', 'Messenger' ) ) . '</a>';
		$html .= '<a class="gcalls-cb__btn gcalls-cb__btn--light gcalls-cb__btn--zalo" href="' . $zalo . '" target="_blank" rel="noopener noreferrer" aria-label="' . $zalo_a . '" data-contact="zalo">' . self::icon( 'zalo', 'gcalls-fc__icon gcalls-fc__icon--zalo-sm' ) . '<span class="gcalls-cb__sr">' . esc_html( self::s( 'contact.zalo.short', 'Zalo' ) ) . '</span></a>';
		$html .= '</div>';
		// In-flow spacer: printed after the page content, so the end of the page clears the mobile bar.
		$html .= '<div class="gcalls-contact-spacer" aria-hidden="true"></div>';
		$html .= '</div>';
		return $html;
	}

	/** Current request path without query string (the Vietnamese page itself). */
	private static function current_path() {
		$uri  = isset( $_SERVER['REQUEST_URI'] ) ? (string) wp_unslash( $_SERVER['REQUEST_URI'] ) : '/'; // phpcs:ignore WordPress.Security.ValidatedSanitizedInput.InputNotSanitized -- only the path is used, escaped by esc_url.
		$path = wp_parse_url( $uri, PHP_URL_PATH );
		return is_string( $path ) && '' !== $path ? $path : '/';
	}

	/**
	 * @param string $host 'theme' (moved into #gcalls-header by public-ui.js) or 'boot' (pre-mount header).
	 */
	public static function switcher_markup( $host ) {
		$id      = 'gcalls-lang-list-' . $host;
		$label   = self::s( 'lang.switcher.aria', 'Chọn ngôn ngữ' );
		$current = self::s( 'lang.current', 'Ngôn ngữ hiện tại' );
		$pending = self::s( 'lang.pending', 'Đang cập nhật' );
		$vi_name = 'Tiếng Việt';
		foreach ( self::data()['locales'] as $l ) {
			if ( 'vi' === $l['code'] && ! empty( $l['name'] ) ) {
				$vi_name = (string) $l['name'];
			}
		}

		$html  = '<div class="gcalls-lang" data-gcalls-lang data-gcalls-lang-host="' . esc_attr( $host ) . '"' . ( 'theme' === $host ? ' hidden' : '' ) . '>';
		$html .= '<button type="button" class="gcalls-lang__trigger" data-gcalls-lang-trigger aria-expanded="false" aria-controls="' . esc_attr( $id ) . '"'
			. ' aria-label="' . esc_attr( $label . ' — ' . $current . ': ' . $vi_name ) . '">'
			. self::icon( 'globe', 'gcalls-lang__icon' ) . '<span>VI</span>' . self::icon( 'chevron', 'gcalls-lang__chevron' ) . '</button>';
		$html .= '<ul class="gcalls-lang__list" id="' . esc_attr( $id ) . '" data-gcalls-lang-list hidden aria-label="' . esc_attr( $label ) . '">';
		foreach ( self::data()['locales'] as $l ) {
			$code = esc_html( (string) $l['label'] );
			$name = '<span class="gcalls-lang__name" lang="' . esc_attr( (string) ( $l['bcp47'] ?? $l['code'] ) ) . '">' . esc_html( (string) ( $l['name'] ?? $l['label'] ) ) . '</span>';
			if ( 'vi' === $l['code'] ) {
				$html .= '<li><a class="gcalls-lang__item is-current" data-lang="vi" aria-current="true" href="' . esc_url( home_url( self::current_path() ) ) . '">'
					. '<span class="gcalls-lang__code">' . $code . '</span>' . $name . '<span class="gcalls-lang__status gcalls-lang__status--current">' . esc_html( $current ) . '</span></a></li>';
				continue;
			}
			// Pending: a real button for keyboard + screen readers, aria-disabled, no href.
			// (A language only becomes a link here after it is made public AND
			// this page has an approved translation — not in this release.)
			$html .= '<li><button type="button" class="gcalls-lang__item is-pending" data-lang="' . esc_attr( (string) $l['code'] ) . '" aria-disabled="true">'
				. '<span class="gcalls-lang__code">' . $code . '</span>' . $name . '<span class="gcalls-lang__status">' . esc_html( $pending ) . '</span></button></li>';
		}
		$html .= '</ul></div>';
		return $html;
	}

	/**
	 * Pre-mount header for Shell routes (inside #root; React replaces it).
	 * Plain links + a native <details> menu: works with no JS at all.
	 */
	/** <li> links for the top-level nav groups + the primary CTA. */
	private static function nav_items_markup() {
		$d     = self::data();
		$items = '';
		foreach ( $d['navGroups'] as $g ) {
			if ( empty( $g['label'] ) || empty( $g['path'] ) ) {
				continue;
			}
			$items .= '<li><a href="' . esc_url( home_url( (string) $g['path'] ) ) . '">' . esc_html( (string) $g['label'] ) . '</a></li>';
		}
		if ( '' === $items ) {
			$items = '<li><a href="' . esc_url( home_url( '/' ) ) . '">Trang chủ</a></li>';
		}
		$cta = is_array( $d['primaryCta'] ) && ! empty( $d['primaryCta']['path'] )
			? '<li class="gcalls-boot__cta"><a href="' . esc_url( home_url( (string) $d['primaryCta']['path'] ) ) . '">' . esc_html( (string) $d['primaryCta']['label'] ) . '</a></li>'
			: '';
		return $items . $cta;
	}

	/**
	 * Native <details> menu (no JS needed). In the pre-mount header it is the
	 * mobile menu; on theme pages public-ui.js reveals it only if the theme
	 * header shows neither its nav nor its own toggle (header fail-safe).
	 */
	public static function fallback_menu_markup( $host ) {
		return '<details class="gcalls-boot__menu" data-gcalls-fallback-menu="' . esc_attr( $host ) . '"' . ( 'theme' === $host ? ' hidden' : '' ) . '>'
			. '<summary class="gcalls-boot__toggle" data-gcalls-menu-fallback aria-label="' . esc_attr( self::s( 'lang.menu.fallback', 'Mở menu' ) ) . '">' . self::icon( 'menu', 'gcalls-boot__toggle-icon' ) . '</summary>'
			. '<div class="gcalls-boot__panel" role="navigation" aria-label="Menu"><ul>' . self::nav_items_markup() . '</ul></div></details>';
	}

	public static function boot_header_markup() {
		$home  = esc_url( home_url( '/' ) );
		$logo  = esc_url( GCALLS_REACT_SHELL_URL . 'dist/brand/gcalls-logo-primary.png' );
		$items = self::nav_items_markup();

		$html  = '<header class="gcalls-boot" data-gcalls-boot-header><div class="gcalls-boot__inner">';
		$html .= '<a class="gcalls-boot__logo" href="' . $home . '" aria-label="Gcalls — về trang chủ"><img src="' . $logo . '" alt="Gcalls" width="143" height="47"></a>';
		$html .= '<nav class="gcalls-boot__nav" aria-label="Điều hướng chính" data-gcalls-desktop-nav><ul>' . $items . '</ul></nav>';
		$html .= self::switcher_markup( 'boot' );
		$html .= self::fallback_menu_markup( 'boot' );
		$html .= '</div></header>';
		return $html;
	}
}
