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
	 * Sticky is CSS. Script only measures, and publishes what CSS cannot know.
	 *
	 * The column sticks via `position: sticky` on the inner wrapper, inside an
	 * aside stretched to the article's height — no scroll listener, no fixed
	 * positioning. What script decides is WHICH ANCHOR the column sticks by:
	 *
	 *   fits    → CSS default, pinned by its top under the header.
	 *   is-tall → pinned by its bottom, via a negative `top` equal to
	 *             viewportHeight - BOTTOM_GAP - columnHeight.
	 *
	 * 0.8.7 turned the tall case OFF (`position: static`) and the sidebar
	 * scrolled away for good; a tall column is the common case on a 800px-high
	 * laptop, so that was most readers. The bottom anchor keeps the column with
	 * the reader without ever hiding its last module.
	 *
	 * Measured on resize, not per scroll frame: a ResizeObserver on the column
	 * (its own height) and on the document element (viewport changes).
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

		// Matches the CSS: 20px below the header, 24px above the viewport floor.
		var TOP_GAP = 20;
		var BOTTOM_GAP = 24;

		function clear() {
			aside.classList.remove( 'is-tall' );
			aside.style.removeProperty( '--gcalls-aside-sticky-top' );
		}

		function evaluate() {
			// One column below the breakpoint; CSS already made it static. Same for
			// touch, where the CSS media query wins regardless of the class.
			if ( window.innerWidth < MOBILE_BREAKPOINT ) {
				clear();
				return;
			}

			var headerOffset = parseInt(
				getComputedStyle( document.documentElement ).getPropertyValue( '--gcalls-header-offset' ),
				10
			) || 0;

			// `offsetHeight` and not `scrollHeight`: the column never scrolls
			// internally, and scrollHeight ignores the wrapper's own border box.
			var columnHeight = inner.getBoundingClientRect().height || inner.offsetHeight;
			var available = window.innerHeight - headerOffset - TOP_GAP - BOTTOM_GAP;

			if ( columnHeight <= available ) {
				clear();
				return;
			}

			/*
			 * Bottom anchor. Negative by construction here (columnHeight is larger
			 * than the space available), which is what makes the column scroll with
			 * the article until its END reaches the viewport floor and stick there.
			 */
			var bottomAnchor = Math.round( window.innerHeight - BOTTOM_GAP - columnHeight );

			aside.classList.add( 'is-tall' );
			aside.style.setProperty( '--gcalls-aside-sticky-top', bottomAnchor + 'px' );
		}

		evaluate();

		if ( window.ResizeObserver ) {
			/*
			 * One observer, two targets: the column (content or font load changes
			 * its height) and the document element (viewport resize, including the
			 * mobile URL bar). Callbacks are coalesced into an animation frame so a
			 * resize drag cannot write a style per observation — and because writing
			 * a custom property inside the callback would otherwise risk re-entering
			 * the observer.
			 */
			var frame = 0;
			var observer = new window.ResizeObserver( function () {
				if ( frame ) {
					return;
				}
				frame = window.requestAnimationFrame( function () {
					frame = 0;
					evaluate();
				} );
			} );

			observer.observe( inner );
			observer.observe( document.documentElement );

			// Nothing here outlives the page, but a listener that cannot be removed
			// is a habit worth not forming.
			window.addEventListener( 'pagehide', function () {
				if ( frame ) {
					window.cancelAnimationFrame( frame );
				}
				observer.disconnect();
			}, { once: true } );
		}

		// Fallback for the no-ResizeObserver case, and belt-and-braces for
		// viewport changes that do not resize the documentElement box.
		window.addEventListener( 'resize', evaluate, { passive: true } );
	}

	function init() {
		publishHeaderOffset();
		// Registered BEFORE the sidebar's own resize handler: the sticky anchor
		// is derived from `--gcalls-header-offset`, so the offset has to be
		// republished first or the first frame after a resize uses a stale one.
		window.addEventListener( 'resize', publishHeaderOffset, { passive: true } );
		setupToc();
		setupStickyAside();
	}

	if ( 'loading' === document.readyState ) {
		document.addEventListener( 'DOMContentLoaded', init );
	} else {
		init();
	}
} )();
