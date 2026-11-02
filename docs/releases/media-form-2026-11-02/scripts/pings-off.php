<?php
/** Phase 3: disable pingbacks/trackbacks and drop queued pings without sending. Usage: <DRY|apply> */
global $wpdb;
$apply = ($args[0] ?? 'DRY') === 'apply';
$c = fn($k) => (int) $wpdb->get_var($wpdb->prepare("SELECT COUNT(*) FROM {$wpdb->postmeta} WHERE meta_key=%s", $k));
$toping = (int) $wpdb->get_var("SELECT COUNT(*) FROM {$wpdb->posts} WHERE to_ping<>''");
$cron = 0; foreach ((array) _get_cron_array() as $ts => $hooks) foreach (['do_pings', 'rank_math/indexnow/submit'] as $h) if (isset($hooks[$h])) $cron += count($hooks[$h]);
$open = (int) $wpdb->get_var("SELECT COUNT(*) FROM {$wpdb->posts} WHERE ping_status='open' AND post_type IN ('post','page')");
echo "BEFORE pingme={$c('_pingme')} encloseme={$c('_encloseme')} trackbackme={$c('_trackbackme')} to_ping_rows=$toping cron_ping_events=$cron default_pingback_flag=" . get_option('default_pingback_flag') . ' default_ping_status=' . get_option('default_ping_status') . ' ping_sites=' . (trim(get_option('ping_sites')) ? 'set' : 'empty') . " posts_ping_open=$open\n";
if ($apply) {
    update_option('default_pingback_flag', 0);
    update_option('default_ping_status', 'closed');
    update_option('ping_sites', '');
    delete_post_meta_by_key('_pingme'); delete_post_meta_by_key('_encloseme'); delete_post_meta_by_key('_trackbackme');
    wp_clear_scheduled_hook('do_pings');
    $c2 = fn($k) => (int) $wpdb->get_var($wpdb->prepare("SELECT COUNT(*) FROM {$wpdb->postmeta} WHERE meta_key=%s", $k));
    $cron2 = 0; foreach ((array) _get_cron_array() as $ts => $hooks) if (isset($hooks['do_pings'])) $cron2 += count($hooks['do_pings']);
    echo "AFTER pingme={$c2('_pingme')} encloseme={$c2('_encloseme')} trackbackme={$c2('_trackbackme')} do_pings_events=$cron2 default_pingback_flag=" . get_option('default_pingback_flag') . ' default_ping_status=' . get_option('default_ping_status') . ' ping_sites=' . (trim(get_option('ping_sites')) ? 'set' : 'empty') . "\n";
}
