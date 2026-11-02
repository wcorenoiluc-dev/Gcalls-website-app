<?php
/**
 * READ-ONLY blog reconciliation audit (gcalls.co, 2026-11-02).
 * Run: wp eval-file blog-audit.php <old163.tsv> <old-posts.tsv> <out.tsv>
 * Writes nothing to WordPress. Outbound HEAD checks use raw curl (CLI only).
 * Never prints content, phone numbers or emails — only counts/flags.
 */
[$inList, $oldTsv, $out] = array_slice($args, 0, 3);

$old = [];
// Old production DB (_74): READ-ONLY SELECT. Credentials parsed from the rollback wp-config, never printed.
$cfg = file_get_contents($oldTsv);
$k = [];
foreach (['DB_NAME', 'DB_USER', 'DB_PASSWORD', 'DB_HOST'] as $c) { preg_match("/define\\(\\s*['\"]{$c}['\"]\\s*,\\s*['\"](.*?)['\"]\\s*\\)/", $cfg, $mm); $k[$c] = $mm[1] ?? ''; }
preg_match('/\\$table_prefix\\s*=\\s*[\'"]([^\'"]+)/', $cfg, $mm); $pfx = $mm[1] ?? 'wp_';
$odb = new wpdb($k['DB_USER'], $k['DB_PASSWORD'], $k['DB_NAME'], $k['DB_HOST']);
unset($k, $cfg);
foreach ((array) $odb->get_results("SELECT post_name, post_date, post_status, post_title FROM {$pfx}posts WHERE post_type='post' AND post_status IN ('publish','draft','private','future','pending')", ARRAY_A) as $o) {
    if ($o['post_status'] === 'publish' || !isset($old[$o['post_name']])) $old[$o['post_name']] = ['date' => $o['post_date'], 'status' => $o['post_status'], 'title' => $o['post_title']];
}
$odb->close();
echo 'old_posts=' . count($old) . "\n";

$rows = [];
foreach (file($inList, FILE_IGNORE_NEW_LINES) as $l) { [$path, $id] = explode("\t", $l); $rows[] = ['path' => $path, 'id' => (int) $id]; }
$draftSlugs = [];
foreach ($rows as $r) { $p = get_post($r['id']); if ($p) $draftSlugs[$p->post_name] = 1; }

$spamRe = '/\b(casino|slot\s?game|cá cược|nhà cái|tài xỉu|nổ hũ|bắn cá|lô đề|soi kèo|baccarat|poker|sex|viagra|xổ số)\b/iu';
$phoneRe = '/(?<!\d)(?:\+?84|0)(?:[\s.\-]?\d){9,10}(?!\d)/';
$mailRe = '/[A-Z0-9._%+\-]+@[A-Z0-9.\-]+\.[A-Z]{2,}/i';
$uploads = wp_get_upload_dir();
$home = 'https://gcalls.co';

$ext = []; $internal = [];
$data = [];
foreach ($rows as $r) {
    $p = get_post($r['id']);
    $d = ['path' => $r['path'], 'id' => $r['id']];
    if (!$p) { $d['missing'] = 1; $data[] = $d; continue; }
    $html = $p->post_content;
    $slugPath = '/' . $p->post_name . '/';
    $o = $old[$p->post_name] ?? null;
    $text = trim(preg_replace('/\s+/u', ' ', wp_strip_all_tags(strip_shortcodes($html))));
    $d += [
        'status' => $p->post_status, 'slug_exact' => (int) ($slugPath === $r['path']),
        'title' => $p->post_title, 'date' => $p->post_date, 'gmt' => $p->post_date_gmt,
        'old_date' => $o['date'] ?? '', 'old_status' => $o['status'] ?? '',
        'date_match' => (int) ($o && $o['date'] === $p->post_date),
        'author' => get_the_author_meta('user_login', $p->post_author),
        'len' => mb_strlen($text), 'words' => count(preg_split('/\s+/u', $text, -1, PREG_SPLIT_NO_EMPTY)),
    ];
    $tid = (int) get_post_thumbnail_id($p);
    $d['thumb'] = $tid; $d['thumb_ok'] = (int) ($tid && ($f = get_attached_file($tid)) && file_exists($f));
    preg_match_all('/<img[^>]+src=["\']([^"\']+)["\']/i', $html, $m);
    $d['imgs'] = []; $d['img_local_missing'] = 0;
    foreach (array_unique($m[1]) as $src) {
        $u = html_entity_decode($src);
        if (str_starts_with($u, '/')) $u = $home . $u;
        if (str_starts_with($u, $uploads['baseurl']) || preg_match('#^https?://(www\.)?gcalls\.co/wp-content/uploads/#', $u)) {
            $rel = preg_replace('#^https?://[^/]+/wp-content/uploads/#', '', strtok($u, '?'));
            if (!file_exists($uploads['basedir'] . '/' . rawurldecode($rel))) $d['img_local_missing']++;
        } else { $d['imgs'][] = $u; $ext[$u] = 0; }
    }
    $d['img_total'] = count(array_unique($m[1]));
    $d['pii_phone'] = preg_match_all($phoneRe, $text);
    $d['pii_mail'] = preg_match_all($mailRe, $html);
    $d['spam'] = preg_match_all($spamRe, $text . ' ' . $p->post_title);
    $tr = 0;
    $tr += preg_match_all('/<script\b/i', $html);
    preg_match_all('/<iframe[^>]+src=["\']([^"\']+)/i', $html, $ifr);
    foreach ($ifr[1] as $s) if (!preg_match('#youtube(-nocookie)?\.com|youtu\.be|google\.com/maps#', $s)) $tr++;
    $tr += preg_match_all('/\son(load|click|error|mouseover)\s*=/i', $html);
    $tr += preg_match_all('/fbq\(|gtag\(|hs-script|hsforms|_hsq|googletagmanager|bit\.ly/i', $html);
    $d['tracker'] = $tr;
    $d['rm_title'] = (string) get_post_meta($p->ID, 'rank_math_title', true);
    $d['rm_desc'] = (int) (trim((string) get_post_meta($p->ID, 'rank_math_description', true)) !== '');
    $d['excerpt'] = (int) (trim($p->post_excerpt) !== '');
    $canon = (string) get_post_meta($p->ID, 'rank_math_canonical_url', true);
    $d['canonical'] = $canon === '' ? 'self(default)' : (rtrim($canon, '/') === rtrim($home . $slugPath, '/') ? 'self' : 'OTHER:' . $canon);
    $d['robots'] = implode(',', (array) get_post_meta($p->ID, 'rank_math_robots', true));
    $d['cats'] = implode('|', wp_get_post_terms($p->ID, 'category', ['fields' => 'slugs']));
    $d['tags'] = count(wp_get_post_terms($p->ID, 'post_tag', ['fields' => 'ids']));
    preg_match_all('/<a[^>]+href=["\']([^"\'#]+)/i', $html, $a);
    $d['links'] = [];
    foreach (array_unique($a[1]) as $h) {
        $h = html_entity_decode($h);
        if (preg_match('#^https?://(www\.)?gcalls\.co(/[^?\#]*)?#i', $h, $mm)) $path = $mm[2] ?? '/';
        elseif (str_starts_with($h, '/') && !str_starts_with($h, '//')) $path = strtok($h, '?');
        else continue;
        if ($path === '') $path = '/';
        if (preg_match('#^/wp-content/#', $path)) continue;
        if (!str_ends_with($path, '/') && !preg_match('#\.[a-z0-9]{2,4}$#i', $path)) $path .= '/';
        $d['links'][] = $path; $internal[$path] = 0;
    }
    $data[] = $d;
}

function head_all(array $urls, bool $nofollow): array {
    $res = []; $chunks = array_chunk($urls, 12);
    foreach ($chunks as $ch) {
        $mh = curl_multi_init(); $hs = [];
        foreach ($ch as $u) {
            $h = curl_init($u);
            curl_setopt_array($h, [CURLOPT_NOBODY => true, CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 10, CURLOPT_CONNECTTIMEOUT => 6,
                CURLOPT_FOLLOWLOCATION => !$nofollow, CURLOPT_MAXREDIRS => 4, CURLOPT_USERAGENT => 'Mozilla/5.0 gcalls-blog-audit/1.0', CURLOPT_SSL_VERIFYPEER => true]);
            if (is_file('/etc/pki/tls/certs/ca-bundle.crt')) curl_setopt($h, CURLOPT_CAINFO, '/etc/pki/tls/certs/ca-bundle.crt');
            if (!empty($GLOBALS['useGet'])) { curl_setopt($h, CURLOPT_NOBODY, false); curl_setopt($h, CURLOPT_RANGE, '0-1023'); }
            curl_multi_add_handle($mh, $h); $hs[$u] = $h;
        }
        do { curl_multi_exec($mh, $run); curl_multi_select($mh, 1); } while ($run);
        foreach ($hs as $u => $h) {
            $code = curl_getinfo($h, CURLINFO_RESPONSE_CODE);
            $res[$u] = [$code, (string) curl_getinfo($h, CURLINFO_REDIRECT_URL), curl_errno($h)];
            curl_multi_remove_handle($mh, $h); curl_close($h);
        }
        curl_multi_close($mh);
    }
    return $res;
}
$extRes = head_all(array_keys($ext), false);
$retry = array_keys(array_filter($extRes, fn($v) => !in_array($v[0], [200, 203, 206], true)));
$GLOBALS['useGet'] = true; foreach (head_all($retry, false) as $u => $v) $extRes[$u] = $v; $GLOBALS['useGet'] = false;
$errs = []; foreach ($extRes as $v) if (!in_array($v[0], [200, 203, 206], true)) { $key = $v[0] . '/e' . $v[2]; $errs[$key] = ($errs[$key] ?? 0) + 1; }
echo 'ext_fail_by_code=' . json_encode($errs) . "\n";
$intRes = [];
foreach (head_all(array_map(fn($p) => $home . $p, array_keys($internal)), true) as $u => $v) $intRes[substr($u, strlen($home))] = $v;
$ic = []; foreach ($intRes as $v) { $ic[$v[0]] = ($ic[$v[0]] ?? 0) + 1; } echo 'internal_by_code=' . json_encode($ic) . "\n";

$fh = fopen($out, 'w');
$cols = ['path','id','status','slug_exact','date','gmt','old_date','old_status','date_match','author','len','words','thumb','thumb_ok','img_total','img_local_missing','img_ext_dead','img_ext_dead_hosts','pii_phone','pii_mail','spam','tracker','rm_title','rm_desc','excerpt','canonical','robots','cats','tags','links_total','links_broken','links_to_draft','links_broken_list','class','reasons','title'];
fwrite($fh, implode("\t", $cols) . "\n");
$sum = [];
foreach ($data as $d) {
    if (!empty($d['missing'])) { $d['class'] = 'F_MANUAL_REVIEW'; $d['reasons'] = 'draft-missing'; }
    else {
        $dead = array_filter($d['imgs'], fn($u) => !in_array($extRes[$u][0] ?? 0, [200, 203, 206], true));
        $d['img_ext_dead'] = count($dead);
        $d['img_ext_dead_hosts'] = implode('|', array_unique(array_map(fn($u) => parse_url($u, PHP_URL_HOST), $dead)));
        $broken = []; $toDraft = 0;
        foreach (array_unique($d['links']) as $l) {
            $slug = trim($l, '/');
            $code = $intRes[$l][0] ?? 0;
            if ($code === 404 && isset($draftSlugs[$slug])) { $toDraft++; continue; }
            if (!in_array($code, [200, 301, 302], true)) $broken[] = $l . '=' . $code;
        }
        $d['links_total'] = count(array_unique($d['links'])); $d['links_broken'] = count($broken); $d['links_to_draft'] = $toDraft;
        $d['links_broken_list'] = implode(' ', array_slice($broken, 0, 6));
        $r = []; $cls = 'A_READY_TO_PUBLISH';
        if ($d['spam']) { $cls = 'E_GONE_410'; $r[] = 'spam'; }
        else {
            $f = [];
            if ($d['status'] !== 'draft') $f[] = 'status=' . $d['status'];
            if (!$d['slug_exact']) $f[] = 'slug-mismatch';
            if (!$d['old_date']) $f[] = 'no-old-source';
            elseif (!$d['date_match']) $f[] = 'date-mismatch';
            if ($d['pii_phone'] || $d['pii_mail']) $f[] = 'pii?';
            if ($d['tracker']) $f[] = 'tracker';
            if ($d['words'] < 250) $f[] = 'thin(' . $d['words'] . 'w)';
            if (str_starts_with($d['canonical'], 'OTHER')) $f[] = 'canonical-other';
            if (str_contains($d['robots'], 'noindex')) $f[] = 'noindex-meta';
            $b = [];
            if (!$d['thumb_ok']) $b[] = $d['thumb'] ? 'thumb-file-missing' : 'no-thumb';
            if ($d['img_local_missing']) $b[] = 'inline-local-missing=' . $d['img_local_missing'];
            if ($d['img_ext_dead']) $b[] = 'inline-ext-dead=' . $d['img_ext_dead'];
            $c = [];
            if ($d['links_broken']) $c[] = 'internal-links-broken=' . $d['links_broken'];
            if ($f) { $cls = 'F_MANUAL_REVIEW'; $r = $f; }
            elseif ($b) { $cls = 'B_MEDIA_REPAIR_REQUIRED'; $r = array_merge($b, $c); }
            elseif ($c) { $cls = 'C_SEO_REPAIR_REQUIRED'; $r = $c; }
            if ($cls === 'F_MANUAL_REVIEW') $r = array_merge($r, $b, $c);
        }
        $d['class'] = $cls; $d['reasons'] = implode(',', $r);
    }
    $sum[$d['class']] = ($sum[$d['class']] ?? 0) + 1;
    fwrite($fh, implode("\t", array_map(fn($c) => str_replace(["\t", "\n"], ' ', (string) ($d[$c] ?? '')), $cols)) . "\n");
}
fclose($fh);
ksort($sum);
echo 'rows=' . count($data) . ' ext_imgs=' . count($ext) . ' ext_dead=' . count(array_filter($extRes, fn($v) => !in_array($v[0], [200, 203, 206], true))) . ' internal_paths=' . count($internal) . "\n";
foreach ($sum as $k => $v) echo "$k=$v\n";
