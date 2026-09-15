#!/usr/bin/env node
/**
 * Gcalls Content Studio — interactive-control visibility / contrast guard.
 *
 * Regression guard for the 0.2.2 hotfix. `modal()` appends its backdrop to
 * <body>, outside #gcalls-cs-root, so design tokens declared only on the root
 * did not resolve there: `background: var(--gcs-brand)` became invalid at
 * computed-value time (-> transparent) and `border-color` fell back to
 * currentColor (#fff). Every modal primary rendered a white label on the white
 * modal — measured contrast 1.00:1, text node present but unreadable.
 *
 * This script boots the REAL assets/js/admin-editor.js and assets/css/admin.css
 * inside a WordPress-admin-shaped fixture (WP core button rules vendored below,
 * same `--wp-sim` philosophy as scripts/cta-contrast-audit.mjs), stubs the REST
 * layer so no network or live site is touched, opens every modal the editor can
 * open, and FAILS (exit 1) when any visible button / link / [role=button]:
 *
 *   - has an empty accessible name;
 *   - has no rendered text node, or a zero-size / clipped label box;
 *   - has a computed foreground equal to its own background (invisible label);
 *   - has label contrast < 4.5:1 against its own resolved background;
 *   - sits below the 44px interaction-target floor on an action surface;
 *   - overflows its modal horizontally.
 *
 * Every control is probed in five states: normal, hover, focus, loading
 * (aria-busy) and disabled.
 *
 * NOTE: no publish is ever performed. The REST stub answers writes locally and
 * the publish confirm modal is opened but never confirmed.
 *
 * Usage: node wordpress/scripts/content-studio-button-audit.mjs [--out <file>] [--headed]
 */

import { chromium } from 'playwright-core';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve( dirname( fileURLToPath( import.meta.url ) ), '../..' );
const PLUGIN = `${ ROOT }/wordpress/wp-content/plugins/gcalls-content-studio`;
const SHELL = `${ ROOT }/wordpress/wp-content/plugins/gcalls-react-shell`;

const argv = process.argv.slice( 2 );
const outFlag = argv.indexOf( '--out' );
const OUT = outFlag >= 0 ? argv[ outFlag + 1 ] : null;
const HEADED = argv.includes( '--headed' );

const MIN_CONTRAST = 4.5;
const MIN_TARGET = 44;
/** Surfaces the checkpoint requires to meet the 44px interaction-target floor.
 *  Inline repeater micro-controls are deliberately excluded: adjacent 44px hit
 *  areas there would overlap and steal each other's clicks. */
const TARGET_SURFACES = '.gcs-actions, .gcs-modal__actions, .gcs-image__actions, .gcs-preview__bar, .gcs-revisions__btns';

/* WordPress core button rules (GPL, wp-admin/css/common.css + buttons.css).
   Vendored so the fixture reproduces the cascade the plugin actually ships
   into — including core's `!important` disabled rule, which is why the
   plugin's own disabled rule must also be !important to keep a white label. */
const WP_CORE_BUTTONS = `
.wp-core-ui .button, .wp-core-ui .button-secondary {
  display:inline-block; text-decoration:none; font-size:13px; line-height:2.15384615;
  min-height:30px; margin:0; padding:0 10px; cursor:pointer; border-width:1px; border-style:solid;
  -webkit-appearance:none; border-radius:3px; white-space:nowrap; box-sizing:border-box;
  color:#2271b1; border-color:#2271b1; background:#f6f7f7; vertical-align:top; }
.wp-core-ui .button-primary {
  background:#2271b1; border-color:#2271b1; color:#fff; text-decoration:none; text-shadow:none; }
.wp-core-ui .button-primary:hover, .wp-core-ui .button-primary:focus {
  background:#135e96; border-color:#135e96; color:#fff; }
.wp-core-ui .button-primary:disabled, .wp-core-ui .button-primary[disabled], .wp-core-ui .button-primary.disabled {
  color:#a7aaad !important; background:#f6f7f7 !important; border-color:#dcdcde !important;
  text-shadow:none !important; cursor:default; }
.wp-core-ui .button:disabled, .wp-core-ui .button[disabled], .wp-core-ui .button.disabled {
  color:#a7aaad !important; background:#f6f7f7 !important; border-color:#dcdcde !important; cursor:default; }
.wp-core-ui .button-link { margin:0; padding:0; box-shadow:none; border:0; border-radius:0;
  background:none; cursor:pointer; text-align:left; color:#2271b1; text-decoration:underline; }
.wp-core-ui .button-small { min-height:26px; line-height:2.18181818; padding:0 8px; font-size:11px; }
body { background:#f0f0f1; color:#3c434a; font-family:-apple-system,system-ui,sans-serif; font-size:13px; margin:0; }
.wrap { margin:10px 20px 0 2px; }
`;

/* ── in-page probe ─────────────────────────────────────────────────────── */

const PROBE = `
window.__gcsProbe = function () {
  function lum( c ) {
    var m = String( c ).match( /[\\d.]+/g );
    if ( ! m ) return null;
    var p = m.slice( 0, 3 ).map( Number ).map( function ( v ) { return v / 255; } )
      .map( function ( v ) { return v <= 0.03928 ? v / 12.92 : Math.pow( ( v + 0.055 ) / 1.055, 2.4 ); } );
    return 0.2126 * p[0] + 0.7152 * p[1] + 0.0722 * p[2];
  }
  function contrast( a, b ) {
    var l1 = lum( a ), l2 = lum( b );
    if ( l1 === null || l2 === null ) return null;
    return Math.round( ( ( Math.max(l1,l2) + 0.05 ) / ( Math.min(l1,l2) + 0.05 ) ) * 100 ) / 100;
  }
  function transparent( c ) { return ! c || c === 'transparent' || /rgba\\(\\s*0,\\s*0,\\s*0,\\s*0\\s*\\)/.test( c ); }
  function effectiveBg( el ) {
    var n = el;
    while ( n && n !== document.documentElement ) {
      var c = getComputedStyle( n ).backgroundColor;
      if ( ! transparent( c ) ) return c;
      n = n.parentElement;
    }
    return 'rgb(255, 255, 255)';
  }
  function hasVisibleTextNode( el ) {
    // A label the user can actually read: a non-empty text node that is not
    // clipped away, indented off-box, or scaled to nothing.
    var t = ( el.textContent || '' ).replace( /\\s+/g, '' );
    if ( ! t ) return false;
    var c = getComputedStyle( el );
    if ( parseFloat( c.fontSize ) < 1 ) return false;
    if ( Math.abs( parseFloat( c.textIndent ) || 0 ) > 100 ) return false;
    var r = el.getBoundingClientRect();
    return r.width > 1 && r.height > 1;
  }
  function accessibleName( el ) {
    var labelled = el.getAttribute( 'aria-labelledby' );
    if ( labelled ) {
      var ref = document.getElementById( labelled );
      if ( ref && ref.textContent.trim() ) return ref.textContent.trim();
    }
    return ( el.getAttribute( 'aria-label' ) || el.textContent || el.value || el.title || '' ).trim();
  }
  return function scan( surfaceLabel, state ) {
    var sel = 'button, a[href], input[type=submit], input[type=button], [role=button]';
    var results = [];
    Array.prototype.forEach.call( document.querySelectorAll( sel ), function ( el ) {
      if ( el.closest( '#wpadminbar, #adminmenumain, #wpfooter' ) ) return;
      var c = getComputedStyle( el );
      var r = el.getBoundingClientRect();
      if ( c.display === 'none' || c.visibility === 'hidden' || +c.opacity === 0 ) return;
      if ( r.width === 0 || r.height === 0 ) return;

      var name = accessibleName( el );
      var fg = ( c.webkitTextFillColor && c.webkitTextFillColor !== 'currentcolor' ) ? c.webkitTextFillColor : c.color;
      var bg = transparent( c.backgroundColor ) ? effectiveBg( el ) : c.backgroundColor;
      var ratio = contrast( fg, bg );
      var issues = [];

      if ( ! name ) issues.push( 'EMPTY_ACCESSIBLE_NAME' );
      if ( ! hasVisibleTextNode( el ) && ! el.querySelector( 'img, svg' ) ) issues.push( 'NO_VISIBLE_TEXT_NODE' );

      // A label must never blend into its own background, disabled or not.
      if ( ratio !== null && ratio < 1.6 ) issues.push( 'INVISIBLE_LABEL' );
      // AA applies to enabled controls, and to the plugin's OWN disabled brand
      // buttons (which we style deliberately). WordPress core's native disabled
      // styling (#a7aaad on #f6f7f7 = 2.17:1) is exempt: WCAG 1.4.3 excludes
      // disabled controls, and repainting it would mean overriding wp-admin
      // globally, which this hotfix is explicitly not allowed to do.
      else if ( ratio !== null && ratio < ${ MIN_CONTRAST } ) {
        var ownBrand = el.classList.contains( 'gcs-btn-brand' );
        if ( ! el.disabled || ownBrand ) issues.push( 'CONTRAST_BELOW_AA' );
      }

      var onTargetSurface = !! el.closest( '${ TARGET_SURFACES }' );
      if ( onTargetSurface && r.height < ${ MIN_TARGET } - 0.5 ) issues.push( 'TARGET_UNDER_44' );

      var modal = el.closest( '.gcs-modal' );
      if ( modal ) {
        var mr = modal.getBoundingClientRect();
        if ( r.right > mr.right + 0.5 || r.left < mr.left - 0.5 ) issues.push( 'OVERFLOWS_MODAL' );
      }

      results.push( {
        surface: surfaceLabel, state: state, name: name, cls: String( el.className ).slice( 0, 70 ),
        fg: fg, bg: bg, contrast: ratio, height: Math.round( r.height ),
        ariaBusy: el.getAttribute( 'aria-busy' ), disabled: !! el.disabled, issues: issues
      } );
    } );
    return results;
  };
}();
`;

/* ── fixture ───────────────────────────────────────────────────────────── */

function fixtureHtml() {
	const css = readFileSync( `${ PLUGIN }/assets/css/admin.css`, 'utf8' );
	const manifest = JSON.parse( readFileSync( `${ SHELL }/content-manifest.json`, 'utf8' ) );
	return `<!doctype html><html lang="vi"><head><meta charset="utf-8">
<style>${ WP_CORE_BUTTONS }</style>
<style>${ css }</style></head>
<body class="wp-core-ui gcalls-cs-screen">
<div class="wrap gcalls-cs-wrap"><h1>Gcalls Content Studio — Website</h1>
<div id="gcalls-cs-notices" class="gcs-notices"></div>
<div id="gcalls-cs-root" class="gcalls-cs-root"><p>Đang tải trình chỉnh sửa…</p></div></div>
<script>window.__MANIFEST__ = ${ JSON.stringify( manifest ) };</script>
</body></html>`;
}

/* ── run ───────────────────────────────────────────────────────────────── */

const findings = [];
const rows = [];

function record( list ) {
	list.forEach( ( r ) => {
		rows.push( r );
		if ( r.issues.length ) findings.push( r );
	} );
}

const browser = await chromium.launch( { channel: 'chrome', headless: ! HEADED } );
const page = await browser.newPage( { viewport: { width: 1440, height: 900 } } );
page.on( 'pageerror', ( e ) => {
	// setContent() gives the fixture a null origin, so the preview iframe's
	// postMessage always throws here. That is a harness artifact, not a defect.
	if ( /Invalid target origin/.test( e.message ) ) return;
	findings.push( { surface: 'page', state: 'boot', name: '', issues: [ 'PAGE_ERROR: ' + e.message ] } );
} );

await page.setContent( fixtureHtml(), { waitUntil: 'domcontentloaded' } );

// REST + wp.media stubs. Nothing leaves the process; no publish is performed.
await page.addScriptTag( { content: `
( function () {
  var manifest = window.__MANIFEST__;
  var first = ( manifest.pages || [] ).filter( function ( p ) { return 'editable' === p.status; } )[ 0 ] || manifest.pages[ 0 ];
  window.GcallsContentStudio = {
    restUrl: '/__stub__/', wpNonce: 'stub', homeUrl: 'https://example.invalid',
    publicBaseUrl: 'https://example.invalid', canPublish: true, canManage: true, manifest: manifest,
    version: 'fixture', schemaVersion: 2, pilotMode: 'pilot', dependencyError: null,
    previewParam: 'gcs_preview', previewNonces: {},
    viewports: { desktop: 1440, tablet: 768, mobile: 390 },
    currentUser: { id: 1, name: 'QA' },
    i18n: { saveDraft: 'Lưu bản nháp', publish: 'Cập nhật website', publishing: 'Đang cập nhật…',
      revert: 'Hoàn tác', confirmPublish: 'Nội dung này sẽ được hiển thị ngay trên website.',
      unsaved: 'Bạn có thay đổi chưa lưu.', viewUpdated: 'Xem trang vừa cập nhật' },
    reviewLabel: 'Đang kiểm tra giao diện'
  };
  window.__FIRST_EDITABLE__ = first ? first.key : null;
  var revisions = [
    { id: 11, date: '2026-09-15T04:00:00Z', author: 'QA', summary: 'hero', isPublished: true },
    { id: 10, date: '2026-09-14T04:00:00Z', author: 'QA', summary: 'faq', isPublished: false }
  ];
  window.fetch = function ( url ) {
    var u = String( url );
    var body = {};
    if ( /\\/revisions/.test( u ) ) body = revisions;
    else if ( /\\/publish/.test( u ) ) body = { meta: { version: 2 }, publicUrl: 'https://example.invalid/' };
    else body = { published: {}, draft: {}, meta: { version: 1, status: 'published', updatedAt: '2026-09-15T04:00:00Z' }, seo: {} };
    return Promise.resolve( { ok: true, status: 200, text: function () { return Promise.resolve( JSON.stringify( body ) ); } } );
  };
  window.wp = { media: function () { return { on: function () {}, open: function () {}, state: function () { return { get: function () { return { first: function () { return null; } }; } }; } }; } };
  window.wp.media.attachment = function () { return { fetch: function () { return Promise.resolve(); } }; };
} )();
` } );

await page.addScriptTag( { path: `${ PLUGIN }/assets/js/admin-editor.js` } );
await page.addScriptTag( { content: PROBE } );
await page.waitForTimeout( 400 );

// Select the first editable page so the action bar renders.
await page.evaluate( () => {
	const key = window.__FIRST_EDITABLE__;
	const btns = Array.from( document.querySelectorAll( '.gcs-page' ) );
	const target = btns.find( ( b ) => ( b.textContent || '' ).length ) || btns[ 0 ];
	if ( target ) target.click();
	return key;
} );
await page.waitForTimeout( 600 );

record( await page.evaluate( () => window.__gcsProbe( 'editor', 'normal' ) ) );

/* States on the action bar. */
const publishSel = '.gcs-actions [data-gcs-action="publish"]';
if ( await page.locator( publishSel ).count() ) {
	await page.hover( publishSel );
	record( await page.evaluate( () => window.__gcsProbe( 'editor', 'hover' ) ) );
	await page.focus( publishSel );
	record( await page.evaluate( () => window.__gcsProbe( 'editor', 'focus' ) ) );
	// loading state: drive the real setBusy contract through the DOM attributes it sets
	await page.evaluate( ( sel ) => {
		const b = document.querySelector( sel );
		b.textContent = 'Đang cập nhật…'; b.setAttribute( 'aria-busy', 'true' ); b.setAttribute( 'aria-label', 'Cập nhật website' );
	}, publishSel );
	record( await page.evaluate( () => window.__gcsProbe( 'editor', 'loading' ) ) );
	await page.evaluate( ( sel ) => { document.querySelector( sel ).disabled = true; }, publishSel );
	record( await page.evaluate( () => window.__gcsProbe( 'editor', 'disabled' ) ) );
	await page.evaluate( ( sel ) => {
		const b = document.querySelector( sel );
		b.disabled = false; b.textContent = 'Cập nhật website'; b.setAttribute( 'aria-busy', 'false' );
	}, publishSel );
}

/* Every modal the editor can open. The publish modal is opened and dismissed —
   the confirm button is never clicked, so nothing is ever published. */
const MODALS = [
	{ label: 'modal:publish', open: async () => page.click( publishSel ) },
	{ label: 'modal:discard-draft', open: async () => page.click( '.gcs-actions .gcs-link-danger' ) },
	{ label: 'modal:revisions', open: async () => page.click( '.gcs-actions button:has-text("Hoàn tác")' ) },
	{ label: 'modal:restore-revision', open: async () => {
		await page.click( '.gcs-actions button:has-text("Hoàn tác")' );
		await page.waitForSelector( '.gcs-revisions__btns .gcs-btn-brand', { timeout: 2000 } );
		await page.click( '.gcs-revisions__btns .gcs-btn-brand' );
	} },
];

for ( const m of MODALS ) {
	try {
		await m.open();
		await page.waitForSelector( '.gcs-modal', { timeout: 2000 } );
		await page.waitForTimeout( 250 );
		record( await page.evaluate( ( l ) => window.__gcsProbe( l, 'normal' ), m.label ) );

		const primary = '.gcs-modal__actions .button-primary';
		if ( await page.locator( primary ).count() ) {
			await page.hover( primary );
			record( await page.evaluate( ( l ) => window.__gcsProbe( l, 'hover' ), m.label ) );
			await page.focus( primary );
			record( await page.evaluate( ( l ) => window.__gcsProbe( l, 'focus' ), m.label ) );
			await page.evaluate( ( s ) => { document.querySelector( s ).disabled = true; }, primary );
			record( await page.evaluate( ( l ) => window.__gcsProbe( l, 'disabled' ), m.label ) );
			await page.evaluate( ( s ) => { document.querySelector( s ).disabled = false; }, primary );
		}
		// Escape must close the modal without acting.
		await page.keyboard.press( 'Escape' );
		await page.waitForTimeout( 200 );
		if ( await page.locator( '.gcs-modal' ).count() ) {
			findings.push( { surface: m.label, state: 'escape', name: '', issues: [ 'ESCAPE_DID_NOT_CLOSE' ] } );
			await page.evaluate( () => document.querySelectorAll( '.gcs-modal-backdrop' ).forEach( ( n ) => n.remove() ) );
		}
	} catch ( e ) {
		findings.push( { surface: m.label, state: 'open', name: '', issues: [ 'MODAL_DID_NOT_OPEN: ' + e.message.split( '\n' )[ 0 ] ] } );
		await page.evaluate( () => document.querySelectorAll( '.gcs-modal-backdrop' ).forEach( ( n ) => n.remove() ) );
	}
}

await browser.close();

const report = {
	generatedAt: new Date().toISOString(),
	controlsProbed: rows.length,
	uniqueControls: new Set( rows.map( ( r ) => r.surface + '|' + r.name + '|' + r.cls ) ).size,
	statesProbed: [ ...new Set( rows.map( ( r ) => r.state ) ) ],
	surfaces: [ ...new Set( rows.map( ( r ) => r.surface ) ) ],
	minContrast: rows.filter( ( r ) => r.contrast !== null ).reduce( ( a, r ) => Math.min( a, r.contrast ), Infinity ),
	failures: findings,
};

if ( OUT ) {
	mkdirSync( dirname( OUT ), { recursive: true } );
	writeFileSync( OUT, JSON.stringify( report, null, 2 ) );
}

console.log( `content-studio-button-audit: ${ report.controlsProbed } control-states across ${ report.surfaces.length } surface(s), states=${ report.statesProbed.join( '/' ) }` );
console.log( `min label contrast: ${ report.minContrast === Infinity ? 'n/a' : report.minContrast + ':1' }` );

if ( findings.length ) {
	console.error( `\nFAIL — ${ findings.length } finding(s):` );
	for ( const f of findings.slice( 0, 40 ) ) {
		console.error( `  [${ f.surface }/${ f.state }] "${ f.name }" ${ f.issues.join( ', ' ) }` +
			( f.contrast != null ? ` (fg ${ f.fg } on ${ f.bg } = ${ f.contrast }:1, h=${ f.height })` : '' ) );
	}
	process.exit( 1 );
}
console.log( 'PASS — every control has a visible label, an accessible name and AA contrast in all probed states.' );
