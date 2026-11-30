<?php
namespace GcallsCrm;

defined( 'ABSPATH' ) || exit;

/**
 * wp-admin CRM. Every mutating action: capability + nonce + audit. PII is only ever
 * in the response body of capability-gated screens, never in URLs (lead id only).
 */
final class Admin {
	const SLUG = 'gcalls-crm';

	const VIEWS = array(
		'overview'        => array( 'Tổng quan', '' ),
		'all'             => array( 'Đăng ký website', "local_pii_status <> 'trashed'" ),
		'new'             => array( 'Lead mới', "processing_status = 'new' AND suspected_spam = 0 AND local_pii_status <> 'trashed'" ),
		'in_progress'     => array( 'Đang xử lý', "processing_status = 'in_progress' AND local_pii_status <> 'trashed'" ),
		'spam'            => array( 'Nghi ngờ spam', "suspected_spam = 1 AND local_pii_status <> 'trashed'" ),
		'lark_pending'    => array( 'Chờ đồng bộ Lark', "lark_sync_status IN ('pending','disabled')" ),
		'lark_failed'     => array( 'Lark lỗi', "lark_sync_status = 'failed'" ),
		'hubspot_pending' => array( 'Chờ đồng bộ HubSpot', "hubspot_sync_status IN ('not_synced','partial') AND local_pii_status = 'present'" ),
		'hubspot_failed'  => array( 'HubSpot lỗi', "hubspot_sync_status IN ('failed','partial')" ),
		'synced'          => array( 'Đã đồng bộ', "hubspot_sync_status = 'complete' AND lark_sync_status = 'synced'" ),
		'trash'           => array( 'Thùng rác', "local_pii_status IN ('trashed','purged')" ),
		'audit'           => array( 'Nhật ký', '' ),
		'settings'        => array( 'Cấu hình', '' ),
	);

	const STATUSES = array( 'new' => 'Mới', 'in_progress' => 'Đang xử lý', 'contacted' => 'Đã liên hệ', 'done' => 'Hoàn tất' );

	public static function init(): void {
		add_action( 'admin_menu', array( self::class, 'menu' ) );
		add_action( 'admin_post_gcalls_crm', array( self::class, 'action' ) );
	}

	public static function menu(): void {
		add_menu_page( 'Gcalls CRM', 'Gcalls CRM', 'view_gcalls_crm', self::SLUG, array( self::class, 'page' ), 'dashicons-groups', 26 );
		foreach ( self::VIEWS as $key => $v ) {
			$cap = 'settings' === $key ? 'manage_gcalls_settings' : 'view_gcalls_crm';
			add_submenu_page( self::SLUG, $v[0], $v[0], $cap, 'overview' === $key ? self::SLUG : self::SLUG . '-' . $key, array( self::class, 'page' ) );
		}
	}

	private static function url( array $args = array() ): string {
		return add_query_arg( $args, admin_url( 'admin.php' ) );
	}

	private static function current_view(): string {
		$page = isset( $_GET['page'] ) ? sanitize_key( wp_unslash( $_GET['page'] ) ) : self::SLUG;
		$view = self::SLUG === $page ? 'overview' : substr( $page, strlen( self::SLUG ) + 1 );
		return isset( self::VIEWS[ $view ] ) ? $view : 'overview';
	}

	public static function page(): void {
		if ( ! current_user_can( 'view_gcalls_crm' ) ) {
			wp_die( 'Forbidden', 403 );
		}
		$view = self::current_view();
		echo '<div class="wrap gcalls-crm"><h1>Gcalls CRM — ' . esc_html( self::VIEWS[ $view ][0] ) . '</h1>';
		self::notice();
		if ( isset( $_GET['lead'] ) ) {
			self::detail( absint( $_GET['lead'] ) );
		} elseif ( 'overview' === $view ) {
			self::overview();
		} elseif ( 'audit' === $view ) {
			self::audit();
		} elseif ( 'settings' === $view ) {
			if ( current_user_can( 'manage_gcalls_settings' ) ) {
				self::settings();
			}
		} else {
			self::table( $view );
		}
		echo '</div>';
	}

	private static function notice(): void {
		if ( empty( $_GET['msg'] ) ) {
			return;
		}
		$msg = sanitize_key( wp_unslash( $_GET['msg'] ) );
		$ok  = str_starts_with( $msg, 'ok_' );
		echo '<div class="notice ' . ( $ok ? 'notice-success' : 'notice-error' ) . '"><p>' . esc_html( $msg ) . '</p></div>';
	}

	// --------------------------------------------------------------- overview

	public static function health(): array {
		global $wpdb;
		$t = Schema::table( 'leads' );
		return array(
			'version'            => GCALLS_CRM_VERSION,
			'db_version'         => get_option( 'gcalls_crm_db_version' ),
			'flags'              => array_filter( Settings::all(), static fn( $k ) => str_starts_with( $k, 'flag_' ), ARRAY_FILTER_USE_KEY ),
			'privacy_page'       => Rest::privacy_ready() ? 'PASS' : 'PRIVACY_POLICY_OWNER_INPUT_REQUIRED',
			'smtp'               => Mailer::smtp_ready() ? 'configured' : 'missing',
			'smtp_last_test'     => Settings::get( 'smtp_last_test' ),
			'lark'               => Lark::ready() ? 'configured' : 'missing',
			'lark_last_test'     => Settings::get( 'lark_last_test' ),
			'lark_notification'  => Lark::notify_status(),
			'hubspot'            => HubSpot::ready() ? 'configured' : 'missing',
			'hubspot_last_test'  => Settings::get( 'hubspot_last_test' ),
			'secret_store'       => Secrets::can_store() ? 'encrypted_db_available' : 'constants_or_file_only',
			'cron_next'          => wp_next_scheduled( Jobs::HOOK ) ? gmdate( 'c', (int) wp_next_scheduled( Jobs::HOOK ) ) : null,
			'leads'              => (int) $wpdb->get_var( "SELECT COUNT(*) FROM {$t}" ),
			'jobs_failed'        => (int) $wpdb->get_var( 'SELECT COUNT(*) FROM ' . Schema::table( 'jobs' ) . " WHERE status = 'failed'" ),
		);
	}

	private static function overview(): void {
		global $wpdb;
		$t = Schema::table( 'leads' );
		echo '<table class="widefat striped" style="max-width:720px"><tbody>';
		foreach ( self::VIEWS as $k => $v ) {
			if ( '' === $v[1] ) {
				continue;
			}
			// phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared -- fixed SQL fragment from a constant.
			$n = (int) $wpdb->get_var( "SELECT COUNT(*) FROM {$t} WHERE {$v[1]}" );
			echo '<tr><td><a href="' . esc_url( self::url( array( 'page' => self::SLUG . '-' . $k ) ) ) . '">' . esc_html( $v[0] ) . '</a></td><td>' . (int) $n . '</td></tr>';
		}
		echo '</tbody></table><h2>Health</h2><pre style="max-width:720px;white-space:pre-wrap">' . esc_html( (string) wp_json_encode( self::health(), JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE ) ) . '</pre>';
	}

	// --------------------------------------------------------------- list

	private static function filters(): array {
		$f = array();
		foreach ( array( 'date_from', 'date_to', 'product', 'source', 'campaign', 'page_url', 'cta', 'spam', 'repeat', 'email_status', 'lark', 'hubspot', 'owner', 's' ) as $k ) {
			$f[ $k ] = isset( $_GET[ $k ] ) ? sanitize_text_field( wp_unslash( $_GET[ $k ] ) ) : '';
		}
		return $f;
	}

	private static function where( string $view, array $f ): array {
		global $wpdb;
		$w = array( '' !== self::VIEWS[ $view ][1] ? self::VIEWS[ $view ][1] : '1=1' );
		$a = array();
		$map = array(
			'date_from'    => array( 'created_at >= %s', static fn( $v ) => get_gmt_from_date( $v . ' 00:00:00' ) ),
			'date_to'      => array( 'created_at <= %s', static fn( $v ) => get_gmt_from_date( $v . ' 23:59:59' ) ),
			'product'      => array( 'FIND_IN_SET(%s, interested_products)', null ),
			'source'       => array( 'lead_source = %s', null ),
			'campaign'     => array( 'utm_campaign = %s', null ),
			'page_url'     => array( 'form_page_url LIKE %s', static fn( $v ) => '%' . $wpdb->esc_like( $v ) . '%' ),
			'cta'          => array( 'cta_id = %s', null ),
			'email_status' => array( 'customer_email_status = %s', null ),
			'lark'         => array( 'lark_sync_status = %s', null ),
			'hubspot'      => array( 'hubspot_sync_status = %s', null ),
			'owner'        => array( 'assigned_user_id = %d', 'absint' ),
		);
		foreach ( $map as $k => $m ) {
			if ( '' !== $f[ $k ] ) {
				$w[] = $m[0];
				$a[] = $m[1] ? ( $m[1] )( $f[ $k ] ) : $f[ $k ];
			}
		}
		if ( '' !== $f['spam'] ) {
			$w[] = 'suspected_spam = %d';
			$a[] = '1' === $f['spam'] ? 1 : 0;
		}
		if ( '1' === $f['repeat'] ) {
			$w[] = 'repeat_count > 0';
		}
		if ( '' !== $f['s'] ) {
			$like = '%' . $wpdb->esc_like( $f['s'] ) . '%';
			$w[]  = '(lead_code LIKE %s OR full_name LIKE %s OR email LIKE %s OR phone LIKE %s OR company LIKE %s)';
			array_push( $a, $like, $like, $like, $like, $like );
		}
		return array( implode( ' AND ', $w ), $a );
	}

	private static function table( string $view ): void {
		global $wpdb;
		$t     = Schema::table( 'leads' );
		$f     = self::filters();
		$paged = max( 1, isset( $_GET['paged'] ) ? absint( $_GET['paged'] ) : 1 );
		list( $where, $args ) = self::where( $view, $f );
		$sql   = "SELECT * FROM {$t} WHERE {$where} ORDER BY id DESC LIMIT 50 OFFSET " . ( ( $paged - 1 ) * 50 );
		// phpcs:ignore WordPress.DB.PreparedSQL.NotPrepared
		$rows  = $args ? $wpdb->get_results( $wpdb->prepare( $sql, $args ), ARRAY_A ) : $wpdb->get_results( $sql, ARRAY_A );

		// Filters use GET but carry no PII except the free-text search, which is the admin's own input.
		echo '<form method="get" style="display:flex;flex-wrap:wrap;gap:6px;margin:12px 0"><input type="hidden" name="page" value="' . esc_attr( self::SLUG . '-' . $view ) . '">';
		echo '<input type="date" name="date_from" value="' . esc_attr( $f['date_from'] ) . '" aria-label="Từ ngày"><input type="date" name="date_to" value="' . esc_attr( $f['date_to'] ) . '" aria-label="Đến ngày">';
		self::select( 'product', 'Sản phẩm', Leads::products(), $f['product'] );
		self::select( 'source', 'Lead source', array_combine( Leads::SOURCE_LABELS, Leads::SOURCE_LABELS ), $f['source'] );
		echo '<input name="campaign" placeholder="UTM campaign" value="' . esc_attr( $f['campaign'] ) . '"><input name="page_url" placeholder="Trang đăng ký" value="' . esc_attr( $f['page_url'] ) . '"><input name="cta" placeholder="CTA ID" value="' . esc_attr( $f['cta'] ) . '">';
		self::select( 'spam', 'Spam', array( '1' => 'Nghi ngờ spam', '0' => 'Không' ), $f['spam'] );
		self::select( 'repeat', 'Đăng ký lặp', array( '1' => 'Đã từng đăng ký' ), $f['repeat'] );
		self::select( 'email_status', 'Email', array( 'pending' => 'pending', 'sent' => 'sent', 'failed' => 'failed', 'disabled' => 'disabled' ), $f['email_status'] );
		self::select( 'lark', 'Lark', array( 'pending' => 'pending', 'synced' => 'synced', 'failed' => 'failed', 'disabled' => 'disabled' ), $f['lark'] );
		self::select( 'hubspot', 'HubSpot', array( 'not_synced' => 'not_synced', 'partial' => 'partial', 'complete' => 'complete', 'failed' => 'failed' ), $f['hubspot'] );
		self::select( 'owner', 'Người phụ trách', self::owners(), $f['owner'] );
		echo '<input type="search" name="s" placeholder="Tìm…" value="' . esc_attr( $f['s'] ) . '"><button class="button">Lọc</button></form>';

		$can_sync = current_user_can( 'sync_gcalls_hubspot' ) && Settings::on( 'hubspot' );
		echo '<form method="post" action="' . esc_url( admin_url( 'admin-post.php' ) ) . '">';
		wp_nonce_field( 'gcalls_crm_bulk' );
		echo '<input type="hidden" name="action" value="gcalls_crm"><input type="hidden" name="op" value="bulk_hubspot"><input type="hidden" name="back" value="' . esc_attr( self::SLUG . '-' . $view ) . '">';
		echo '<table class="widefat striped"><thead><tr><td class="check-column"></td>';
		foreach ( array( 'Mã lead', 'Thời gian', 'Họ tên', 'Email', 'Số điện thoại', 'Sản phẩm', 'Nhu cầu', 'Số lượt gửi', 'Nguồn', 'Trang đăng ký', 'CTA', 'Lặp', 'Spam', 'Email', 'Lark', 'HubSpot', 'Phụ trách', 'Thao tác' ) as $h ) {
			echo '<th>' . esc_html( $h ) . '</th>';
		}
		echo '</tr></thead><tbody>';
		$owners = self::owners();
		foreach ( $rows as $r ) {
			$purged = 'purged' === $r['local_pii_status'];
			echo '<tr><th class="check-column"><input type="checkbox" name="ids[]" value="' . (int) $r['id'] . '"' . disabled( ! $can_sync || $purged, true, false ) . '></th>';
			$cells = array(
				$r['lead_code'],
				get_date_from_gmt( $r['created_at'], 'd/m/Y H:i' ),
				$purged ? '—' : $r['full_name'],
				$purged ? '—' : $r['email'],
				$purged ? '—' : $r['phone_display'],
				Leads::product_labels( (string) $r['interested_products'] ),
				$purged ? '—' : mb_strimwidth( (string) $r['message'], 0, 80, '…' ),
				// How many times this exact request arrived inside its 10-minute window.
				// 1 is the ordinary case; >1 means the visitor pressed send again.
				(int) ( $r['submission_count'] ?? 1 ),
				// Category, then the filtered value it was derived from (never a guess).
				$r['lead_source'] . ( '' !== ( $o = Leads::origin( $r ) ) ? ' — ' . $o : ( 'Direct' === $r['lead_source'] ? ' — không có UTM/referrer' : '' ) ),
				$r['form_page_title'] ?: (string) wp_parse_url( (string) $r['form_page_url'], PHP_URL_PATH ),
				$r['cta_id'],
				(int) $r['repeat_count'] > 0 ? 'Khách đã từng đăng ký (' . (int) $r['repeat_count'] . ')' : '0',
				$r['suspected_spam'] ? 'Nghi ngờ spam (' . (int) $r['spam_score'] . ')' : '',
				$r['customer_email_status'],
				$r['lark_sync_status'],
				$r['hubspot_sync_status'],
				$owners[ (string) $r['assigned_user_id'] ] ?? '',
			);
			foreach ( $cells as $c ) {
				echo '<td>' . esc_html( (string) $c ) . '</td>';
			}
			echo '<td><a href="' . esc_url( self::url( array( 'page' => self::SLUG . '-' . $view, 'lead' => (int) $r['id'] ) ) ) . '">Xem</a></td></tr>';
		}
		if ( ! $rows ) {
			echo '<tr><td colspan="18">Không có lead.</td></tr>';
		}
		echo '</tbody></table>';
		if ( $can_sync ) {
			echo '<p><label><input type="checkbox" name="spam_confirmed" value="1"> Tôi đã kiểm tra các lead nghi spam được chọn</label> <button class="button button-primary">Đồng bộ các mục đã chọn</button></p>';
		}
		echo '</form>';
		echo '<p>';
		if ( $paged > 1 ) {
			echo '<a class="button" href="' . esc_url( add_query_arg( 'paged', $paged - 1 ) ) . '">‹</a> ';
		}
		if ( 50 === count( $rows ) ) {
			echo '<a class="button" href="' . esc_url( add_query_arg( 'paged', $paged + 1 ) ) . '">›</a>';
		}
		echo '</p>';
	}

	private static function select( string $name, string $label, array $opts, string $cur ): void {
		echo '<select name="' . esc_attr( $name ) . '" aria-label="' . esc_attr( $label ) . '"><option value="">' . esc_html( $label ) . '</option>';
		foreach ( $opts as $v => $l ) {
			echo '<option value="' . esc_attr( (string) $v ) . '"' . selected( $cur, (string) $v, false ) . '>' . esc_html( (string) $l ) . '</option>';
		}
		echo '</select>';
	}

	private static function owners(): array {
		$out = array();
		foreach ( get_users( array( 'capability' => 'view_gcalls_crm', 'fields' => array( 'ID', 'display_name' ) ) ) as $u ) {
			$out[ (string) $u->ID ] = $u->display_name;
		}
		return $out;
	}

	// --------------------------------------------------------------- detail

	private static function button( int $id, string $op, string $label, string $cap, array $extra = array(), bool $primary = false, string $confirm = '' ): void {
		if ( ! current_user_can( $cap ) ) {
			return;
		}
		echo '<form method="post" action="' . esc_url( admin_url( 'admin-post.php' ) ) . '" style="display:inline-block;margin:0 6px 6px 0">';
		wp_nonce_field( 'gcalls_crm_' . $op . '_' . $id );
		echo '<input type="hidden" name="action" value="gcalls_crm"><input type="hidden" name="op" value="' . esc_attr( $op ) . '"><input type="hidden" name="id" value="' . (int) $id . '">';
		foreach ( $extra as $k => $v ) {
			echo $v; // phpcs:ignore WordPress.Security.EscapeOutput -- static markup built below.
		}
		echo '<button class="button' . ( $primary ? ' button-primary' : '' ) . '"' . ( $confirm ? ' onclick="return confirm(' . esc_attr( wp_json_encode( $confirm ) ) . ')"' : '' ) . '>' . esc_html( $label ) . '</button></form>';
	}

	private static function detail( int $id ): void {
		global $wpdb;
		$l = Leads::get( $id );
		if ( ! $l ) {
			echo '<p>Không tìm thấy.</p>';
			return;
		}
		$purged = 'purged' === $l['local_pii_status'];
		echo '<h2>' . esc_html( $l['lead_code'] ) . ( $l['suspected_spam'] ? ' <span style="color:#b32d2e">Nghi ngờ spam</span>' : '' ) . ( $l['repeat_count'] > 0 ? ' <span style="color:#996800">Khách đã từng đăng ký (' . (int) $l['repeat_count'] . ')</span>' : '' ) . ( (int) ( $l['submission_count'] ?? 1 ) > 1 ? ' <span style="color:#2271b1">Số lượt gửi: ' . (int) $l['submission_count'] . '</span>' : '' ) . '</h2>';
		$skip = array( 'email_hash', 'phone_hash', 'audit_hash' );
		echo '<table class="widefat striped" style="max-width:960px"><tbody>';
		foreach ( $l as $k => $v ) {
			if ( in_array( $k, $skip, true ) ) {
				continue;
			}
			if ( 'interested_products' === $k ) {
				$v = Leads::product_labels( (string) $v );
			}
			echo '<tr><th style="width:240px">' . esc_html( $k ) . '</th><td style="white-space:pre-wrap">' . esc_html( (string) $v ) . '</td></tr>';
		}
		echo '</tbody></table><h3>Thao tác</h3>';

		if ( ! $purged && current_user_can( 'manage_gcalls_crm' ) ) {
			echo '<form method="post" action="' . esc_url( admin_url( 'admin-post.php' ) ) . '" style="margin-bottom:12px">';
			wp_nonce_field( 'gcalls_crm_update_' . $id );
			echo '<input type="hidden" name="action" value="gcalls_crm"><input type="hidden" name="op" value="update"><input type="hidden" name="id" value="' . (int) $id . '">';
			self::select( 'processing_status', 'Trạng thái', self::STATUSES, (string) $l['processing_status'] );
			self::select( 'assigned_user_id', 'Người phụ trách', self::owners(), (string) $l['assigned_user_id'] );
			echo ' <textarea name="internal_note" rows="2" cols="50" placeholder="Ghi chú nội bộ">' . esc_textarea( (string) $l['internal_note'] ) . '</textarea> <button class="button">Lưu</button></form>';
		}
		if ( ! $purged ) {
			if ( Settings::on( 'email' ) && in_array( $l['customer_email_status'], array( 'failed', 'pending' ), true ) ) {
				self::button( $id, 'resend_email', 'Gửi lại email', 'manage_gcalls_crm' );
			}
			if ( Settings::on( 'lark' ) ) {
				self::button( $id, 'lark', 'failed' === $l['lark_sync_status'] ? 'Thử lại Lark' : 'Đồng bộ Lark', 'sync_gcalls_lark' );
			}
			if ( Settings::on( 'hubspot' ) && 'complete' !== $l['hubspot_sync_status'] ) {
				$extra = $l['suspected_spam'] && ! $l['hubspot_spam_confirmed'] ? array( '<label><input type="checkbox" name="spam_confirmed" value="1" required> Đã kiểm tra lead nghi spam </label>' ) : array();
				self::button( $id, 'hubspot', in_array( $l['hubspot_sync_status'], array( 'failed', 'partial' ), true ) ? 'Thử lại' : 'Đồng bộ HubSpot', 'sync_gcalls_hubspot', $extra, true );
			}
		}
		$block = Leads::delete_blocker( $l );
		if ( 'present' === $l['local_pii_status'] ) {
			if ( '' === $block ) {
				self::button( $id, 'trash', 'Chuyển thùng rác (xóa PII sau ' . (int) Settings::get( 'trash_days' ) . ' ngày)', 'delete_gcalls_pii' );
			} else {
				echo '<p><em>Xóa PII bị khóa: ' . esc_html( $block ) . '</em></p>';
			}
		} elseif ( 'trashed' === $l['local_pii_status'] ) {
			self::button( $id, 'restore', 'Khôi phục', 'delete_gcalls_pii' );
			self::button( $id, 'purge', 'Xóa vĩnh viễn PII ngay', 'delete_gcalls_pii', array( '<input type="hidden" name="force" value="1">' ), false, 'Xóa vĩnh viễn tên, email, số điện thoại, công ty, chức vụ, nội dung khỏi WordPress? Lark và HubSpot không bị ảnh hưởng.' );
		}

		$events = $wpdb->get_results( $wpdb->prepare( 'SELECT * FROM ' . Schema::table( 'events' ) . ' WHERE lead_id = %d ORDER BY id DESC LIMIT 100', $id ), ARRAY_A );
		echo '<h3>Lịch sử</h3><table class="widefat striped" style="max-width:960px"><tbody>';
		foreach ( $events as $e ) {
			echo '<tr><td>' . esc_html( get_date_from_gmt( $e['created_at'], 'd/m/Y H:i:s' ) ) . '</td><td>' . esc_html( $e['event'] ) . '</td><td>' . esc_html( $e['detail'] ) . '</td></tr>';
		}
		echo '</tbody></table>';
	}

	// --------------------------------------------------------------- audit

	private static function audit(): void {
		global $wpdb;
		$rows = $wpdb->get_results( 'SELECT * FROM ' . Schema::table( 'audit' ) . ' ORDER BY id DESC LIMIT 200', ARRAY_A );
		echo '<table class="widefat striped"><thead><tr><th>Thời gian</th><th>Người dùng</th><th>Hành động</th><th>Lead UUID</th><th>Chi tiết</th></tr></thead><tbody>';
		foreach ( $rows as $r ) {
			$u = $r['user_id'] ? get_userdata( (int) $r['user_id'] ) : null;
			echo '<tr><td>' . esc_html( get_date_from_gmt( $r['created_at'], 'd/m/Y H:i:s' ) ) . '</td><td>' . esc_html( $u ? $u->user_login : 'system' ) . '</td><td>' . esc_html( $r['action'] ) . '</td><td><code>' . esc_html( (string) $r['lead_uuid'] ) . '</code></td><td>' . esc_html( $r['detail'] ) . '</td></tr>';
		}
		echo '</tbody></table>';
	}

	// --------------------------------------------------------------- settings

	private static function secret_row( string $name, string $label ): void {
		$src = Secrets::source( $name );
		echo '<tr><th>' . esc_html( $label ) . '</th><td>Nguồn: <code>' . esc_html( $src ) . '</code>';
		if ( in_array( $src, array( 'missing', 'database_encrypted', 'undecryptable' ), true ) ) {
			if ( Secrets::can_store() ) {
				echo '<br><input type="password" name="secret[' . esc_attr( $name ) . ']" value="" autocomplete="new-password" placeholder="' . ( 'database_encrypted' === $src ? 'Đã lưu — nhập để thay' : 'Nhập giá trị' ) . '">';
			} else {
				echo '<br><em>Đặt hằng số <code>' . esc_html( Secrets::NAMES[ $name ] ) . '</code> trong wp-config.php, hoặc GCALLS_CRM_SECRETS_FILE (JSON ngoài webroot), hoặc định nghĩa GCALLS_CRM_ENCRYPTION_KEY để lưu mã hóa tại đây.</em>';
			}
		}
		echo '</td></tr>';
	}

	private static function settings(): void {
		$s = Settings::all();
		echo '<form method="post" action="' . esc_url( admin_url( 'admin-post.php' ) ) . '">';
		wp_nonce_field( 'gcalls_crm_settings' );
		echo '<input type="hidden" name="action" value="gcalls_crm"><input type="hidden" name="op" value="settings">';
		if ( Settings::storage_only() ) {
			echo '<div class="notice notice-info inline"><p><strong>Chế độ chỉ lưu (GCALLS_CRM_STORAGE_ONLY).</strong> Form chỉ lưu đăng ký vào WordPress. Email, Lark, HubSpot, thông báo, xóa PII và nút kiểm tra kết nối bị khóa trong mã, kể cả khi tick bên dưới. Trang cảm ơn (không gửi dữ liệu ra ngoài) bật/tắt được.</p></div>';
		}
		echo '<h2>Bật tính năng (theo thứ tự)</h2><table class="form-table">';
		$flags = array( 'email' => '1. Email xác nhận', 'thankyou' => '2. Trang cảm ơn', 'lark' => '3. Lark Base', 'public_form' => '4. Form công khai', 'hubspot' => '5. HubSpot đồng bộ thủ công', 'pii_delete' => '6. Xóa PII', 'lark_notify' => 'Lark notification (tùy chọn)', 'hubspot_overwrite_names' => 'HubSpot: cho phép ghi đè firstname/lastname của contact đã có (mặc định tắt)' );
		foreach ( $flags as $k => $l ) {
			echo '<tr><th>' . esc_html( $l ) . '</th><td><label><input type="checkbox" name="flag_' . esc_attr( $k ) . '" value="1"' . checked( ! empty( $s[ 'flag_' . $k ] ), true, false ) . '> Bật</label></td></tr>';
		}
		echo '<tr><th>Trang chính sách</th><td><input name="privacy_url" value="' . esc_attr( $s['privacy_url'] ) . '"> ' . ( Rest::privacy_ready() ? 'PASS' : '<strong>PRIVACY_POLICY_OWNER_INPUT_REQUIRED — form công khai sẽ không mở</strong>' ) . '</td></tr>';
		echo '<tr><th>Thùng rác (ngày)</th><td><input type="number" min="1" name="trash_days" value="' . (int) $s['trash_days'] . '"></td></tr></table>';

		echo '<h2>Email</h2><table class="form-table">';
		foreach ( array( 'smtp_host' => 'SMTP host', 'smtp_port' => 'Port', 'smtp_username' => 'Username', 'from_name' => 'From Name', 'from_email' => 'From Email', 'reply_to' => 'Reply-To', 'email_subject' => 'Tiêu đề' ) as $k => $l ) {
			echo '<tr><th>' . esc_html( $l ) . '</th><td><input class="regular-text" name="' . esc_attr( $k ) . '" value="' . esc_attr( (string) $s[ $k ] ) . '"></td></tr>';
		}
		echo '<tr><th>TLS/SSL</th><td>';
		self::select( 'smtp_secure', 'Bảo mật', array( 'tls' => 'STARTTLS', 'ssl' => 'SSL', 'none' => 'Không' ), (string) $s['smtp_secure'] );
		echo '</td></tr>';
		self::secret_row( 'smtp_password', 'SMTP password' );
		echo '<tr><th>Lần kiểm tra</th><td>' . esc_html( (string) $s['smtp_last_test'] ) . '</td></tr></table>';

		echo '<h2>Lark</h2><table class="form-table">';
		foreach ( array( 'lark_app_token' => 'App Token', 'lark_table_id' => 'Table ID', 'lark_view_id' => 'View ID' ) as $k => $l ) {
			echo '<tr><th>' . esc_html( $l ) . '</th><td><input class="regular-text" name="' . esc_attr( $k ) . '" value="' . esc_attr( (string) $s[ $k ] ) . '"></td></tr>';
		}
		self::secret_row( 'lark_app_id', 'App ID' );
		self::secret_row( 'lark_app_secret', 'App Secret' );
		self::secret_row( 'lark_bot_webhook', 'Custom Bot webhook (không phải link mời nhóm)' );
		self::secret_row( 'lark_bot_secret', 'Custom Bot signing secret' );
		echo '<tr><th>Notification</th><td>' . esc_html( Lark::notify_status() ) . '</td></tr><tr><th>Lần kiểm tra</th><td>' . esc_html( (string) $s['lark_last_test'] ) . '</td></tr></table>';

		echo '<h2>HubSpot</h2><table class="form-table">';
		self::secret_row( 'hubspot_token', 'Service Key' );
		echo '<tr><th>Mapping</th><td>email→email; họ tên đầy đủ→gcalls_full_name (luôn ghi); từ cuối→firstname, phần còn lại→lastname (chỉ khi contact mới hoặc chưa có tên, trừ khi đã duyệt ghi đè); phone/company/jobtitle chỉ điền khi contact đang trống; mỗi lượt đăng ký → 1 Note gắn Contact.</td></tr><tr><th>Lần kiểm tra</th><td>' . esc_html( (string) $s['hubspot_last_test'] ) . '</td></tr></table>';
		submit_button( 'Lưu cấu hình' );
		echo '</form>';
		if ( Settings::storage_only() ) {
			return;
		}
		echo '<h2>Kiểm tra</h2>';
		foreach ( array( 'test_smtp' => 'Kiểm tra SMTP + gửi email thử', 'test_lark' => 'Kiểm tra Lark', 'provision_lark' => 'Tạo field Lark (chỉ bảng CRM - Website)', 'test_hubspot' => 'Kiểm tra HubSpot' ) as $op => $label ) {
			echo '<form method="post" action="' . esc_url( admin_url( 'admin-post.php' ) ) . '" style="display:inline-block;margin-right:8px">';
			wp_nonce_field( 'gcalls_crm_' . $op );
			echo '<input type="hidden" name="action" value="gcalls_crm"><input type="hidden" name="op" value="' . esc_attr( $op ) . '">';
			if ( 'test_smtp' === $op ) {
				echo '<input type="email" name="to" placeholder="Email nhận thử" required> ';
			}
			echo '<button class="button">' . esc_html( $label ) . '</button></form>';
		}
	}

	// --------------------------------------------------------------- actions

	private static function back( string $msg, array $args = array() ): void {
		$ref  = wp_get_referer();
		$dest = $ref ? remove_query_arg( array( 'msg' ), $ref ) : self::url( array( 'page' => self::SLUG ) );
		wp_safe_redirect( add_query_arg( array_merge( $args, array( 'msg' => $msg ) ), $dest ) );
		exit;
	}

	public static function action(): void {
		$op = isset( $_POST['op'] ) ? sanitize_key( wp_unslash( $_POST['op'] ) ) : '';
		$id = isset( $_POST['id'] ) ? absint( $_POST['id'] ) : 0;
		$caps = array(
			'update' => 'manage_gcalls_crm', 'resend_email' => 'manage_gcalls_crm', 'lark' => 'sync_gcalls_lark', 'hubspot' => 'sync_gcalls_hubspot',
			'bulk_hubspot' => 'sync_gcalls_hubspot', 'trash' => 'delete_gcalls_pii', 'restore' => 'delete_gcalls_pii', 'purge' => 'delete_gcalls_pii',
			'settings' => 'manage_gcalls_settings', 'test_smtp' => 'manage_gcalls_settings', 'test_lark' => 'manage_gcalls_settings',
			'provision_lark' => 'manage_gcalls_settings', 'test_hubspot' => 'manage_gcalls_settings',
		);
		if ( ! isset( $caps[ $op ] ) || ! current_user_can( $caps[ $op ] ) ) {
			wp_die( 'Forbidden', 403 );
		}
		// Storage-only build: only lead status/note edits and settings are allowed. Every op that
		// would send mail, call Lark/HubSpot or delete data is refused before any work.
		if ( Settings::storage_only() && ! in_array( $op, array( 'update', 'settings' ), true ) ) {
			wp_die( 'storage_only', 403 );
		}
		$nonce = in_array( $op, array( 'settings', 'test_smtp', 'test_lark', 'provision_lark', 'test_hubspot' ), true ) ? 'gcalls_crm_' . $op : ( 'bulk_hubspot' === $op ? 'gcalls_crm_bulk' : 'gcalls_crm_' . $op . '_' . $id );
		check_admin_referer( $nonce );
		$lead = $id ? Leads::get( $id ) : null;
		$uuid = $lead['lead_uuid'] ?? null;

		switch ( $op ) {
			case 'update':
				$st    = isset( $_POST['processing_status'] ) ? sanitize_key( wp_unslash( $_POST['processing_status'] ) ) : '';
				$owner = isset( $_POST['assigned_user_id'] ) ? absint( $_POST['assigned_user_id'] ) : 0;
				$patch = array( 'internal_note' => Leads::multiline( wp_unslash( $_POST['internal_note'] ?? '' ), 2000 ) );
				if ( isset( self::STATUSES[ $st ] ) ) {
					$patch['processing_status'] = $st;
				}
				$patch['assigned_user_id'] = $owner && user_can( $owner, 'view_gcalls_crm' ) ? $owner : null;
				Leads::patch( $id, $patch );
				Audit::log( 'lead_update', $uuid, 'status=' . ( $patch['processing_status'] ?? '' ) . ' owner=' . (int) $patch['assigned_user_id'] );
				if ( '' !== (string) ( $lead['lark_record_id'] ?? '' ) ) {
					Jobs::rearm( $id, 'lark' );
				}
				self::back( 'ok_saved' );
				break;
			case 'resend_email':
				$r = Mailer::confirm( $id );
				Audit::log( 'email_resend', $uuid, $r['ok'] ? 'ok' : $r['error'] );
				self::back( $r['ok'] ? 'ok_email_sent' : 'email_' . $r['error'] );
				break;
			case 'lark':
				Jobs::rearm( $id, 'lark' );
				Jobs::run( $id, 'lark' );
				$after = Leads::get( $id );
				Audit::log( 'lark_manual', $uuid, 'status=' . $after['lark_sync_status'] );
				self::back( 'synced' === $after['lark_sync_status'] ? 'ok_lark' : 'lark_' . (string) $after['lark_error_code'] );
				break;
			case 'hubspot':
				$r = HubSpot::sync( $id, ! empty( $_POST['spam_confirmed'] ) );
				self::back( $r['ok'] ? 'ok_hubspot_complete' : 'hubspot_' . $r['status'] . '_' . $r['error'] );
				break;
			case 'bulk_hubspot':
				$ids  = array_map( 'absint', (array) ( $_POST['ids'] ?? array() ) );
				$done = 0;
				foreach ( array_slice( $ids, 0, 25 ) as $one ) {
					$done += HubSpot::sync( $one, ! empty( $_POST['spam_confirmed'] ) )['ok'] ? 1 : 0;
				}
				Audit::log( 'hubspot_bulk', null, 'requested=' . count( $ids ) . ' complete=' . $done );
				self::back( 'ok_hubspot_' . $done . '_of_' . count( $ids ) );
				break;
			case 'trash':
				$e = Leads::trash( $id );
				self::back( '' === $e ? 'ok_trashed' : 'blocked_' . $e );
				break;
			case 'restore':
				$e = Leads::restore( $id );
				self::back( '' === $e ? 'ok_restored' : 'blocked_' . $e );
				break;
			case 'purge':
				$e = Leads::purge( $id, ! empty( $_POST['force'] ) );
				self::back( '' === $e ? 'ok_purged' : 'blocked_' . $e );
				break;
			case 'settings':
				self::save_settings();
				self::back( 'ok_settings' );
				break;
			case 'test_smtp':
				$to = sanitize_email( wp_unslash( $_POST['to'] ?? '' ) );
				$r  = is_email( $to ) ? Mailer::send( $to, 'Gcalls CRM — email thử', "Email thử từ Gcalls CRM.\n\nNếu bạn nhận được thư này, SMTP hoạt động." ) : array( 'ok' => false, 'error' => 'bad_recipient' );
				Settings::update( array( 'smtp_last_test' => gmdate( 'c' ) . ' ' . ( $r['ok'] ? 'PASS' : 'FAIL ' . $r['error'] ) ) );
				Audit::log( 'smtp_test', null, $r['ok'] ? 'pass' : $r['error'] );
				self::back( $r['ok'] ? 'ok_smtp_sent_check_inbox_spf_dkim' : 'smtp_' . $r['error'] );
				break;
			case 'test_lark':
				$r = Lark::test();
				Settings::update( array( 'lark_last_test' => gmdate( 'c' ) . ' ' . ( $r['ok'] ? 'PASS fields=' . count( $r['fields'] ) : 'FAIL ' . $r['error'] ) ) );
				Audit::log( 'lark_test', null, $r['ok'] ? 'pass fields=' . count( $r['fields'] ) : $r['error'] );
				self::back( $r['ok'] ? 'ok_lark_connected' : 'lark_' . $r['error'] );
				break;
			case 'provision_lark':
				$r = Lark::provision();
				if ( isset( $r['before'] ) ) {
					update_option( 'gcalls_crm_lark_schema_before', array( 'at' => gmdate( 'c' ), 'fields' => $r['before'], 'log' => $r['log'] ?? array() ), false );
				}
				Audit::log( 'lark_provision', null, $r['ok'] ? 'pass' : 'fail ' . ( $r['error'] ?? implode( ';', array_slice( $r['log'] ?? array(), 0, 5 ) ) ) );
				self::back( $r['ok'] ? 'ok_lark_fields' : 'lark_provision_failed' );
				break;
			case 'test_hubspot':
				$r = HubSpot::test();
				Settings::update( array( 'hubspot_last_test' => gmdate( 'c' ) . ' ' . ( $r['ok'] ? 'PASS' : 'FAIL ' . $r['error'] ) ) );
				Audit::log( 'hubspot_test', null, $r['ok'] ? 'pass' : $r['error'] );
				self::back( $r['ok'] ? 'ok_hubspot_connected' : 'hubspot_' . $r['error'] );
				break;
		}
	}

	private static function save_settings(): void {
		$p     = wp_unslash( $_POST );
		$patch = array();
		foreach ( array( 'email', 'thankyou', 'lark', 'public_form', 'hubspot', 'pii_delete', 'lark_notify', 'hubspot_overwrite_names' ) as $f ) {
			$patch[ 'flag_' . $f ] = ! empty( $p[ 'flag_' . $f ] );
		}
		foreach ( array( 'smtp_host', 'smtp_username', 'from_name', 'email_subject', 'lark_app_token', 'lark_table_id', 'lark_view_id', 'privacy_url' ) as $k ) {
			if ( isset( $p[ $k ] ) ) {
				$patch[ $k ] = Leads::line( $p[ $k ], 200 );
			}
		}
		foreach ( array( 'from_email', 'reply_to' ) as $k ) {
			if ( isset( $p[ $k ] ) && is_email( $p[ $k ] ) ) {
				$patch[ $k ] = sanitize_email( $p[ $k ] );
			}
		}
		$patch['smtp_port']   = max( 1, min( 65535, absint( $p['smtp_port'] ?? 587 ) ) );
		$patch['smtp_secure'] = in_array( $p['smtp_secure'] ?? '', array( 'tls', 'ssl', 'none' ), true ) ? $p['smtp_secure'] : 'tls';
		$patch['trash_days']  = max( 1, absint( $p['trash_days'] ?? 30 ) );
		Settings::update( $patch );
		$changed = array();
		foreach ( (array) ( $p['secret'] ?? array() ) as $name => $val ) {
			$name = sanitize_key( $name );
			if ( is_string( $val ) && '' !== $val && isset( Secrets::NAMES[ $name ] ) ) {
				if ( 'lark_bot_webhook' === $name && ! Lark::webhook_valid( trim( $val ) ) ) {
					continue; // Rejects a group join link.
				}
				Secrets::store( $name, trim( $val ) );
				$changed[] = $name;
			}
		}
		if ( $changed ) {
			delete_transient( 'gcalls_crm_lark_tat' );
		}
		Audit::log( 'settings_save', null, 'flags=' . implode( ',', array_keys( array_filter( $patch, static fn( $v, $k ) => str_starts_with( $k, 'flag_' ) && $v, ARRAY_FILTER_USE_BOTH ) ) ) . ' secrets_changed=' . implode( ',', $changed ) );
	}
}
