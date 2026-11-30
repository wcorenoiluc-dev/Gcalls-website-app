#!/usr/bin/env node
/**
 * Real-WordPress fixture for the Shell ↔ Gcalls CRM form (Shell 0.4.10 / CRM 0.1.0).
 *
 * Boots WordPress Playground (PHP 8.3) with the theme, React Shell, Gcalls Core,
 * Gcalls Measurement, Content Studio and Gcalls CRM mounted from THIS worktree,
 * plus two mu-plugins: the i18n guard (as live) and the CRM test harness
 * (wordpress/tests/crm/gcalls-crm-harness.php), which answers Lark/HubSpot/SMTP
 * itself, so nothing leaves the machine.
 *
 *   node scripts/crm-form-fixture.mjs [--port 9861]
 *
 * Throwaway local site; Playground default credentials; never a real host.
 */
import { spawn } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const a = process.argv.slice(2)
const i = a.indexOf('--port')
const PORT = Number(i >= 0 ? a[i + 1] : '9861')
const CLI = path.join(ROOT, 'node_modules/@wp-playground/cli/cli.js')
if (!existsSync(CLI)) {
  console.error('Missing @wp-playground/cli')
  process.exit(2)
}

const scratch = path.join(ROOT, '.fixture', `crm-form-${PORT}`)
const mu = path.join(scratch, 'mu')
mkdirSync(mu, { recursive: true })
copyFileSync(path.join(ROOT, 'wordpress/wp-content/mu-plugins/gcalls-i18n-guard.php'), path.join(mu, 'gcalls-i18n-guard.php'))
copyFileSync(path.join(ROOT, 'wordpress/tests/crm/gcalls-crm-harness.php'), path.join(mu, 'gcalls-crm-harness.php'))

const seed = `<?php
require '/wordpress/wp-load.php';
global $wp_rewrite;
$wp_rewrite->set_permalink_structure('/%postname%/');
switch_theme('gcalls-theme');
require_once ABSPATH . 'wp-admin/includes/plugin.php';
foreach (array('gcalls-core/gcalls-core.php', 'gcalls-react-shell/gcalls-react-shell.php', 'gcalls-measurement/gcalls-measurement.php', 'gcalls-content-studio/gcalls-content-studio.php', 'gcalls-crm/gcalls-crm.php') as $p) {
  if (file_exists(WP_PLUGIN_DIR . '/' . $p) && !is_plugin_active($p)) { activate_plugin($p); }
}
update_option('gcalls_react_shell_scope', 'all_marketing_routes');
update_option('blogname', 'Gcalls');
if (!get_page_by_path('chinh-sach-bao-mat')) {
  wp_insert_post(array('post_type' => 'page', 'post_status' => 'publish', 'post_name' => 'chinh-sach-bao-mat', 'post_title' => 'TEST privacy placeholder'));
}
$wp_rewrite->flush_rules(true);
echo "seeded\\n";
`
writeFileSync(path.join(scratch, 'seed.php'), seed)
writeFileSync(
  path.join(scratch, 'blueprint.json'),
  JSON.stringify({ landingPage: '/', preferredVersions: { php: '8.3', wp: 'latest' }, steps: [{ step: 'runPHP', code: `<?php require '/seed/seed.php';` }] }),
)

const m = (src, dst) => ['--mount', `${src}:${dst}`]
const P = (x) => path.join(ROOT, 'wordpress/wp-content', x)
const args = [
  CLI, 'server', '--port', String(PORT), '--php', '8.3',
  ...m(P('themes/gcalls-theme'), '/wordpress/wp-content/themes/gcalls-theme'),
  ...['gcalls-core', 'gcalls-react-shell', 'gcalls-measurement', 'gcalls-content-studio', 'gcalls-crm'].flatMap((x) => m(P(`plugins/${x}`), `/wordpress/wp-content/plugins/${x}`)),
  ...m(mu, '/wordpress/wp-content/mu-plugins'),
  ...m(scratch, '/seed'),
  '--blueprint', path.join(scratch, 'blueprint.json'),
]
console.log(`fixture: http://127.0.0.1:${PORT}`)
const child = spawn(process.execPath, args, { stdio: 'inherit' })
const stop = () => child.kill('SIGTERM')
process.on('SIGINT', stop)
process.on('SIGTERM', stop)
child.on('exit', (code) => process.exit(code ?? 0))
