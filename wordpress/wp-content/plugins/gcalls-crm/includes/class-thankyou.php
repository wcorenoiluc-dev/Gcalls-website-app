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
		add_filter( 'wp_robots', static fn() => array( 'noindex' => true, 'nofollow' => true ) );
		add_filter( 'pre_get_document_title', static fn() => 'Cảm ơn bạn đã đăng ký tư vấn – Gcalls' );
		status_header( 200 );
		$messenger = (string) apply_filters( 'gcalls_crm_messenger_url', 'https://m.me/gcallsvietnam' );
		get_header();
		?>
		<main id="gcalls-crm-thanks" class="gcalls-crm-thanks" style="max-width:720px;margin:0 auto;padding:96px 20px;text-align:center">
			<h1 style="font-size:clamp(28px,4vw,40px);line-height:1.25;margin:0 0 16px">Cảm ơn bạn đã đăng ký tư vấn Gcalls</h1>
			<p style="font-size:18px;line-height:1.6;margin:0 0 32px">Cảm ơn bạn đã đăng ký tư vấn Gcalls. Thông tin đã được tiếp nhận và đội ngũ Gcalls sẽ liên hệ với bạn trong thời gian sớm nhất.</p>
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
}
