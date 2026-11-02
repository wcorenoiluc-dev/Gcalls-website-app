<?php
/** READ-ONLY media backlog across all published posts: dead CDN refs, missing local files, no featured image, zero content images. */
$up = wp_get_upload_dir(); $ids = get_posts(['post_type' => 'post', 'post_status' => 'publish', 'numberposts' => -1, 'fields' => 'ids']);
$dead = $miss = $nothumb = $noimg = 0; $rows = []; $ill = 0;
foreach ($ids as $id) { $c = get_post_field('post_content', $id); $d = $m = 0;
    preg_match_all('/<img[^>]+src=["\']([^"\']+)["\']/i', $c, $x);
    foreach ($x[1] as $u) { if (preg_match('#cdn\.(cdn\.)?gcalls\.co#', $u)) $d++;
        elseif (preg_match('#^(?:https?://(?:www\.)?gcalls\.co)?/wp-content/uploads/([^?]+)#', $u, $mm) && !file_exists($up['basedir'] . '/' . rawurldecode($mm[1]))) $m++; }
    $t = has_post_thumbnail($id) && file_exists(get_attached_file(get_post_thumbnail_id($id)));
    if (str_contains($c, 'gcalls-blog-illustration')) $ill++;
    $dead += $d; $miss += $m; if (!$t) $nothumb++; if (!count($x[1])) $noimg++;
    if ($d || $m || !$t) $rows[] = "$id d=$d m=$m thumb=" . (int) $t; }
echo 'published=' . count($ids) . " dead_cdn_slots=$dead missing_local_slots=$miss no_featured=$nothumb zero_inline_imgs=$noimg posts_with_illustration=$ill\n" . implode("\n", array_slice($rows, 0, 10)) . "\n";
