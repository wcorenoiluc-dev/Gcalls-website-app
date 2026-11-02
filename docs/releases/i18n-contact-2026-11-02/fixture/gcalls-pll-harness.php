<?php
/**
 * Plugin Name: Gcalls PLL compatibility harness (LOCAL FIXTURE ONLY)
 * Description: ?pll_h=seed|activate|state — seeds content, activates Polylang with the 6-language plan, reports state.
 */
add_action('init', function () {
    if (!isset($_GET['pll_h'])) return;
    $step = sanitize_key($_GET['pll_h']); header('Content-Type: application/json');
    if ($step === 'seed') {
        $made = [];
        foreach (['xay-dung-kich-ban-telesales' => 'Xây dựng kịch bản telesales', 'english-lesson-for-sales' => 'Bài có slug bắt đầu bằng en', 'tong-dai-ao-la-gi' => 'Tổng đài ảo là gì'] as $slug => $title) {
            if (!get_page_by_path($slug, OBJECT, 'post')) $made[] = wp_insert_post(['post_type' => 'post', 'post_status' => 'publish', 'post_name' => $slug, 'post_title' => $title, 'post_content' => '<p>Nội dung tiếng Việt cho ' . $title . '.</p>']);
        }
        if (!get_page_by_path('blog')) wp_insert_post(['post_type' => 'page', 'post_status' => 'publish', 'post_name' => 'blog', 'post_title' => 'Blog']);
        update_option('rank_math_modules', ['sitemap', 'seo-analysis', 'rich-snippet']);
        flush_rewrite_rules(false);
        echo wp_json_encode(['seeded' => $made]); exit;
    }
    if ($step === 'activate') {
        require_once ABSPATH . 'wp-admin/includes/plugin.php';
        $r = activate_plugin('polylang/polylang.php'); if (is_wp_error($r)) { echo wp_json_encode(['err' => $r->get_error_message()]); exit; }
        echo wp_json_encode(['activated' => true]); exit;
    }
    if ($step === 'configure') {
        if (!class_exists('PLL_Admin_Model')) { echo wp_json_encode(['err' => 'Polylang classes missing']); exit; }
        $opts = new \WP_Syntex\Polylang\Options\Options();
        $plan = [['Tiếng Việt', 'vi', 'vi', 0, 'vn'], ['English', 'en_US', 'en', 1, 'us'], ['ไทย', 'th', 'th', 2, 'th'], ['日本語', 'ja', 'ja', 3, 'jp'], ['한국어', 'ko_KR', 'ko', 4, 'kr'], ['简体中文', 'zh_CN', 'zh-hans', 5, 'cn']];
        $out = [];
        $model = function_exists('PLL') && PLL() ? PLL()->model : new PLL_Admin_Model($opts);
        foreach ($plan as [$name, $locale, $slug, $order, $flag]) {
            if ($model->get_language($slug)) { $out[$slug] = 'exists'; continue; }
            $res = $model->add_language(['name' => $name, 'locale' => $locale, 'slug' => $slug, 'rtl' => false, 'term_group' => $order, 'flag' => $flag]);
            $out[$slug] = is_wp_error($res) ? $res->get_error_message() : 'added';
        }
        $opts = $model->options;
        foreach (['default_lang' => 'vi', 'hide_default' => true, 'force_lang' => 1, 'rewrite' => true, 'redirect_lang' => false, 'browser' => false, 'media_support' => false] as $k => $v) $opts[$k] = $v;
        $opts->save();
        $nolang = $model->get_objects_with_no_lang(1000);
        $model->set_language_in_mass('vi');
        flush_rewrite_rules(false);
        echo wp_json_encode(['langs' => $out, 'nolang_before' => array_map('count', (array) $nolang), 'options' => array_intersect_key(get_option('polylang'), array_flip(['default_lang', 'hide_default', 'force_lang', 'rewrite', 'browser', 'media_support']))]); exit;
    }
    if ($step === 'guard') {
        require_once ABSPATH . 'wp-admin/includes/plugin.php';
        $r = activate_plugin('gcalls-pll-harness/gcalls-i18n-guard.php');
        flush_rewrite_rules(false);
        echo wp_json_encode(['guard' => is_wp_error($r) ? $r->get_error_message() : 'active']); exit;
    }
    if ($step === 'plugins') { echo wp_json_encode(['active' => get_option('active_plugins'), 'rm_modules' => get_option('rank_math_modules'), 'rm_class' => class_exists('RankMath')]); exit; }
    if ($step === 'rmfix') { update_option('rank_math_registration_skip', true); update_option('rank_math_wizard_completed', true); delete_option('rewrite_rules'); echo '{"rmfix":true}'; exit; }
    if ($step === 'off' || $step === 'on') {
        require_once ABSPATH . 'wp-admin/includes/plugin.php';
        $pl = ['polylang/polylang.php', 'gcalls-pll-harness/gcalls-i18n-guard.php'];
        if ($step === 'off') deactivate_plugins($pl); else foreach ($pl as $x) activate_plugin($x);
        delete_option('rewrite_rules'); echo wp_json_encode([$step => get_option('active_plugins')]); exit;
    }
    if ($step === 'wplang') { update_option('WPLANG', 'vi'); echo '{"wplang":"vi"}'; exit; }
    if ($step === 'enpost') {
        $id = wp_insert_post(['post_type' => 'post', 'post_status' => 'publish', 'post_name' => 'fixture-english-only', 'post_title' => 'Fixture EN', 'post_content' => 'x']);
        pll_set_post_language($id, 'en'); echo wp_json_encode(['en_post' => $id, 'lang' => pll_get_post_language($id)]); exit;
    }
    if ($step === 'logout') { wp_logout(); echo '{"logout":true}'; exit; }
    if ($step === 'flush') { flush_rewrite_rules(false); echo '{"flushed":true}'; exit; }
    if ($step === 'state') {
        echo wp_json_encode(['pll' => function_exists('PLL'), 'langs' => function_exists('pll_languages_list') ? pll_languages_list(['fields' => 'slug']) : [], 'posts_no_lang' => (function_exists('PLL') && PLL() && isset(PLL()->model)) ? array_map('count', (array) PLL()->model->get_objects_with_no_lang(1000)) : null]); exit;
    }
}, 1);
