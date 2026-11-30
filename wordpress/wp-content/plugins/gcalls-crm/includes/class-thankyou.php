<?php
namespace GcallsCrm;

defined( 'ABSPATH' ) || exit;

/**
 * Virtual /cam-on-dang-ky/ route (no post, so never in search, RSS or sitemaps).
 * Shows no PII and ignores any query string. noindex.
 */
final class ThankYou {
	const SLUG = 'cam-on-dang-ky';
	const VAR  = 'gcalls_crm_thanks';
	const TITLE   = 'Cảm ơn bạn đã đăng ký tư vấn Gcalls';
	const MESSAGE = 'Gcalls đã nhận đăng ký của bạn. Chuyên viên Gcalls sẽ liên hệ tư vấn trong thời gian sớm nhất.';

	public static function init(): void {
		add_action( 'init', array( self::class, 'rewrite' ) );
		add_filter( 'query_vars', static fn( $v ) => array_merge( $v, array( self::VAR ) ) );
		add_action( 'template_redirect', array( self::class, 'render' ), 0 );
	}

	public static function rewrite(): void {
		add_rewrite_rule( '^' . self::SLUG . '/?$', 'index.php?' . self::VAR . '=1', 'top' );
		if ( get_option( 'gcalls_crm_rewrite' ) !== GCALLS_CRM_VERSION ) {
			flush_rewrite_rules( false );
			update_option( 'gcalls_crm_rewrite', GCALLS_CRM_VERSION, false );
		}
	}

	public static function render(): void {
		if ( '1' !== (string) get_query_var( self::VAR ) ) {
			return;
		}
		if ( ! Settings::on( 'thankyou' ) ) {
			global $wp_query;
			$wp_query->set_404();
			status_header( 404 );
			return;
		}
		nocache_headers();
		header( 'X-Robots-Tag: noindex, nofollow', true );
		$title = 'Cảm ơn bạn đã đăng ký tư vấn – Gcalls';
		add_filter( 'wp_robots', static fn() => array( 'noindex' => true, 'nofollow' => true ) );
		add_filter( 'pre_get_document_title', static fn() => $title );
		// Rank Math would otherwise print the home page's title/canonical/robots for this virtual route.
		add_filter( 'rank_math/frontend/title', static fn() => $title );
		add_filter( 'rank_math/frontend/robots', static fn() => array( 'index' => 'noindex', 'follow' => 'nofollow' ) );
		add_filter( 'rank_math/frontend/canonical', '__return_false' );
		status_header( 200 );
		$messenger = (string) apply_filters( 'gcalls_crm_messenger_url', 'https://m.me/gcallsvietnam' );

		// Same header/footer as every other page: render inside the React Shell when it is
		// serving the marketing routes (0.4.11+ reads config.wpPage on unknown paths).
		$shell = self::shell_document( $messenger );
		if ( null !== $shell ) {
			echo $shell; // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- the Shell escapes its own document; the body went through wp_kses_post().
			exit;
		}

		get_header();
		?>
		<main id="gcalls-crm-thanks" class="gcalls-crm-thanks" style="max-width:720px;margin:0 auto;padding:96px 20px;text-align:center">
			<h1 style="font-size:clamp(28px,4vw,40px);line-height:1.25;margin:0 0 16px">Cảm ơn bạn đã đăng ký tư vấn Gcalls</h1>
			<p style="font-size:18px;line-height:1.6;margin:0 0 32px"><?php echo esc_html( self::MESSAGE ); ?></p>
			<p style="display:flex;flex-wrap:wrap;gap:12px;justify-content:center;margin:0">
				<a href="tel:02873025469" style="display:inline-flex;align-items:center;min-height:44px;padding:0 20px;border-radius:999px;border:1px solid currentColor;text-decoration:none">Hotline: 028 7302 5469</a>
				<a href="<?php echo esc_url( $messenger ); ?>" rel="noopener" target="_blank" style="display:inline-flex;align-items:center;min-height:44px;padding:0 20px;border-radius:999px;border:1px solid currentColor;text-decoration:none">Nhắn Messenger</a>
				<a href="<?php echo esc_url( home_url( '/' ) ); ?>" style="display:inline-flex;align-items:center;min-height:44px;padding:0 20px;border-radius:999px;background:#5b3df5;color:#fff;text-decoration:none">Về trang chủ</a>
			</p>
		</main>
		<?php
		get_footer();
		exit;
	}

	/** The thank-you page as a Shell document, or null when the Shell is not serving pages. */
	private static function shell_document( string $messenger ): ?string {
		if ( ! class_exists( '\\Gcalls_React_Shell' ) || ! class_exists( '\\Gcalls_React_Shell_Settings' )
			|| ! method_exists( '\\Gcalls_React_Shell', 'render_root_html' ) || ! method_exists( '\\Gcalls_React_Shell', 'wp_page_boot_markup' )
			|| ! function_exists( 'gcalls_react_shell_has_valid_build' ) || ! gcalls_react_shell_has_valid_build()
			|| \Gcalls_React_Shell_Settings::SCOPE_ALL !== \Gcalls_React_Shell_Settings::get_scope() ) {
			return null;
		}
		$html = '<p>' . esc_html( self::MESSAGE ) . '</p>'
			. '<p>Nếu cần trao đổi ngay, bạn có thể gọi <a href="tel:02873025469">Hotline 028 7302 5469</a> hoặc <a href="' . esc_url( $messenger ) . '" target="_blank" rel="noopener">nhắn Messenger</a>.</p>'
			. '<p><a href="' . esc_url( home_url( '/' ) ) . '">Về trang chủ</a></p>';
		$page = array( 'title' => self::TITLE, 'html' => wp_kses_post( $html ) );
		return (string) \Gcalls_React_Shell::render_root_html( '/' . self::SLUG . '/', 'wpPage', array( 'wpPage' => $page ) );
	}
}
