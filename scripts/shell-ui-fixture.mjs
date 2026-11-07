#!/usr/bin/env node
/**
 * Real-WordPress fixture for the React Shell public UI (0.4.7+).
 *
 * Why a fixture and not `vite preview`: since 0.4.7 the contact widget and the
 * theme-page language switcher are rendered by the plugin's PHP (wp_footer),
 * so a static preview of ./dist cannot see them. This boots WordPress
 * Playground (PHP 8.3) with the theme, React Shell, Gcalls Core and the i18n
 * guard mu-plugin mounted from THIS worktree, and seeds exactly what the
 * public-UI audit needs: pretty permalinks, Shell scope = all routes, one
 * category with one post (blog single + category archive) and one ordinary
 * page (theme-rendered page).
 *
 * Usage:
 *   node scripts/shell-ui-fixture.mjs [--port 9847] [--plugin-dir <dir>]
 *     --plugin-dir mounts a different gcalls-react-shell build (e.g. an
 *     unpacked 0.4.4 ZIP for the negative control) instead of the worktree's.
 *
 * Credentials are Playground's defaults for a throwaway local site (admin /
 * password); nothing here touches a real host.
 */
import { spawn } from 'node:child_process'
import { mkdirSync, writeFileSync, existsSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const arg = (n, d) => {
  const a = process.argv.slice(2)
  const h = a.find((x) => x.startsWith(`--${n}=`))
  if (h) return h.slice(n.length + 3)
  const i = a.indexOf(`--${n}`)
  if (i < 0) return d
  if (!a[i + 1] || a[i + 1].startsWith('--')) { console.error(`--${n} needs a value`); process.exit(2) }
  return a[i + 1]
}
const PORT = Number(arg('port', '9847'))
const PLUGIN_DIR = path.resolve(arg('plugin-dir', path.join(ROOT, 'wordpress/wp-content/plugins/gcalls-react-shell')))
const CLI = path.join(ROOT, 'node_modules/@wp-playground/cli/cli.js')
if (!existsSync(CLI)) {
  console.error('Missing @wp-playground/cli — run: npm install --no-save @wp-playground/cli@1.0.29')
  process.exit(2)
}

const scratch = path.join(ROOT, '.fixture', `shell-ui-${PORT}`)
mkdirSync(scratch, { recursive: true })

const seed = `<?php
require '/wordpress/wp-load.php';
global $wp_rewrite;
$wp_rewrite->set_permalink_structure('/%postname%/');
$wp_rewrite->flush_rules(true);
switch_theme('gcalls-theme');
require_once ABSPATH . 'wp-admin/includes/plugin.php';
foreach (array('gcalls-core/gcalls-core.php', 'gcalls-react-shell/gcalls-react-shell.php') as $p) {
  if (file_exists(WP_PLUGIN_DIR . '/' . $p) && !is_plugin_active($p)) { activate_plugin($p); }
}
update_option('gcalls_react_shell_scope', 'all_marketing_routes');
update_option('blogname', 'Gcalls');
$cat = term_exists('Fixture tin tuc', 'category');
if (!$cat) { $cat = wp_insert_term('Fixture tin tuc', 'category', array('slug' => 'fixture-tin-tuc')); }
$cat_id = is_array($cat) ? (int) $cat['term_id'] : (int) $cat;
if (!get_page_by_path('fixture-bai-viet', OBJECT, 'post')) {
  wp_insert_post(array('post_type' => 'post', 'post_status' => 'publish', 'post_name' => 'fixture-bai-viet',
    'post_title' => 'Bài viết fixture', 'post_content' => str_repeat('<p>Nội dung fixture cho bài viết blog.</p>', 30),
    'post_category' => array($cat_id)));
}
if (!get_page_by_path('fixture-trang-theme', OBJECT, 'page')) {
  wp_insert_post(array('post_type' => 'page', 'post_status' => 'publish', 'post_name' => 'fixture-trang-theme',
    'post_title' => 'Trang theme fixture', 'post_content' => str_repeat('<p>Trang do theme render.</p>', 20)));
}
$wp_rewrite->flush_rules(true);
echo "seeded\\n";
`
writeFileSync(path.join(scratch, 'seed.php'), seed)
writeFileSync(
  path.join(scratch, 'blueprint.json'),
  JSON.stringify({
    landingPage: '/',
    preferredVersions: { php: '8.3', wp: 'latest' },
    steps: [{ step: 'runPHP', code: `<?php require '/seed/seed.php';` }],
  }),
)

const m = (src, dst) => ['--mount', `${src}:${dst}`]
const args = [
  CLI, 'server', '--port', String(PORT), '--php', '8.3',
  ...m(path.join(ROOT, 'wordpress/wp-content/themes/gcalls-theme'), '/wordpress/wp-content/themes/gcalls-theme'),
  ...m(path.join(ROOT, 'wordpress/wp-content/plugins/gcalls-core'), '/wordpress/wp-content/plugins/gcalls-core'),
  ...m(PLUGIN_DIR, '/wordpress/wp-content/plugins/gcalls-react-shell'),
  ...m(path.join(ROOT, 'wordpress/wp-content/mu-plugins'), '/wordpress/wp-content/mu-plugins'),
  ...m(scratch, '/seed'),
  '--blueprint', path.join(scratch, 'blueprint.json'),
]
console.log(`fixture: http://127.0.0.1:${PORT}  plugin=${PLUGIN_DIR}`)
const child = spawn(process.execPath, args, { stdio: 'inherit' })
const stop = () => child.kill('SIGTERM')
process.on('SIGINT', stop)
process.on('SIGTERM', stop)
child.on('exit', (code) => process.exit(code ?? 0))
