/**
 * Mobile navigation toggle.
 *
 * Deliberately dependency-free and tiny. The menu is a plain <ul> that CSS
 * hides below 1024px; this only flips a class and keeps aria-expanded and the
 * button's accessible name in step with it.
 *
 * With JavaScript disabled the menu stays closed, which is why the site's
 * primary links are also repeated in the footer navigation.
 */
( function () {
	'use strict';

	var strings =
		typeof window.gcallsNavStrings === 'object' && window.gcallsNavStrings !== null
			? window.gcallsNavStrings
			: { open: 'Open menu', close: 'Close menu' };

	function setup( toggle ) {
		var nav = document.getElementById( toggle.getAttribute( 'aria-controls' ) );

		if ( ! nav ) {
			return;
		}

		var label = toggle.querySelector( '[data-gcalls-nav-label]' );

		function setState( open ) {
			nav.classList.toggle( 'is-open', open );
			toggle.setAttribute( 'aria-expanded', open ? 'true' : 'false' );

			// Scroll lock. Without it the page behind the panel scrolls under
			// the finger, so closing the menu returns the reader somewhere they
			// did not choose to be.
			document.documentElement.classList.toggle( 'gcalls-nav-open', open );

			if ( label ) {
				label.textContent = open ? strings.close : strings.open;
			}
		}

		function isOpen() {
			return toggle.getAttribute( 'aria-expanded' ) === 'true';
		}

		toggle.addEventListener( 'click', function () {
			setState( ! isOpen() );
		} );

		/**
		 * ESC closes the panel and returns focus to the button.
		 *
		 * Without this the only way out of an open menu on a phone is to find
		 * the toggle again, and for a keyboard user there is no way out at all —
		 * tabbing walks the whole menu and then the page behind it.
		 */
		document.addEventListener( 'keydown', function ( event ) {
			if ( 'Escape' !== event.key || ! isOpen() ) {
				return;
			}

			setState( false );
			toggle.focus();
		} );

		/** A click outside the panel closes it, which is what people expect. */
		document.addEventListener( 'click', function ( event ) {
			if ( ! isOpen() ) {
				return;
			}

			if ( nav.contains( event.target ) || toggle.contains( event.target ) ) {
				return;
			}

			setState( false );
		} );

		/**
		 * The panel closes when the viewport crosses into desktop.
		 *
		 * The CSS shows the desktop bar above 1024px whether or not the panel
		 * class is set, so rotating a phone with the menu open left the site
		 * with both navigations rendered and `aria-expanded="true"` on a button
		 * that was no longer visible.
		 */
		if ( window.matchMedia ) {
			var desktop = window.matchMedia( '(min-width: 1024px)' );
			var onChange = function ( event ) {
				if ( event.matches && isOpen() ) {
					setState( false );
				}
			};

			if ( desktop.addEventListener ) {
				desktop.addEventListener( 'change', onChange );
			} else if ( desktop.addListener ) {
				desktop.addListener( onChange );
			}
		}

		// Escape closes the panel and returns focus to the control that opened
		// it, so keyboard users are not stranded inside a closed menu.
		document.addEventListener( 'keydown', function ( event ) {
			if ( 'Escape' === event.key && toggle.getAttribute( 'aria-expanded' ) === 'true' ) {
				setState( false );
				toggle.focus();
			}
		} );

		// Crossing into the desktop breakpoint hides the panel in CSS. Clearing
		// the class here keeps aria-expanded honest about what is on screen.
		var desktop = window.matchMedia( '(min-width: 1024px)' );

		function onBreakpoint( event ) {
			if ( event.matches ) {
				setState( false );
			}
		}

		if ( typeof desktop.addEventListener === 'function' ) {
			desktop.addEventListener( 'change', onBreakpoint );
		}
	}

	document.querySelectorAll( '[data-gcalls-nav-toggle]' ).forEach( setup );
} )();

/**
 * Blog HUB filter.
 *
 * Shows and hides the hub groups already on the page. It queries nothing,
 * changes no URL and touches no post data — every article is in the document
 * before this runs, and filtering only sets `hidden` on the groups.
 *
 * The bar itself is revealed by CSS only when `.gcalls-js` is on the root, so
 * with scripting off there are no buttons that do nothing and every group is
 * visible. That is why this file may assume the bar means business.
 */
( function () {
	'use strict';

	var bar = document.querySelector( '[data-gcalls-hubfilter]' );

	if ( ! bar ) {
		return;
	}

	var buttons = Array.prototype.slice.call( bar.querySelectorAll( '[data-hub-filter]' ) );
	var groups = Array.prototype.slice.call( document.querySelectorAll( '[data-hub]' ) );
	var status = document.querySelector( '[data-gcalls-hubfilter-status]' );

	if ( ! buttons.length || ! groups.length ) {
		return;
	}

	function apply( value ) {
		var shown = 0;

		groups.forEach( function ( group ) {
			var match = value === 'all' || group.getAttribute( 'data-hub' ) === value;
			group.hidden = ! match;
			if ( match ) {
				shown += 1;
			}
		} );

		buttons.forEach( function ( button ) {
			button.setAttribute(
				'aria-pressed',
				button.getAttribute( 'data-hub-filter' ) === value ? 'true' : 'false'
			);
		} );

		/*
		 * Announced through role="status". Hiding half the page with no spoken
		 * confirmation leaves a screen-reader user with no idea the button did
		 * anything — the change is entirely visual otherwise.
		 */
		if ( status ) {
			var label = 'all' === value
				? ''
				: ( bar.querySelector( '[data-hub-filter="' + value + '"]' ) || {} ).textContent || '';

			status.textContent = 'all' === value
				? 'Đang hiển thị tất cả nhóm chủ đề.'
				: 'Đang lọc theo ' + label.trim().replace( /\s+/g, ' ' ) + '. ' + shown + ' nhóm hiển thị.';
		}
	}

	buttons.forEach( function ( button ) {
		if ( button.disabled ) {
			return;
		}

		button.addEventListener( 'click', function () {
			apply( button.getAttribute( 'data-hub-filter' ) );
		} );
	} );
}() );

/**
 * Mega-menu panels in the primary navigation.
 *
 * Separate IIFE from the drawer toggle above so one failing cannot take the
 * other down. Deliberately not a hover-only menu: a pointer opens it, but the
 * control is a real <button>, so click, Enter and Space all work and the panel
 * is reachable without a mouse.
 *
 * The trap avoided here is hover and click fighting each other — pointer-enter
 * opening a panel that a click then immediately closes. Hover is only wired up
 * where a hover pointer actually exists, and it sets state rather than toggling
 * it.
 */
( function () {
	'use strict';

	var DESKTOP = '(min-width: 1024px)';

	function setup( toggle ) {
		var panel = document.getElementById( toggle.getAttribute( 'aria-controls' ) );

		if ( ! panel ) {
			return null;
		}

		var item = toggle.closest( '.gcalls-nav__item' ) || toggle.parentNode;

		// `pinned` = opened by click/keyboard. A hover-open panel is not pinned,
		// so the click that follows the hover pins it instead of closing it
		// (same contract as the React Shell DesktopNav, 0.3.4).
		var pinned = false;

		function setOpen( open ) {
			if ( ! open ) {
				pinned = false;
			}
			panel.hidden = ! open;
			toggle.setAttribute( 'aria-expanded', open ? 'true' : 'false' );
			if ( item && item.classList ) {
				item.classList.toggle( 'is-open', open );
			}
		}

		setOpen( false );

		toggle.addEventListener( 'click', function () {
			var isOpen = 'true' === toggle.getAttribute( 'aria-expanded' );
			if ( isOpen && pinned ) {
				setOpen( false );
			} else {
				setOpen( true );
				pinned = true;
			}
		} );

		// Hover is an enhancement for pointer users only. `setOpen(true)` rather
		// than a toggle, so moving the mouse never closes what a click opened.
		if ( window.matchMedia && window.matchMedia( '(hover: hover)' ).matches ) {
			item.addEventListener( 'pointerenter', function () {
				if ( window.matchMedia( DESKTOP ).matches ) {
					setOpen( true );
				}
			} );
			item.addEventListener( 'pointerleave', function () {
				if ( window.matchMedia( DESKTOP ).matches && ! pinned ) {
					setOpen( false );
				}
			} );
		}

		// Leaving the group by keyboard closes it; staying inside does not.
		item.addEventListener( 'focusout', function ( event ) {
			if ( ! item.contains( event.relatedTarget ) ) {
				setOpen( false );
			}
		} );

		return { setOpen: setOpen, toggle: toggle };
	}

	var panels = [];

	Array.prototype.forEach.call(
		document.querySelectorAll( '[data-gcalls-menu-toggle]' ),
		function ( toggle ) {
			var made = setup( toggle );
			if ( made ) {
				panels.push( made );
			}
		}
	);

	if ( ! panels.length ) {
		return;
	}

	document.addEventListener( 'keydown', function ( event ) {
		if ( 'Escape' !== event.key ) {
			return;
		}

		panels.forEach( function ( p ) {
			if ( 'true' === p.toggle.getAttribute( 'aria-expanded' ) ) {
				p.setOpen( false );
				p.toggle.focus();
			}
		} );
	} );

	// A click elsewhere closes any open panel.
	document.addEventListener( 'click', function ( event ) {
		panels.forEach( function ( p ) {
			var item = p.toggle.closest( '.gcalls-nav__item' );
			if ( item && ! item.contains( event.target ) ) {
				p.setOpen( false );
			}
		} );
	} );
} )();

/*
 * Header order (0.8.13): mirror the React Shell — menu · VI · CTA.
 * The React Shell plugin injects its language switcher into the header bar,
 * outside <nav>, while the CTA lives inside <nav> (so the mobile panel keeps
 * it). On desktop the switcher is moved into the nav right before the CTA;
 * below 1024px it goes back to the bar, where the mobile layout expects it.
 */
( function () {
	var inner = document.querySelector( '#gcalls-header .gcalls-header__inner' );
	var nav = inner && inner.querySelector( '.gcalls-nav' );
	if ( ! nav || ! window.matchMedia ) {
		return;
	}
	var mq = window.matchMedia( '(min-width: 1024px)' );
	var tablet = window.matchMedia( '(min-width: 768px) and (max-width: 1023.98px)' );
	var ctaBox = nav.querySelector( ':scope > .gcalls-nav__cta' );
	function place() {
		var toggle = inner.querySelector( ':scope > .gcalls-header__toggle' );
		// CTA: in the bar on tablets (Shell shows it from md), else in <nav>.
		if ( ctaBox ) {
			if ( tablet.matches ) {
				if ( ctaBox.parentNode !== inner ) {
					inner.insertBefore( ctaBox, toggle );
				}
			} else if ( ctaBox.parentNode !== nav ) {
				nav.appendChild( ctaBox );
			}
		}
		var lang = inner.querySelector( '[data-gcalls-lang]' );
		if ( ! lang ) {
			return;
		}
		if ( mq.matches && ctaBox ) {
			if ( lang.parentNode !== nav || lang.nextElementSibling !== ctaBox ) {
				nav.insertBefore( lang, ctaBox );
			}
		} else if ( lang.parentNode !== inner || ( ctaBox && ctaBox.parentNode === inner && lang.nextElementSibling !== ctaBox ) ) {
			inner.insertBefore( lang, ctaBox && ctaBox.parentNode === inner ? ctaBox : toggle );
		}
	}
	place();
	if ( mq.addEventListener ) {
		mq.addEventListener( 'change', place );
		tablet.addEventListener( 'change', place );
	}
	// The switcher is injected by another script; catch it whenever it lands.
	new MutationObserver( place ).observe( inner, { childList: true } );
	document.addEventListener( 'DOMContentLoaded', place );
} )();
