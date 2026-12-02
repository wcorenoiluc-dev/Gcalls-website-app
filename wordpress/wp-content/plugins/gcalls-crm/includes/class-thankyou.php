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
	// Same words as the React page (Shell src/content/thankYou.ts): the form reaches this URL with a plain
	// location.assign(), so a direct visit or refresh looks identical. Neutral heading, conditional sentence,
	// no response-time promise. The React page's "sản phẩm / bài viết dưới đây" sentence is left out here
	// because this fallback does not list them.
	const TITLE   = 'Cảm ơn bạn đã quan tâm đến Gcalls';
	const MESSAGE = 'Nếu bạn vừa gửi yêu cầu tư vấn, đội ngũ Gcalls sẽ liên hệ qua thông tin bạn đã cung cấp để trao đổi về nhu cầu của doanh nghiệp.';
	const HOTLINE      = '028 7302 5469';
	const HOTLINE_HREF = 'tel:+842873025469';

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
		$title = self::TITLE;
		add_filter( 'wp_robots', static fn() => array( 'noindex' => true, 'nofollow' => true ) );
		add_filter( 'pre_get_document_title', static fn() => $title );
		// Rank Math would otherwise print the home page's title/canonical/robots for this virtual route.
		add_filter( 'rank_math/frontend/title', static fn() => $title );
		add_filter( 'rank_math/frontend/robots', static fn() => array( 'index' => 'noindex', 'follow' => 'nofollow' ) );
		add_filter( 'rank_math/frontend/canonical', '__return_false' );
		status_header( 200 );
		// Same header/footer as every other page: render inside the React Shell when it is
		// serving the marketing routes (0.4.11+ reads config.wpPage on unknown paths).
		$shell = self::shell_document();
		if ( null !== $shell ) {
			echo $shell; // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- the Shell escapes its own document; the body went through wp_kses_post().
			exit;
		}

		get_header();
		?>
		<main id="gcalls-crm-thanks" class="gcalls-crm-thanks" style="max-width:720px;margin:0 auto;padding:96px 20px;text-align:center">
			<h1 style="font-size:clamp(28px,4vw,40px);line-height:1.25;margin:0 0 16px"><?php echo esc_html( self::TITLE ); ?></h1>
			<p style="font-size:18px;line-height:1.6;margin:0 0 32px"><?php echo esc_html( self::MESSAGE ); ?></p>
			<p style="display:flex;flex-wrap:wrap;gap:12px;justify-content:center;margin:0">
				<a href="<?php echo esc_attr( self::HOTLINE_HREF ); ?>" style="display:inline-flex;align-items:center;min-height:44px;padding:0 20px;border-radius:999px;border:1px solid currentColor;text-decoration:none">Gọi hotline <?php echo esc_html( self::HOTLINE ); ?></a>
				<a href="<?php echo esc_url( home_url( '/' ) ); ?>" style="display:inline-flex;align-items:center;min-height:44px;padding:0 20px;border-radius:999px;background:#5b3df5;color:#fff;text-decoration:none">Về trang chủ</a>
			</p>
		</main>
		<?php
		get_footer();
		exit;
	}

	/** The thank-you page as a Shell document, or null when the Shell is not serving pages. */
	private static function shell_document(): ?string {
		if ( ! class_exists( '\\Gcalls_React_Shell' ) || ! class_exists( '\\Gcalls_React_Shell_Settings' )
			|| ! method_exists( '\\Gcalls_React_Shell', 'render_root_html' ) || ! method_exists( '\\Gcalls_React_Shell', 'wp_page_boot_markup' )
			|| ! function_exists( 'gcalls_react_shell_has_valid_build' ) || ! gcalls_react_shell_has_valid_build()
			|| \Gcalls_React_Shell_Settings::SCOPE_ALL !== \Gcalls_React_Shell_Settings::get_scope() ) {
			return null;
		}
		$html = '<p>' . esc_html( self::MESSAGE ) . '</p>'
			. '<p><a href="' . esc_attr( self::HOTLINE_HREF ) . '">Gọi hotline ' . esc_html( self::HOTLINE ) . '</a></p>'
			. '<p><a href="' . esc_url( home_url( '/' ) ) . '">Về trang chủ</a></p>';
		$page = array( 'title' => self::TITLE, 'html' => wp_kses_post( $html ) );
		return (string) \Gcalls_React_Shell::render_root_html( '/' . self::SLUG . '/', 'wpPage', array( 'wpPage' => $page ) );
	}
}
