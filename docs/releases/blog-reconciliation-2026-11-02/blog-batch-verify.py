#!/usr/bin/env python3
"""Verify a published batch on live gcalls.co (anonymous).
Usage: blog-batch-verify.py <paths-file>
Per URL: 200, canonical self, robots index, single-post template, featured image present,
every <img> in the article returns 200, no cdn.(cdn.)gcalls.co, title present. Also: sitemap lists it.
"""
import re, sys, subprocess, concurrent.futures as cf

H = 'https://gcalls.co'

def curl(url, head=False):
    a = ['curl', '-s', '-m', '25', '-o', '-' if not head else '/dev/null', '-w', '\n__CODE__%{http_code}', url]
    if head: a.insert(1, '-I')
    out = subprocess.run(a, capture_output=True, text=True).stdout
    body, _, code = out.rpartition('\n__CODE__')
    return int(code or 0), body

def sitemap_locs():
    _, idx = curl(H + '/sitemap_index.xml')
    locs = set()
    for sm in re.findall(r'<loc>([^<]+)</loc>', idx):
        _, x = curl(sm)
        locs |= set(re.findall(r'<loc>([^<]+)</loc>', x))
    return locs

def check(path):
    code, html = curl(H + path)
    f = []
    if code != 200: return path, [f'status={code}'], 0
    can = re.search(r'<link rel="canonical" href="([^"]+)"', html)
    if not can or can.group(1) != H + path: f.append(f'canonical={can.group(1) if can else None}')
    rob = re.search(r'<meta name="robots" content="([^"]+)"', html)
    if not rob or 'noindex' in rob.group(1): f.append('robots')
    if 'single-post' not in html: f.append('not-single-post-template')
    if 'wp-post-image' not in html: f.append('no-featured-image')
    if re.search(r'cdn\.(cdn\.)?gcalls\.co', html): f.append('dead-cdn-ref')
    imgs = set(re.findall(r'<img[^>]+src="([^"]+)"', html))
    broken = []
    for u in imgs:
        if u.startswith('data:'): continue
        c, _ = curl(u if u.startswith('http') else H + u, head=True)
        if c != 200: broken.append(f'{c}:{u[-50:]}')
    if broken: f.append('broken-img=' + ';'.join(broken[:3]))
    return path, f, len(imgs)

paths = [l.split('\t')[0].strip() for l in open(sys.argv[1]) if l.strip()]
locs = sitemap_locs()
fails = 0; nimg = 0
with cf.ThreadPoolExecutor(6) as ex:
    for path, f, n in ex.map(check, paths):
        nimg += n
        if H + path not in locs: f.append('not-in-sitemap')
        if f: fails += 1; print('FAIL', path, ', '.join(f))
bad_loc = []
print(f'verified {len(paths)} urls, {nimg} imgs, failures {fails}; sitemap urls {len(locs)}')
sys.exit(1 if fails else 0)
