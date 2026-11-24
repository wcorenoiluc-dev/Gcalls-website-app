<?php
namespace GcallsCrm;

defined( 'ABSPATH' ) || exit;

/**
 * Customer confirmation email over SMTP only. If SMTP is not configured the email
 * is marked failed (smtp_not_configured) — it never silently falls back to PHP mail().
 * No internal notification email is sent.
 */
final class Mailer {
	public static function smtp_ready(): bool {
		return '' !== (string) Settings::get( 'smtp_host' ) && '' !== (string) Settings::get( 'smtp_username' ) && Secrets::has( 'smtp_password' );
	}

	public static function body( array $lead ): string {
		$tpl = "Chào {{ho_ten}},\n\nGcalls đã nhận được yêu cầu đăng ký tư vấn của bạn.\n\nMã đăng ký: {{ma_lead}}\nGiải pháp quan tâm: {{san_pham_quan_tam}}\n\nĐội ngũ Gcalls sẽ liên hệ với bạn trong thời gian sớm nhất qua thông tin đã đăng ký.\n\nHotline: 028 7302 5469\nWebsite: https://gcalls.co\n\nTrân trọng,\nĐội ngũ Gcalls";
		$products = Leads::product_labels( (string) $lead['interested_products'] );
		return strtr(
			$tpl,
			array(
				'{{ho_ten}}'            => (string) $lead['full_name'],
				'{{ma_lead}}'           => (string) $lead['lead_code'],
				'{{san_pham_quan_tam}}' => '' === $products ? 'Chưa chọn' : $products,
			)
		);
	}

	/** @return array{ok:bool, error:string} */
	public static function send( string $to, string $subject, string $body ): array {
		if ( ! self::smtp_ready() ) {
			return array( 'ok' => false, 'error' => 'smtp_not_configured' );
		}
		$s     = Settings::all();
		$error = '';
		$cfg   = static function ( $phpmailer ) use ( $s ) {
			$phpmailer->isSMTP();
			$phpmailer->Host       = (string) $s['smtp_host'];
			$phpmailer->Port       = (int) $s['smtp_port'];
			$phpmailer->SMTPAuth   = true;
			$phpmailer->Username   = (string) $s['smtp_username'];
			$phpmailer->Password   = Secrets::get( 'smtp_password' );
			$phpmailer->SMTPSecure = in_array( $s['smtp_secure'], array( 'tls', 'ssl' ), true ) ? $s['smtp_secure'] : '';
			$phpmailer->SMTPAutoTLS = 'tls' === $s['smtp_secure'];
			$phpmailer->Timeout    = 10;
			$phpmailer->SMTPDebug  = 0;
			$phpmailer->Sender     = (string) $s['from_email']; // Return-Path aligned with From.
			$phpmailer->CharSet    = 'UTF-8';
		};
		$catch = static function ( $wp_error ) use ( &$error ) {
			$error = 'smtp_' . Audit::code( (string) ( $wp_error->get_error_data()['phpmailer_exception_code'] ?? 'send_failed' ) );
		};
		$from  = static fn() => (string) $s['from_email'];
		$fname = static fn() => (string) $s['from_name'];
		add_action( 'phpmailer_init', $cfg, PHP_INT_MAX );
		add_action( 'wp_mail_failed', $catch );
		add_filter( 'wp_mail_from', $from, PHP_INT_MAX );
		add_filter( 'wp_mail_from_name', $fname, PHP_INT_MAX );
		try {
			$ok = wp_mail( $to, $subject, $body, array( 'Content-Type: text/plain; charset=UTF-8', 'Reply-To: ' . sanitize_email( (string) $s['reply_to'] ) ) );
		} finally {
			remove_action( 'phpmailer_init', $cfg, PHP_INT_MAX );
			remove_action( 'wp_mail_failed', $catch );
			remove_filter( 'wp_mail_from', $from, PHP_INT_MAX );
			remove_filter( 'wp_mail_from_name', $fname, PHP_INT_MAX );
		}
		return array( 'ok' => (bool) $ok, 'error' => $ok ? '' : ( $error ?: 'smtp_send_failed' ) );
	}

	public static function confirm( int $lead_id ): array {
		$lead = Leads::get( $lead_id );
		if ( ! $lead || 'present' !== $lead['local_pii_status'] ) {
			return array( 'ok' => false, 'error' => 'lead_unavailable' );
		}
		if ( ! Settings::on( 'email' ) ) {
			Leads::patch( $lead_id, array( 'customer_email_status' => 'disabled' ) );
			return array( 'ok' => false, 'error' => 'email_disabled' );
		}
		$res = self::send( (string) $lead['email'], (string) Settings::get( 'email_subject' ), self::body( $lead ) );
		Leads::patch(
			$lead_id,
			$res['ok']
				? array( 'customer_email_status' => 'sent', 'customer_email_sent_at' => current_time( 'mysql', true ), 'customer_email_error_code' => null )
				: array( 'customer_email_status' => 'failed', 'customer_email_error_code' => Audit::code( $res['error'] ) )
		);
		Audit::event( $lead_id, $res['ok'] ? 'email_sent' : 'email_failed', $res['error'] );
		return $res;
	}
}
