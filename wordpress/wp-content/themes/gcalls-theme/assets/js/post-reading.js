/**
 * Single-post reading behaviours: the collapsible table of contents, the
 * sticky-sidebar guard, and the header offset anchors scroll to.
 *
 * Dependency-free and defensive: every behaviour here is an ENHANCEMENT. With
 * JavaScript unavailable the <noscript> rule in the TOC markup leaves the panel
 * open, the sidebar simply does not stick, and anchors still work — they just
 * use the CSS fallback offset.
 */
( function () {
	'use strict';

	var MOBILE_BREAKPOINT = 1100;

	/**
	 * Publish the real sticky-header height as a CSS variable.
	 *
	 * `scroll-margin-top` on headings and the sticky sidebar's `top` both need
	 * it. It is measured rather than hardcoded because the header's height
	 * changes with the admin bar and with the viewport.
	 */
	function publishHeaderOffset() {
		var header = document.getElementById( 'gcalls-header' );
		var offset = header ? Math.round( header.getBoundingClientRect().height ) : 0;
		var adminBar = document.getElementById( 'wpadminbar' );

		if ( adminBar ) {
			offset += Math.round( adminBar.getBoundingClientRect().height );
		}

		if ( offset > 0 ) {
			document.documentElement.style.setProperty( '--gcalls-header-offset', offset + 'px' );
		}
	}

	/** The collapsible contents list. */
	function setupToc() {
		var toggle = document.querySelector( '[data-gcalls-toc-toggle]' );

		if ( ! toggle ) {
			return;
		}

		var panel = document.getElementById( toggle.getAttribute( 'aria-controls' ) );

		if ( ! panel ) {
			// Never leave a control that claims to operate something it cannot.
			toggle.setAttribute( 'hidden', 'hidden' );
			return;
		}

		var state = toggle.querySelector( '[data-gcalls-toc-state]' );

		function setOpen( open ) {
			panel.hidden = ! open;
			toggle.setAttribute( 'aria-expanded', open ? 'true' : 'false' );

			if ( state ) {
				state.textContent = open ? 'Thu gọn mục lục' : 'Mở mục lục';
			}
		}

		// Collapsed on every load. Deliberately not persisted: a reader who
		// opened it on one article should not find it open on the next.
		setOpen( false );

		// A real <button>, so Enter and Space arrive as click events and no
		// keydown handling is needed to satisfy them.
		toggle.addEventListener( 'click', function () {
			setOpen( 'true' !== toggle.getAttribute( 'aria-expanded' ) );
		} );

		// On narrow screens the list sits between the reader and the article,
		// so choosing an entry collapses it again.
		panel.addEventListener( 'click', function ( event ) {
			var link = event.target.closest( 'a[href^="#"]' );

			if ( link && window.innerWidth < MOBILE_BREAKPOINT ) {
				setOpen( false );
			}
		} );
	}

	/**
	 * Sticky is CSS. This only handles the one case CSS cannot decide.
	 *
	 * The column sticks via `position: sticky` on the inner wrapper, inside an
	 * aside stretched to the article's height — no scroll listener, no fixed
	 * positioning, no measured offsets. The single thing script decides is
	 * whether the column is TALLER THAN THE VIEWPORT, in which case sticking
	 * would pin its top and leave the last module permanently out of reach.
	 * There it is switched off and the column simply scrolls with the article.
	 *
	 * Measured once per resize, not per scroll frame.
	 */
	function setupStickyAside() {
		var aside = document.querySelector( '.gcalls-post-aside' );

		if ( ! aside ) {
			return;
		}

		var inner = aside.querySelector( '.gcalls-post-aside__inner' );

		if ( ! inner ) {
			return;
		}

		function evaluate() {
			if ( window.innerWidth < MOBILE_BREAKPOINT ) {
				// One column below the breakpoint; CSS already made it static.
				aside.classList.remove( 'is-too-tall' );
				return;
			}

			var headerOffset = parseInt(
				getComputedStyle( document.documentElement ).getPropertyValue( '--gcalls-header-offset' ),
				10
			) || 0;
			/*
			 * Reserve the sticky `top` offset (20px) plus a little clearance, so
			 * the bottom of the column is not flush against the viewport edge.
			 * Reserving more than that needlessly disabled sticking on a 900px
			 * laptop, where the column measures 806px.
			 */
			var available = window.innerHeight - headerOffset - 24;

			aside.classList.toggle( 'is-too-tall', inner.scrollHeight > available );
		}

		evaluate();

		if ( window.ResizeObserver ) {
			new window.ResizeObserver( evaluate ).observe( inner );
		}

		window.addEventListener( 'resize', evaluate );
	}

	function init() {
		publishHeaderOffset();
		setupToc();
		setupStickyAside();
		window.addEventListener( 'resize', publishHeaderOffset );
	}

	if ( 'loading' === document.readyState ) {
		document.addEventListener( 'DOMContentLoaded', init );
	} else {
		init();
	}
} )();
