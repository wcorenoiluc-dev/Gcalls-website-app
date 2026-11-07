/*
 * Gcalls React Shell 0.4.7 — progressive enhancement for the server-rendered
 * public UI. Everything this enhances already works as plain links without
 * it; each block is isolated so one failing cannot take the others down.
 */

/* Contact widget: collapse toggle (remembered per session) and hiding the
 * mobile bar while a form field has focus (the on-screen keyboard would
 * otherwise push it over the field). */
( function () {
	'use strict';
	var root = document.querySelector( '[data-gcalls-contact]' );
	if ( ! root ) {
		return;
	}
	var KEY = 'gcalls.contact.collapsed';
	var toggle = root.querySelector( '[data-contact="toggle"]' );

	function setCollapsed( collapsed ) {
		root.setAttribute( 'data-collapsed', collapsed ? 'true' : 'false' );
		if ( toggle ) {
			toggle.setAttribute( 'aria-expanded', collapsed ? 'false' : 'true' );
			toggle.setAttribute( 'aria-label', toggle.getAttribute( collapsed ? 'data-label-expand' : 'data-label-collapse' ) || '' );
		}
	}

	var stored = false;
	try {
		stored = '1' === window.sessionStorage.getItem( KEY );
	} catch ( e ) {}
	setCollapsed( stored );

	if ( toggle ) {
		toggle.hidden = false;
		toggle.addEventListener( 'click', function () {
			var next = 'true' !== root.getAttribute( 'data-collapsed' );
			setCollapsed( next );
			try {
				window.sessionStorage.setItem( KEY, next ? '1' : '0' );
			} catch ( e ) {}
		} );
	}

	var FIELD = 'input:not([type=checkbox]):not([type=radio]):not([type=button]):not([type=submit]), textarea, select, [contenteditable="true"]';
	document.addEventListener( 'focusin', function ( e ) {
		if ( e.target && e.target.matches && e.target.matches( FIELD ) ) {
			root.setAttribute( 'data-typing', 'true' );
		}
	} );
	document.addEventListener( 'focusout', function () {
		root.removeAttribute( 'data-typing' );
	} );
}() );

/* Theme pages: move the switcher into the theme header (#gcalls-header). */
( function () {
	'use strict';
	var lang = document.querySelector( '[data-gcalls-lang-host="theme"]' );
	var inner = document.querySelector( '#gcalls-header .gcalls-header__inner' );
	if ( ! lang || ! inner ) {
		return;
	}
	inner.insertBefore( lang, inner.querySelector( '.gcalls-header__toggle' ) );
	lang.hidden = false;
}() );

/* Theme header fail-safe: the theme shows either its nav (>= 1024px) or its
 * menu toggle. If something hides both, reveal the plugin's fallback menu so
 * the header is never logo-only. Re-checked only when sizes change. */
( function () {
	'use strict';
	var menu = document.querySelector( '[data-gcalls-fallback-menu="theme"]' );
	var inner = document.querySelector( '#gcalls-header .gcalls-header__inner' );
	if ( ! menu || ! inner ) {
		return;
	}
	inner.appendChild( menu );
	var nav = inner.querySelector( '#gcalls-primary-menu' );
	var toggle = inner.querySelector( '.gcalls-header__toggle' );

	function hasBox( el ) {
		if ( ! el ) {
			return false;
		}
		var r = el.getBoundingClientRect();
		var c = window.getComputedStyle( el );
		return r.width >= 1 && r.height >= 1 && 'hidden' !== c.visibility && 0 !== Number( c.opacity );
	}
	function check() {
		// The theme nav is a closed drawer (no box) below 1024px; that is fine
		// as long as its toggle shows.
		var ok = hasBox( toggle ) || ( hasBox( nav ) && window.matchMedia( '(min-width: 1024px)' ).matches );
		menu.hidden = ok;
	}
	check();
	window.addEventListener( 'resize', check );
	if ( 'undefined' !== typeof ResizeObserver ) {
		var ro = new ResizeObserver( check );
		if ( nav ) {
			ro.observe( nav );
		}
		if ( toggle ) {
			ro.observe( toggle );
		}
	}
	window.addEventListener( 'load', check );
}() );

/* Disclosure behaviour for the server-rendered switchers (theme + pre-mount
 * header). The React header's switcher handles itself. */
( function () {
	'use strict';
	var open = [];

	function setup( root ) {
		var trigger = root.querySelector( '[data-gcalls-lang-trigger]' );
		var list = root.querySelector( '[data-gcalls-lang-list]' );
		if ( ! trigger || ! list ) {
			return;
		}
		function set( state ) {
			list.hidden = ! state;
			trigger.setAttribute( 'aria-expanded', state ? 'true' : 'false' );
		}
		trigger.addEventListener( 'click', function () {
			set( list.hidden );
		} );
		Array.prototype.forEach.call( list.querySelectorAll( '[aria-disabled="true"]' ), function ( el ) {
			el.addEventListener( 'click', function ( e ) {
				e.preventDefault();
			} );
		} );
		open.push( { root: root, trigger: trigger, list: list, set: set } );
	}

	Array.prototype.forEach.call(
		document.querySelectorAll( '[data-gcalls-lang][data-gcalls-lang-host="theme"], [data-gcalls-lang][data-gcalls-lang-host="boot"]' ),
		setup
	);
	if ( ! open.length ) {
		return;
	}

	document.addEventListener( 'keydown', function ( e ) {
		if ( 'Escape' !== e.key ) {
			return;
		}
		open.forEach( function ( s ) {
			if ( s.root.isConnected && ! s.list.hidden ) {
				s.set( false );
				s.trigger.focus();
			}
		} );
	} );
	function outside( e ) {
		open.forEach( function ( s ) {
			if ( s.root.isConnected && ! s.list.hidden && ! s.root.contains( e.target ) ) {
				s.set( false );
			}
		} );
	}
	document.addEventListener( 'pointerdown', outside );
	document.addEventListener( 'focusin', outside );
}() );
