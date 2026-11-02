<?php
/**
 * (1) INSPECT (read-only) F posts: masked phone context + tracker kind.
 * (2) FIX C posts' broken internal links (Phase 3 rule 6: link repair only):
 *     /phan-mem-tong-dai-gcalls-plus-webphone/ (404) -> /gcalls-plus-webphone/ (live product page)
 *     /chay-quang-cao-tren-shopee-tu-a-den-z/ (410)  -> unlink, keep anchor text
 * Visible text must be identical; draft stays draft; backup + revision. Usage: ... <fix|DRY>
 */
$mode = $args[0] ?? 'DRY';
foreach ([314, 315, 323, 285] as $id) {
    $t = trim(preg_replace('/\s+/u', ' ', wp_strip_all_tags(get_post($id)->post_content)));
    preg_match_all('/(?<!\d)(?:\+?84|0)(?:[\s.\-]?\d){9,10}(?!\d)/', $t, $m, PREG_OFFSET_CAPTURE);
    foreach ($m[0] as [$num, $off]) {
        $d = preg_replace('/\D/', '', $num);
        echo "F $id phone=" . substr($d, 0, 4) . str_repeat('x', max(0, strlen($d) - 7)) . substr($d, -3) . ' ctx=…' . mb_substr(substr($t, max(0, $off - 70), 70), -45) . "\n";
    }
}
foreach ([292, 293] as $id) {
    $c = get_post($id)->post_content;
    preg_match_all('/<script\b[^>]*>|<iframe[^>]+src=["\'][^"\']+|\son(load|click|error|mouseover)\s*=|fbq\(|gtag\(|hs-script|hsforms|_hsq|googletagmanager|bit\.ly[^"\'\s<]*/i', $c, $m);
    echo "F $id tracker=" . implode(' | ', array_map(fn($x) => mb_substr($x, 0, 80), $m[0])) . "\n";
}
$norm = fn($h) => trim(preg_replace('/\s+/u', ' ', html_entity_decode(wp_strip_all_tags($h))));
$dir = dirname(__FILE__);
foreach ([327, 286, 294] as $id) {
    $p = get_post($id); $c0 = $p->post_content;
    $c = preg_replace('#(href=["\'])(?:https?://(?:www\.)?gcalls\.co)?/phan-mem-tong-dai-gcalls-plus-webphone/?(["\'])#i', '$1https://gcalls.co/gcalls-plus-webphone/$2', $c0, -1, $n1);
    $c = preg_replace('#<a\b[^>]*href=["\'](?:https?://(?:www\.)?gcalls\.co)?/chay-quang-cao-tren-shopee-tu-a-den-z/?["\'][^>]*>(.*?)</a>#is', '$1', $c, -1, $n2);
    $same = $norm($c) === $norm($c0);
    if ($p->post_status !== 'draft' || !($n1 + $n2) || !$same) { echo "C $id REFUSED n1=$n1 n2=$n2 same=" . (int) $same . "\n"; continue; }
    if ($mode !== 'fix') { echo "C $id DRY relinked=$n1 unlinked=$n2\n"; continue; }
    file_put_contents("$dir/backup/$id.html", $c0); chmod("$dir/backup/$id.html", 0600);
    $r = wp_update_post(wp_slash(['ID' => $id, 'post_content' => $c]), true); clean_post_cache($id);
    $ok = !is_wp_error($r) && get_post($id)->post_content === $c;
    $line = "C $id " . ($ok ? 'FIXED' : 'FAILED') . " relinked=$n1 unlinked=$n2";
    file_put_contents("$dir/blog-repair.log", gmdate('c') . "\t$line\n", FILE_APPEND); echo "$line\n";
}
