/**
 * Gcalls Content Studio 0.2.9 — Website editor screen.
 *
 * Plain browser JS, no build step. Implements docs/content-studio/CONTRACT-0.2.0.md
 * §5 (REST) and §7 (admin). One `state` object; small functions; no native
 * alert()/confirm() — every dialog is an in-page modal.
 *
 * Layout: [page list] [sections + fields / SEO tab] [preview iframe].
 */
( function () {
	'use strict';

	var cfg = window.GcallsContentStudio;
	var root = document.getElementById( 'gcalls-cs-root' );
	if ( ! cfg || ! root || ! cfg.manifest || ! Array.isArray( cfg.manifest.pages ) ) {
		return;
	}

	var PREVIEW_DEBOUNCE_MS = 200;
	var TEXTAREA_ROWS = 4;
	/* Contract §4. Bumped only when the message shape changes incompatibly. */
	var PROTOCOL_VERSION = 1;
	/*
	 * How long a preview may stay on "Đang tải…" before it is called a failure.
	 *
	 * 12s rather than 20s: every route on this install settles in well under two
	 * seconds, so anything still silent at twelve is not slow, it is broken, and
	 * eight further seconds of a spinner only delays the reader finding out.
	 */
	var PREVIEW_TIMEOUT_MS = 12000;

	/* ───────────────────────── state ───────────────────────── */

	var state = {
		pages: cfg.manifest.pages.slice().sort( function ( a, b ) { return a.order - b.order; } ),
		listMeta: {},            // route -> meta from GET /content
		route: null,             // current page key
		page: null,              // current page manifest object
		section: null,           // selected section key
		tab: 'content',          // 'content' | 'seo'
		values: {},              // section -> fields (working copy)
		published: {},           // section -> fields (server published)
		draft: {},               // section -> fields (server draft)
		version: 0,              // optimistic lock base
		meta: null,
		seo: null,
		seoDirty: false,
		dirty: {},               // section -> true when unsaved
		touched: {},             // section -> { key: true } the editor actually changed (see draftPayload)
		errors: {},              // section -> { field: message }
		viewport: 'desktop',
		zoom: 'fit',            // 'fit' | 0.5 | 0.75 | 1
		fullscreen: false,
		previewRevision: null,
		previewTimer: null,
		previewReady: false,
		/* Polls the preview document until it renders or the deadline passes. */
		previewFallbackTimer: null,
		frameInstanceId: null,
		desiredSrc: null,
		previewRoute: null,
		previewTimeout: null,
		previewState: 'idle',   // 'idle' | 'loading' | 'ready' | 'error' | 'review'
		/*
		 * B2/B3 — WHICH ROUTE THE DATA BELOW ACTUALLY DESCRIBES.
		 *
		 * `route` is what the reader has SELECTED; `stateRoute` is what
		 * `values`/`published`/`draft`/`seo`/`version`/`meta` were loaded for.
		 * They differ for exactly as long as a load is in flight, and that gap
		 * is the bug: every editable page opens on a section called `hero`, and
		 * all nine of them share that key, so a response arriving late used to
		 * drop its own hero content into the page now on screen. Measured on
		 * 7 of 9 route pairs (wordpress/scripts/content-studio-race-probe.mjs).
		 */
		stateRoute: null,
		/*
		 * Monotonic, and NOT replaceable by the AbortController alone: aborting
		 * rejects the fetch, but a response that already resolved is sitting in
		 * the microtask queue where no abort can reach it. The id is what makes
		 * the write conditional; the controller is what stops the transfer.
		 */
		requestId: 0,
		loadController: null,
		search: '',
		busy: false,
	};

	function isDirty() {
		return Object.keys( state.dirty ).length > 0 || state.seoDirty;
	}

	/* ───────────────────────── helpers ───────────────────────── */

	function h( tag, attrs, children ) {
		var node = document.createElement( tag );
		attrs = attrs || {};
		Object.keys( attrs ).forEach( function ( k ) {
			var v = attrs[ k ];
			if ( v === null || v === undefined || v === false ) {
				return;
			}
			if ( 'class' === k ) {
				node.className = v;
			} else if ( 'text' === k ) {
				node.textContent = v;
			} else if ( 'html' === k ) {
				node.innerHTML = v;
			} else if ( 0 === k.indexOf( 'on' ) && 'function' === typeof v ) {
				node.addEventListener( k.slice( 2 ).toLowerCase(), v );
			} else if ( 'dataset' === k ) {
				Object.keys( v ).forEach( function ( d ) { node.dataset[ d ] = v[ d ]; } );
			} else if ( true === v ) {
				node.setAttribute( k, '' );
			} else {
				node.setAttribute( k, v );
			}
		} );
		( children || [] ).forEach( function ( c ) {
			if ( c === null || c === undefined || c === false ) {
				return;
			}
			node.appendChild( 'string' === typeof c ? document.createTextNode( c ) : c );
		} );
		return node;
	}

	function clear( node ) {
		while ( node.firstChild ) {
			node.removeChild( node.firstChild );
		}
	}

	var uidCounter = 0;
	function uid( prefix ) {
		uidCounter += 1;
		return 'gcs-' + prefix + '-' + uidCounter;
	}

	function clone( v ) {
		return JSON.parse( JSON.stringify( v === undefined ? null : v ) );
	}

	function formatDate( iso ) {
		if ( ! iso ) {
			return '—';
		}
		var d = new Date( iso );
		return isNaN( d.getTime() ) ? String( iso ) : d.toLocaleString();
	}

	function pageUrl( page ) {
		var base = cfg.publicBaseUrl || cfg.homeUrl || '/';
		return base.replace( /\/$/, '' ) + page.path;
	}

	function isEditable( page ) {
		return 'editable' === page.status;
	}

	function i18n( key, fallback ) {
		return ( cfg.i18n && cfg.i18n[ key ] ) || fallback;
	}

	/* ───────────────────────── REST ───────────────────────── */

	function api( path, options ) {
		options = options || {};
		var init = {
			method: options.method || 'GET',
			credentials: 'same-origin',
			headers: { 'X-WP-Nonce': cfg.wpNonce, Accept: 'application/json' },
		};
		if ( options.signal ) {
			init.signal = options.signal;
		}
		if ( options.body !== undefined ) {
			init.headers[ 'Content-Type' ] = 'application/json';
			init.body = JSON.stringify( options.body );
		}
		return fetch( cfg.restUrl.replace( /\/$/, '' ) + '/' + path.replace( /^\//, '' ), init )
			.catch( function ( cause ) {
				// An abort is this screen cancelling its own request, not a
				// network fault, and must never surface as "check your network".
				if ( cause && 'AbortError' === cause.name ) {
					var abort = new Error( 'aborted' );
					abort.aborted = true;
					throw abort;
				}
				var err = new Error( 'Không kết nối được máy chủ. Kiểm tra mạng rồi thử lại.' );
				err.network = true;
				throw err;
			} )
			.then( function ( res ) {
				return res.text().then( function ( text ) {
					var body = null;
					try { body = text ? JSON.parse( text ) : null; } catch ( e ) { body = null; }
					if ( ! res.ok ) {
						var err = new Error( ( body && body.message ) || ( 'HTTP ' + res.status ) );
						err.status = res.status;
						err.code = body && body.code;
						err.body = body;
						err.data = body && body.data;
						throw err;
					}
					return body;
				} );
			} );
	}

	function errorsOf( err ) {
		var list = ( err && err.data && err.data.errors ) || ( err && err.body && err.body.errors ) || [];
		return Array.isArray( list ) ? list : [];
	}

	/* ───────────────────────── notices & modals ───────────────────────── */

	var noticeEl;
	function notice( kind, message, actions ) {
		clear( noticeEl );
		if ( ! message ) {
			return;
		}
		var box = h( 'div', { class: 'gcs-notice gcs-notice--' + kind, role: 'alert' }, [ h( 'span', { text: message } ) ] );
		( actions || [] ).forEach( function ( a ) {
			box.appendChild( h( 'button', { type: 'button', class: 'button button-small', text: a.label, onClick: a.onClick } ) );
		} );
		box.appendChild( h( 'button', { type: 'button', class: 'gcs-notice__close', 'aria-label': 'Đóng', text: '×', onClick: function () { clear( noticeEl ); } } ) );
		noticeEl.appendChild( box );
	}

	function describeError( err ) {
		if ( ! err ) {
			return 'Lỗi không xác định.';
		}
		if ( err.network ) {
			return err.message;
		}
		if ( 401 === err.status ) {
			return 'Phiên đăng nhập đã hết hạn. Tải lại trang và đăng nhập lại.';
		}
		if ( 403 === err.status ) {
			return 'Bạn không có quyền thực hiện thao tác này.';
		}
		if ( 409 === err.status ) {
			return 'Nội dung này vừa được người khác cập nhật. Tải lại để lấy phiên bản mới nhất.';
		}
		if ( 422 === err.status ) {
			return 'Một số trường chưa hợp lệ. Kiểm tra các lỗi được đánh dấu.';
		}
		return err.message || 'Yêu cầu thất bại.';
	}

	/**
	 * In-page modal. `opts.buttons` = [{label, primary, onClick(close)}].
	 * Focus moves into the modal and returns to the opener on close.
	 */
	function modal( opts ) {
		var opener = document.activeElement;
		var backdrop = h( 'div', { class: 'gcs-modal-backdrop' } );
		var titleId = uid( 'modal-title' );
		var box = h( 'div', { class: 'gcs-modal', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': titleId, tabindex: '-1' } );
		box.appendChild( h( 'h2', { id: titleId, text: opts.title } ) );
		if ( opts.body ) {
			box.appendChild( 'string' === typeof opts.body ? h( 'p', { text: opts.body } ) : opts.body );
		}
		var row = h( 'div', { class: 'gcs-modal__actions' } );
		function close() {
			if ( backdrop.parentNode ) {
				backdrop.parentNode.removeChild( backdrop );
			}
			document.removeEventListener( 'keydown', onKey );
			if ( opener && opener.focus ) {
				opener.focus();
			}
		}
		function onKey( e ) {
			if ( 'Escape' === e.key ) {
				e.preventDefault();
				close();
			} else if ( 'Tab' === e.key ) {
				var f = box.querySelectorAll( 'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])' );
				if ( ! f.length ) {
					return;
				}
				var first = f[ 0 ], last = f[ f.length - 1 ];
				if ( e.shiftKey && document.activeElement === first ) { e.preventDefault(); last.focus(); }
				else if ( ! e.shiftKey && document.activeElement === last ) { e.preventDefault(); first.focus(); }
			}
		}
		( opts.buttons || [] ).forEach( function ( b ) {
			// A modal button without a visible label is a bug, not a style: fall back
			// to a real word rather than shipping an empty slab.
			var label = ( b.label === undefined || b.label === null || '' === String( b.label ).trim() )
				? ( b.primary ? 'Xác nhận' : 'Đóng' )
				: String( b.label );
			row.appendChild( h( 'button', {
				type: 'button',
				class: 'button' + ( b.primary ? ' button-primary gcs-btn-brand' : '' ),
				text: label,
				'aria-label': label,
				onClick: function () { b.onClick ? b.onClick( close ) : close(); },
			} ) );
		} );
		box.appendChild( row );
		backdrop.appendChild( box );
		document.body.appendChild( backdrop );
		document.addEventListener( 'keydown', onKey );
		var firstBtn = row.querySelector( '.button-primary' ) || row.querySelector( 'button' );
		( firstBtn || box ).focus();
		return close;
	}

	function confirmModal( title, body, confirmLabel, onConfirm ) {
		modal( {
			title: title,
			body: body,
			buttons: [
				{ label: 'Huỷ' },
				{ label: confirmLabel, primary: true, onClick: function ( close ) { close(); onConfirm(); } },
			],
		} );
	}

	/* ───────────────────────── skeleton ───────────────────────── */

	clear( root );
	noticeEl = h( 'div', { class: 'gcs-notices', 'aria-live': 'polite' } );
	var leftEl = h( 'aside', { class: 'gcs-col gcs-col--pages', 'aria-label': 'Danh sách trang' } );
	var midEl = h( 'section', { class: 'gcs-col gcs-col--editor', 'aria-label': 'Nội dung trang' } );
	var rightEl = h( 'section', { class: 'gcs-col gcs-col--preview', 'aria-label': 'Xem trước' } );
	root.appendChild( noticeEl );
	root.appendChild( h( 'div', { class: 'gcs-layout' }, [ leftEl, midEl, rightEl ] ) );

	/* ───────────────────────── left: pages ───────────────────────── */

	function pageMatches( page, q ) {
		if ( ! q ) {
			return true;
		}
		var hay = [ page.label, page.path ].concat( ( page.sections || [] ).map( function ( s ) { return s.label; } ) ).join( ' ' ).toLowerCase();
		return hay.indexOf( q ) !== -1;
	}

	function statusChip( route ) {
		var m = state.listMeta[ route ];
		var label = 'Published', cls = 'published';
		if ( route === state.route && isDirty() ) {
			label = 'Unsaved'; cls = 'unsaved';
		} else if ( m && ( m.hasDraft || 'draft' === m.status ) ) {
			label = 'Draft'; cls = 'draft';
		} else if ( m && 'unsaved' === m.status ) {
			label = 'Unsaved'; cls = 'unsaved';
		}
		return h( 'span', { class: 'gcs-chip gcs-chip--' + cls, text: label } );
	}

	function renderPages() {
		clear( leftEl );
		var searchId = uid( 'search' );
		leftEl.appendChild( h( 'label', { for: searchId, class: 'screen-reader-text', text: 'Tìm trang hoặc section' } ) );
		var input = h( 'input', { id: searchId, type: 'search', class: 'gcs-search', placeholder: 'Tìm trang / section…', value: state.search, onInput: function ( e ) {
			state.search = e.target.value.trim().toLowerCase();
			renderPageList( list );
		} } );
		leftEl.appendChild( input );
		var list = h( 'ul', { class: 'gcs-pages', role: 'list' } );
		leftEl.appendChild( list );
		renderPageList( list );
	}

	function renderPageList( list ) {
		clear( list );
		state.pages.forEach( function ( page ) {
			if ( ! pageMatches( page, state.search ) ) {
				return;
			}
			var btn = h( 'button', {
				type: 'button',
				class: 'gcs-page' + ( page.key === state.route ? ' is-active' : '' ) + ( isEditable( page ) ? '' : ' is-review' ),
				'aria-current': page.key === state.route ? 'page' : null,
				// Addressable, so the list can be updated in place instead of
				// being rebuilt — see markActivePage() and refreshPageChips().
				dataset: { route: page.key },
				onClick: function () { selectPage( page.key ); },
			}, [
				h( 'span', { class: 'gcs-page__label', text: page.label } ),
				h( 'span', { class: 'gcs-page__path', text: page.path } ),
				h( 'span', { class: 'gcs-page__badges' }, [
					h( 'span', { class: 'gcs-badge gcs-badge--' + page.status, text: isEditable( page ) ? ( page.statusLabel || 'Có thể chỉnh sửa' ) : statusLabelOf( page ) } ),
					isEditable( page ) ? statusChip( page.key ) : null,
				] ),
			] );
			list.appendChild( h( 'li', {}, [ btn ] ) );
		} );
	}

	/**
	 * Moves the "current page" marker WITHOUT rebuilding the list.
	 *
	 * Rebuilding it on every load destroyed the button the reader was about to
	 * click: a click landing between the re-render and the next paint hit a
	 * detached node and did nothing. Measured while sweeping the 38 routes,
	 * which lost five clicks out of thirty-eight chains — a person clicking
	 * quickly down the list loses them the same way.
	 */
	function markActivePage() {
		if ( ! leftEl ) {
			return;
		}
		Array.prototype.forEach.call( leftEl.querySelectorAll( '.gcs-page' ), function ( btn ) {
			var isCurrent = btn.dataset.route === state.route;
			btn.classList.toggle( 'is-active', isCurrent );
			if ( isCurrent ) {
				btn.setAttribute( 'aria-current', 'page' );
			} else {
				btn.removeAttribute( 'aria-current' );
			}
		} );
	}

	/** Refreshes the draft/unsaved chips in place, for the same reason. */
	function refreshPageChips() {
		if ( ! leftEl ) {
			return;
		}
		var list = leftEl.querySelector( '.gcs-pages' );
		if ( ! list ) {
			return;
		}
		Array.prototype.forEach.call( list.querySelectorAll( '.gcs-page' ), function ( btn ) {
			var page = state.pages.filter( function ( p ) { return p.key === btn.dataset.route; } )[ 0 ];
			var badges = btn.querySelector( '.gcs-page__badges' );
			if ( ! page || ! badges || ! isEditable( page ) ) {
				return;
			}
			var existing = badges.querySelector( '.gcs-chip' );
			if ( existing ) {
				existing.remove();
			}
			var chip = statusChip( page.key );
			if ( chip ) {
				badges.appendChild( chip );
			}
		} );
		markActivePage();
	}

	/* ───────────────────────── page selection & loading ───────────────────────── */

	function selectPage( key ) {
		if ( key === state.route ) {
			return;
		}
		if ( isDirty() ) {
			confirmModal( 'Thay đổi chưa lưu', i18n( 'unsaved', 'Bạn có thay đổi chưa lưu.' ) + ' Rời trang này sẽ mất các thay đổi đó.', 'Rời trang', function () {
				loadPage( key );
			} );
			return;
		}
		loadPage( key );
	}

	function resetPageState() {
		state.values = {};
		state.published = {};
		state.draft = {};
		state.dirty = {};
		state.touched = {};
		state.errors = {};
		state.seo = null;
		state.seoDirty = false;
		state.version = 0;
		state.meta = null;
		state.previewRevision = null;
		state.tab = 'content';
		// Nothing loaded describes any route until a response is accepted.
		state.stateRoute = null;
	}

	/**
	 * Opens a new request epoch for `key` and cancels the previous one.
	 *
	 * Returns a token every asynchronous writer must present to `owns()` before
	 * touching state. Two guards, because they fail differently:
	 *
	 *   the AbortController stops a transfer still on the wire;
	 *   the id rejects a response that ALREADY resolved and is queued as a
	 *   microtask, which abort cannot reach.
	 *
	 * EITHER ONE closes the observed bug on its own — measured, by removing
	 * each from the shipped file in turn and failing to reproduce the race
	 * either time. They are kept together because they fail in different
	 * places: a request can resolve before the abort lands (nothing left to
	 * cancel), and a browser without AbortController has no abort at all. The
	 * negative controls therefore have to remove BOTH to see the defect, which
	 * is what `race-probe --break no-guards` does.
	 */
	function beginRequest( key ) {
		if ( state.loadController ) {
			state.loadController.abort();
		}
		state.loadController = window.AbortController ? new window.AbortController() : null;
		state.requestId += 1;
		return { id: state.requestId, route: key, signal: state.loadController ? state.loadController.signal : undefined };
	}

	/** True only while `token` is still the newest request for the SELECTED page. */
	function owns( token ) {
		return !! token && token.id === state.requestId && token.route === state.route;
	}

	/** True when the loaded data actually describes the page on screen. */
	function stateIsCurrent() {
		return null !== state.stateRoute && state.stateRoute === state.route;
	}

	/**
	 * The ONLY way the editor may read a section's working copy.
	 *
	 * Belt to the request guard's braces. `hero` is declared by all nine
	 * editable pages, `finalCta` by eight, `faq` by six — so a bare
	 * `state.values[key]` lookup cannot tell whose content it is returning.
	 * Keying the read on the route means that even if some future writer slips
	 * past `owns()`, the worst case is an empty field, not another page's copy
	 * presented as this page's.
	 */
	function sectionValues( key ) {
		if ( ! stateIsCurrent() ) {
			return {};
		}
		return state.values[ key ] || {};
	}

	function loadPage( key ) {
		var page = state.pages.filter( function ( p ) { return p.key === key; } )[ 0 ];
		if ( ! page ) {
			return;
		}
		resetPageState();
		state.route = key;
		state.page = page;
		state.section = page.sections && page.sections.length ? page.sections[ 0 ].key : null;
		markActivePage();
		renderEditor( true );
		notice( null );
		// Blank the preview immediately: the frame still holds the PREVIOUS
		// route's document, and leaving it on screen under the new page's name
		// is the same lie as leaving the previous page's fields there.
		resetPreviewForRoute();

		var token = beginRequest( key );

		api( 'content/' + key + '?context=edit', { signal: token.signal } ).then( function ( body ) {
			/*
			 * THE GUARD. Nothing above this line writes state; nothing below it
			 * runs for a superseded request. Without it, `loadPage()` wrote
			 * version/meta/published/draft/seo and every shared section key from
			 * whichever response happened to resolve last.
			 */
			if ( ! owns( token ) ) {
				return;
			}
			state.version = body.version || 0;
			state.meta = body.meta || null;
			state.published = body.sections || {};
			state.draft = body.draft || {};
			state.seo = body.seo || null;
			( page.sections || [] ).forEach( function ( s ) {
				var base = clone( s.defaults || {} );
				var pub = state.published[ s.key ] || {};
				var dr = state.draft[ s.key ] || {};
				state.values[ s.key ] = Object.assign( base, pub, dr );
			} );
			// Claim the data for this route only once it is fully written.
			state.stateRoute = key;
			if ( state.meta ) {
				state.listMeta[ key ] = state.meta;
			}
			renderEditor( false );
			refreshPageChips();
			loadPreview();
		} ).catch( function ( err ) {
			// A cancelled request is this screen's own doing; the page that
			// superseded it owns the screen now and must not be interrupted.
			if ( err && err.aborted ) {
				return;
			}
			if ( ! owns( token ) ) {
				return;
			}
			renderEditor( false );
			notice( 'error', describeError( err ), [ { label: 'Thử lại', onClick: function () { loadPage( key ); } } ] );
		} );
	}

	function loadList() {
		return api( 'content' ).then( function ( rows ) {
			( rows || [] ).forEach( function ( r ) { state.listMeta[ r.route ] = r; } );
			refreshPageChips();
		} ).catch( function () { /* list meta is cosmetic */ } );
	}

	/* ───────────────────────── middle: editor ───────────────────────── */

	function renderEditor( loading ) {
		clear( midEl );
		var page = state.page;
		if ( ! page ) {
			midEl.appendChild( h( 'p', { class: 'gcs-empty', text: 'Chọn một trang ở cột bên trái.' } ) );
			return;
		}
		var head = h( 'header', { class: 'gcs-editor__head' }, [
			h( 'div', {}, [
				h( 'h2', { class: 'gcs-editor__title', text: page.label } ),
				h( 'div', { class: 'gcs-editor__meta' }, [ metaLine() ] ),
			] ),
			isEditable( page ) ? statusChip( page.key ) : h( 'span', { class: 'gcs-badge gcs-badge--review', text: statusLabelOf( page ) } ),
		] );
		midEl.appendChild( head );

		var tabs = h( 'div', { class: 'gcs-tabs', role: 'tablist' }, [
			tabButton( 'content', 'Nội dung' ),
			tabButton( 'seo', 'SEO' ),
		] );
		midEl.appendChild( tabs );

		var body = h( 'div', { class: 'gcs-editor__body', role: 'tabpanel' } );
		midEl.appendChild( body );
		if ( loading ) {
			body.appendChild( h( 'p', { class: 'gcs-empty', text: 'Đang tải…' } ) );
			return;
		}
		if ( 'seo' === state.tab ) {
			renderSeo( body );
		} else {
			renderSections( body );
		}
		midEl.appendChild( renderActions() );
	}

	function tabButton( key, label ) {
		return h( 'button', {
			type: 'button',
			role: 'tab',
			class: 'gcs-tab' + ( state.tab === key ? ' is-active' : '' ),
			'aria-selected': state.tab === key ? 'true' : 'false',
			onClick: function () {
				state.tab = key;
				renderEditor( false );
				if ( 'seo' === key && ! state.seo ) {
					loadSeo();
				}
			},
		}, [ label ] );
	}

	function metaLine() {
		var m = state.meta;
		if ( ! m ) {
			return h( 'span', { text: '' } );
		}
		var parts = [];
		parts.push( 'Sửa: ' + ( m.updatedBy || '—' ) + ' · ' + formatDate( m.updatedAt ) );
		parts.push( 'Xuất bản: ' + ( m.publishedBy || '—' ) + ' · ' + formatDate( m.publishedAt ) );
		parts.push( 'v' + ( m.version || 0 ) );
		return h( 'span', { text: parts.join( '   |   ' ) } );
	}

	/**
	 * State 2 — the page renders in public but is not wired to the editor.
	 *
	 * The old UI showed a yellow "read-only" strip over an empty field area,
	 * which reads as a broken or permission-denied editor. It is neither: the
	 * route simply has no content schema, section definitions, editable fields
	 * or preview selectors declared. This panel says exactly that and offers
	 * the two things that DO work — view the live page, and preview it.
	 */
	function renderNotConfigured( container ) {
		var page = state.page;
		var panel = h( 'div', { class: 'gcs-notconfigured' } );

		panel.appendChild( h( 'h3', { class: 'gcs-notconfigured__title', text: label_notConfigured() } ) );
		panel.appendChild( h( 'p', {
			class: 'gcs-notconfigured__lead',
			text: 'Trang này đang hiển thị bình thường trên website nhưng chưa được kết nối với trình chỉnh sửa nội dung.',
		} ) );
		panel.appendChild( h( 'p', {
			class: 'gcs-notconfigured__detail',
			text: 'Đây không phải lỗi quyền truy cập hay lỗi hiển thị. Trang chưa khai báo section, trường nội dung và vùng preview, nên Content Studio chỉ mở ở chế độ xem.',
		} ) );

		var actions = h( 'div', { class: 'gcs-notconfigured__actions' } );
		actions.appendChild( h( 'a', {
			class: 'button', href: pageUrl( page ), target: '_blank', rel: 'noopener', text: 'Xem trang',
		} ) );
		actions.appendChild( h( 'button', {
			type: 'button', class: 'button', text: 'Xem preview',
			onClick: function () { loadPreview(); },
		} ) );
		// "Thiết lập từ template" belongs to the Template Builder, which is not
		// shipped yet. Rendering a button that cannot do anything would be a
		// worse lie than the label this panel replaces, so it appears only once
		// the server advertises the capability.
		if ( cfg.canManage && cfg.templateBuilder ) {
			actions.appendChild( h( 'button', {
				type: 'button', class: 'button button-primary gcs-btn-brand', text: 'Thiết lập từ template',
				onClick: function () { openTemplateSetup( page ); },
			} ) );
		}
		panel.appendChild( actions );
		container.appendChild( panel );
	}

	/**
	 * Entry point for the Template Builder.
	 *
	 * Only reachable when the server sets `templateBuilder`, which it does not
	 * yet — the builder ships in its own release. Defined rather than left as a
	 * dangling reference so the guarded branch cannot throw.
	 */
	function openTemplateSetup( page ) {
		modal( {
			title: 'Thiết lập từ template',
			body: h( 'div', {}, [
				h( 'p', { text: 'Trang: ' + page.label + ' (' + page.path + ')' } ),
				h( 'p', { text: 'Chọn một template có sẵn để khai báo section và trường nội dung cho trang này. Thao tác tạo bản nháp, không thay đổi trang công khai.' } ),
			] ),
			buttons: [ { label: 'Đóng' } ],
		} );
	}

	/**
	 * Legacy label from an older manifest.
	 *
	 * `statusLabel` is authored in React Shell's content-manifest.json, so an
	 * install running an older shell still sends "Đang kiểm tra giao diện".
	 * Content Studio normalises it here so the corrected wording appears as
	 * soon as THIS plugin updates, without waiting for a shell release.
	 * Remove once the minimum shell version ships the new label.
	 */
	var LEGACY_REVIEW_LABEL = 'Đang kiểm tra giao diện';

	function statusLabelOf( page ) {
		var label = page && page.statusLabel;
		if ( ! label || label === LEGACY_REVIEW_LABEL ) {
			return cfg.reviewLabel || 'Chưa cấu hình chỉnh sửa';
		}
		return label;
	}

	function label_notConfigured() {
		return statusLabelOf( state.page );
	}

	function renderSections( container ) {
		var page = state.page;
		var readOnly = ! isEditable( page );

		// No declared sections => state 2. Never an empty editor.
		if ( ! page.sections || ! page.sections.length ) {
			renderNotConfigured( container );
			return;
		}
		if ( readOnly ) {
			container.appendChild( h( 'div', {
				class: 'gcs-review-note',
				text: label_notConfigured() + ' — trang này chỉ xem, chưa cho phép chỉnh sửa.',
			} ) );
		}
		var acc = h( 'div', { class: 'gcs-accordion' } );
		page.sections.slice().sort( function ( a, b ) { return a.order - b.order; } ).forEach( function ( s ) {
			acc.appendChild( renderSectionItem( s, readOnly ) );
		} );
		container.appendChild( acc );
	}

	function renderSectionItem( s, readOnly ) {
		var open = s.key === state.section;
		var panelId = uid( 'panel' );
		var btn = h( 'button', {
			type: 'button',
			class: 'gcs-accordion__btn',
			'aria-expanded': open ? 'true' : 'false',
			'aria-controls': panelId,
			onClick: function () {
				state.section = open ? null : s.key;
				renderEditor( false );
				if ( ! open ) {
					sendFocus( s.key );
				}
			},
		}, [
			h( 'span', { class: 'gcs-accordion__label', text: s.label } ),
			state.dirty[ s.key ] ? h( 'span', { class: 'gcs-chip gcs-chip--unsaved', text: 'Unsaved' } ) : ( state.draft[ s.key ] ? h( 'span', { class: 'gcs-chip gcs-chip--draft', text: 'Draft' } ) : null ),
			h( 'span', { class: 'gcs-accordion__chev', 'aria-hidden': 'true', text: open ? '▾' : '▸' } ),
		] );
		var panel = h( 'div', { id: panelId, class: 'gcs-accordion__panel', hidden: ! open } );
		if ( open ) {
			var fields = s.fields || {};
			var values = sectionValues( s.key );
			/*
			 * A media slot is SEVEN fields, and rendering them independently is
			 * what made the editor lie: with no image chosen, the alt, fit and
			 * focal controls still appeared, enabled and focusable, and dragging
			 * a focal slider correctly changed nothing while looking as though
			 * it should. The image field therefore takes ownership of its own
			 * siblings and renders them as one governed group; the loop skips
			 * anything already owned.
			 */
			var owned = mediaOwnedKeys( fields );

			/*
			 * A COMPOSITE section renders its slots as one governed group
			 * instead of as a flat list, because on such a section the slots
			 * are not peers: one of them replaces all the others. Listing them
			 * side by side would invite an editor to set a layer image and
			 * wonder why the page ignored it.
			 *
			 * Which section is composite, and which of its slots is the whole
			 * one, is read from the manifest's `mediaGroups` — the same
			 * declaration the renderer obeys. The admin never infers it from
			 * field order.
			 */
			var composite = compositeGroupFor( s.key );
			var compositeKeys = composite ? compositeOwnedKeys( composite, fields ) : {};
			if ( composite ) {
				panel.appendChild( compositeGroup( s.key, composite, fields, values, readOnly ) );
			}

			Object.keys( fields ).forEach( function ( name ) {
				if ( owned[ name ] || compositeKeys[ name ] ) { return; }
				if ( 'image' === fields[ name ].type ) {
					panel.appendChild( mediaGroup( s.key, name, fields, values, readOnly ) );
					return;
				}
				panel.appendChild( renderField( s.key, name, fields[ name ], values, readOnly, [ s.key, name ] ) );
			} );
		}
		return h( 'div', { class: 'gcs-accordion__item' + ( open ? ' is-open' : '' ) }, [ h( 'h3', { class: 'gcs-accordion__h' }, [ btn ] ), panel ] );
	}

	/* ───────────────────────── fields ───────────────────────── */

	function setSectionValue( section, name, value ) {
		// The form only renders current-route values, so this cannot normally
		// fire for another page — but an edit landing on stale state would be
		// silent data corruption, so it is refused rather than trusted.
		if ( ! stateIsCurrent() ) {
			return;
		}
		state.values[ section ] = state.values[ section ] || {};
		state.values[ section ][ name ] = value;
		state.dirty[ section ] = true;
		state.touched[ section ] = state.touched[ section ] || {};
		state.touched[ section ][ name ] = true;
		clearFieldError( section, name );
		schedulePreview( section );
		refreshDirtyUi();

		/*
		 * A composite section's layer controls exist only while no whole image
		 * is active, so setting or clearing one has to redraw them. Announced
		 * as an event rather than called directly: the composite block owns the
		 * decision about what that means, and `setSectionValue` has no business
		 * knowing which sections are composites.
		 */
		if ( midEl ) {
			midEl.dispatchEvent( new CustomEvent( 'gcs:media-changed', { detail: { section: section, name: name }, bubbles: false } ) );
			var blocks = midEl.querySelectorAll( '.gcs-composite[data-section="' + section + '"]' );
			for ( var i = 0; i < blocks.length; i++ ) {
				blocks[ i ].dispatchEvent( new CustomEvent( 'gcs:media-changed', { detail: { section: section, name: name } } ) );
			}
		}
	}

	function refreshDirtyUi() {
		var head = midEl.querySelector( '.gcs-editor__head .gcs-chip' );
		if ( head && state.page && isEditable( state.page ) ) {
			head.replaceWith( statusChip( state.route ) );
		}
		refreshPageChips();
	}

	function fieldError( section, name ) {
		return state.errors[ section ] && state.errors[ section ][ name ];
	}

	function clearFieldError( section, name ) {
		if ( state.errors[ section ] ) {
			delete state.errors[ section ][ name ];
		}
		var err = midEl.querySelector( '[data-error-for="' + section + '.' + name + '"]' );
		if ( err ) {
			err.textContent = '';
			err.hidden = true;
		}
	}

	function errorNode( section, name ) {
		var msg = fieldError( section, name );
		return h( 'div', { class: 'gcs-field__error', role: 'alert', 'data-error-for': section + '.' + name, hidden: ! msg, text: msg || '' } );
	}

	/**
	 * Generic field renderer. `values` is the object holding this field;
	 * `path` identifies it for errors. For repeater items, `onChange`
	 * writes into the item and re-emits the whole array.
	 */
	function renderField( section, name, field, values, readOnly, path, onChange ) {
		var value = values[ name ];
		var id = uid( 'f' );
		var wrap = h( 'div', { class: 'gcs-field gcs-field--' + field.type, dataset: { field: Array.isArray( path ) ? path.filter( function ( _, i ) { return i > 0; } ).join( '.' ) : ( path || name ), section: section } } );
		var labelText = field.label || name;
		var isToggle = 'toggle' === field.type || 'decorative' === field.type;
		if ( ! isToggle ) {
			wrap.appendChild( h( 'label', { for: id, class: 'gcs-field__label' }, [ labelText, field.required ? h( 'span', { class: 'gcs-req', 'aria-hidden': 'true', text: ' *' } ) : null ] ) );
		}
		var set = onChange || function ( v ) { setSectionValue( section, name, v ); };
		var control;
		switch ( field.type ) {
			case 'textarea':
				control = h( 'textarea', { id: id, rows: TEXTAREA_ROWS, maxlength: field.maxLen || null, disabled: readOnly, onInput: function ( e ) { set( e.target.value ); } } );
				control.value = value || '';
				break;
			case 'richtext':
				control = richTextEditor( id, value || '', readOnly, set );
				break;
			case 'select':
				control = h( 'select', { id: id, disabled: readOnly, onChange: function ( e ) { set( e.target.value ); } } );
				( field.options || [] ).forEach( function ( o ) {
					var opt = h( 'option', { value: o.value, text: o.label || o.value } );
					if ( o.value === value ) { opt.selected = true; }
					control.appendChild( opt );
				} );
				break;
			case 'toggle':
			case 'decorative':
				var box = h( 'input', { id: id, type: 'checkbox', disabled: readOnly, onChange: function ( e ) { set( !! e.target.checked ); } } );
				box.checked = !! value;
				control = h( 'label', { for: id, class: 'gcs-toggle' }, [ box, h( 'span', { text: labelText } ) ] );
				break;
			case 'image':
				control = imageField( id, section, name, field, values, readOnly, set );
				break;
			case 'number':
				// Focal point today. A range plus a number box: the range is
				// how you actually aim at a face, the box is how you type an
				// exact value back in after nudging it.
				var nMin = ( 'number' === typeof field.min ) ? field.min : 0;
				var nMax = ( 'number' === typeof field.max ) ? field.max : 100;
				var nVal = ( 'number' === typeof value ) ? value : ( 'number' === typeof field.default ? field.default : nMin );
				var slider = h( 'input', { type: 'range', min: nMin, max: nMax, step: 1, disabled: readOnly } );
				var spin = h( 'input', { id: id, type: 'number', min: nMin, max: nMax, step: 1, disabled: readOnly, class: 'gcs-number__spin' } );
				var applyNum = function ( raw, echo ) {
					var n = Math.max( nMin, Math.min( nMax, Math.round( Number( raw ) || 0 ) ) );
					slider.value = String( n );
					if ( echo ) { spin.value = String( n ); }
					set( n );
				};
				slider.value = String( nVal );
				spin.value = String( nVal );
				slider.addEventListener( 'input', function ( e ) { applyNum( e.target.value, true ); } );
				spin.addEventListener( 'input', function ( e ) { applyNum( e.target.value, false ); } );
				control = h( 'div', { class: 'gcs-number' }, [ slider, spin ] );
				break;
			case 'checklist':
				control = checklistField( id, field, Array.isArray( value ) ? value.slice() : [], readOnly, set );
				break;
			case 'repeater':
			case 'cards':
			case 'testimonials':
				control = repeaterField( id, section, name, field, Array.isArray( value ) ? clone( value ) : [], readOnly, set );
				break;
			case 'url':
				control = h( 'input', { id: id, type: 'text', inputmode: 'url', maxlength: field.maxLen || null, placeholder: 'https://… hoặc /duong-dan/', disabled: readOnly, onInput: function ( e ) { set( e.target.value ); } } );
				control.value = value || '';
				break;
			default: // text, ctaLabel, imageAlt
				control = h( 'input', { id: id, type: 'text', maxlength: field.maxLen || null, disabled: readOnly, onInput: function ( e ) { set( e.target.value ); } } );
				control.value = value || '';
		}
		wrap.appendChild( control );
		if ( field.help ) {
			wrap.appendChild( h( 'p', { class: 'gcs-field__help', text: field.help } ) );
		}
		if ( field.maxLen && ( 'text' === field.type || 'textarea' === field.type || 'ctaLabel' === field.type || 'imageAlt' === field.type ) ) {
			var counter = h( 'span', { class: 'gcs-field__count', text: String( ( value || '' ).length ) + '/' + field.maxLen } );
			control.addEventListener( 'input', function ( e ) { counter.textContent = String( e.target.value.length ) + '/' + field.maxLen; } );
			wrap.appendChild( counter );
		}
		if ( path && path.length === 2 ) {
			wrap.appendChild( errorNode( section, name ) );
		}
		return wrap;
	}

	function richTextEditor( id, html, readOnly, set ) {
		var wrap = h( 'div', { class: 'gcs-rich' } );
		var editor = h( 'div', { id: id, class: 'gcs-rich__editor', contenteditable: readOnly ? 'false' : 'true', role: 'textbox', 'aria-multiline': 'true', html: html } );
		if ( ! readOnly ) {
			var bar = h( 'div', { class: 'gcs-rich__bar', role: 'toolbar', 'aria-label': 'Định dạng' } );
			[
				[ 'bold', 'B', 'Đậm' ], [ 'italic', 'I', 'Nghiêng' ], [ 'insertUnorderedList', '•', 'Danh sách' ], [ 'createLink', '🔗', 'Liên kết' ], [ 'removeFormat', '⌫', 'Xoá định dạng' ],
			].forEach( function ( c ) {
				bar.appendChild( h( 'button', { type: 'button', class: 'button button-small', title: c[ 2 ], 'aria-label': c[ 2 ], text: c[ 1 ], onMousedown: function ( e ) { e.preventDefault(); }, onClick: function () {
					editor.focus();
					if ( 'createLink' === c[ 0 ] ) {
						promptLink( function ( url ) { document.execCommand( 'createLink', false, url ); emit(); } );
						return;
					}
					document.execCommand( c[ 0 ], false, null );
					emit();
				} } ) );
			} );
			wrap.appendChild( bar );
		}
		function emit() {
			set( scrubHtml( editor.innerHTML ) );
		}
		editor.addEventListener( 'input', emit );
		editor.addEventListener( 'paste', function ( e ) {
			e.preventDefault();
			var text = ( e.clipboardData || window.clipboardData ).getData( 'text/plain' );
			document.execCommand( 'insertText', false, text );
		} );
		wrap.appendChild( editor );
		return wrap;
	}

	function promptLink( cb ) {
		var input = h( 'input', { type: 'text', class: 'regular-text', placeholder: 'https://… hoặc /duong-dan/' } );
		modal( {
			title: 'Chèn liên kết',
			body: h( 'div', {}, [ input ] ),
			buttons: [ { label: 'Huỷ' }, { label: 'Chèn', primary: true, onClick: function ( close ) {
				var v = input.value.trim();
				close();
				if ( v && /^(https?:\/\/|\/|#|tel:|mailto:)/i.test( v ) ) {
					cb( v );
				} else if ( v ) {
					notice( 'error', 'Liên kết không hợp lệ. Chỉ chấp nhận http(s), đường dẫn nội bộ, #, tel: hoặc mailto:.' );
				}
			} } ],
		} );
		setTimeout( function () { input.focus(); }, 0 );
	}

	/** Client-side tidy only: strips scripts/styles/event handlers. The server sanitizes for real. */
	function scrubHtml( html ) {
		var tmp = document.createElement( 'div' );
		tmp.innerHTML = html;
		tmp.querySelectorAll( 'script, style, iframe, object, embed' ).forEach( function ( n ) { n.remove(); } );
		tmp.querySelectorAll( '*' ).forEach( function ( n ) {
			Array.prototype.slice.call( n.attributes ).forEach( function ( a ) {
				if ( /^on/i.test( a.name ) || ( 'href' === a.name && /^\s*(javascript|data):/i.test( a.value ) ) || 'style' === a.name ) {
					n.removeAttribute( a.name );
				}
			} );
		} );
		return tmp.innerHTML;
	}

	function checklistField( id, field, items, readOnly, set ) {
		var wrap = h( 'div', { id: id, class: 'gcs-list' } );
		function redraw() {
			clear( wrap );
			items.forEach( function ( item, index ) {
				var input = h( 'input', { type: 'text', maxlength: field.maxLen || null, disabled: readOnly, 'aria-label': ( field.label || '' ) + ' mục ' + ( index + 1 ), onInput: function ( e ) { items[ index ] = e.target.value; set( items.slice() ); } } );
				input.value = item;
				var row = h( 'div', { class: 'gcs-list__row' }, [ input ] );
				if ( ! readOnly ) {
					row.appendChild( moveButtons( items, index, function () { set( items.slice() ); redraw(); } ) );
					row.appendChild( h( 'button', { type: 'button', class: 'button button-small', 'aria-label': 'Xoá mục ' + ( index + 1 ), text: '×', onClick: function () { items.splice( index, 1 ); set( items.slice() ); redraw(); } } ) );
				}
				wrap.appendChild( row );
			} );
			if ( ! readOnly && items.length < ( field.maxItems || 20 ) ) {
				wrap.appendChild( h( 'button', { type: 'button', class: 'button button-small', text: '+ Thêm mục', onClick: function () { items.push( '' ); set( items.slice() ); redraw(); var last = wrap.querySelectorAll( 'input' ); if ( last.length ) { last[ last.length - 1 ].focus(); } } } ) );
			}
		}
		redraw();
		return wrap;
	}

	function moveButtons( arr, index, after ) {
		var g = h( 'span', { class: 'gcs-move' } );
		g.appendChild( h( 'button', { type: 'button', class: 'button button-small', 'aria-label': 'Chuyển lên', text: '↑', disabled: 0 === index, onClick: function () { var t = arr[ index - 1 ]; arr[ index - 1 ] = arr[ index ]; arr[ index ] = t; after(); } } ) );
		g.appendChild( h( 'button', { type: 'button', class: 'button button-small', 'aria-label': 'Chuyển xuống', text: '↓', disabled: index === arr.length - 1, onClick: function () { var t = arr[ index + 1 ]; arr[ index + 1 ] = arr[ index ]; arr[ index ] = t; after(); } } ) );
		return g;
	}

	function repeaterField( id, section, name, field, items, readOnly, set ) {
		var wrap = h( 'div', { id: id, class: 'gcs-repeater' } );
		var itemSchema = field.item || {};
		function emptyItem() {
			var o = {};
			Object.keys( itemSchema ).forEach( function ( k ) {
				var t = itemSchema[ k ].type;
				o[ k ] = ( 'toggle' === t || 'decorative' === t ) ? false : ( 'checklist' === t ? [] : ( 'image' === t ? null : '' ) );
			} );
			return o;
		}
		function redraw() {
			clear( wrap );
			items.forEach( function ( item, index ) {
				var card = h( 'fieldset', { class: 'gcs-repeater__item' } );
				var legend = h( 'legend', {}, [ h( 'span', { text: ( field.label || 'Mục' ) + ' ' + ( index + 1 ) } ) ] );
				if ( ! readOnly ) {
					legend.appendChild( moveButtons( items, index, function () { set( clone( items ) ); redraw(); } ) );
					legend.appendChild( h( 'button', { type: 'button', class: 'button button-small', 'aria-label': 'Xoá mục ' + ( index + 1 ), text: '×', onClick: function () { items.splice( index, 1 ); set( clone( items ) ); redraw(); } } ) );
				}
				card.appendChild( legend );
				Object.keys( itemSchema ).forEach( function ( k ) {
					card.appendChild( renderField( section, k, itemSchema[ k ], item, readOnly, [ section, name, index, k ], function ( v ) { item[ k ] = v; set( clone( items ) ); } ) );
				} );
				wrap.appendChild( card );
			} );
			if ( ! readOnly && items.length < ( field.maxItems || 20 ) ) {
				wrap.appendChild( h( 'button', { type: 'button', class: 'button', text: '+ Thêm ' + ( field.label || 'mục' ).toLowerCase(), onClick: function () { items.push( emptyItem() ); set( clone( items ) ); redraw(); } } ) );
			}
		}
		redraw();
		return wrap;
	}

	/** The sibling suffixes a media slot owns, in render order. */
	var MEDIA_SUFFIXES = [ 'Alt', 'Decorative', 'DisplayMode', 'FocalX', 'FocalY', 'VisualMode' ];

	/** Keys any image field in this schema owns, so the section loop can skip them. */
	function mediaOwnedKeys( fields ) {
		var owned = {};
		Object.keys( fields ).forEach( function ( k ) {
			if ( 'image' !== fields[ k ].type ) { return; }
			MEDIA_SUFFIXES.forEach( function ( sfx ) {
				if ( fields[ k + sfx ] ) { owned[ k + sfx ] = true; }
			} );
		} );
		return owned;
	}

	/* ─────────────────── composite groups (P2) ─────────────────── */

	/** The manifest's group declaration for a section, or null. */
	function compositeGroupFor( sectionKey ) {
		var groups = ( state.page && state.page.mediaGroups ) || [];
		for ( var i = 0; i < groups.length; i++ ) {
			if ( groups[ i ].section === sectionKey ) { return groups[ i ]; }
		}
		return null;
	}

	/** Slot id -> its field key inside the section. */
	function slotKey( slotId ) {
		var parts = String( slotId ).split( '.' );
		return parts[ parts.length - 1 ];
	}

	/** Every field key the composite group owns, so the flat loop skips them. */
	function compositeOwnedKeys( group, fields ) {
		var owned = {};
		var ids = [ group.wholeSlotId ].concat( group.layerSlotIds || [] );
		ids.forEach( function ( id ) {
			var key = slotKey( id );
			if ( ! fields[ key ] ) { return; }
			owned[ key ] = true;
			MEDIA_SUFFIXES.forEach( function ( sfx ) {
				if ( fields[ key + sfx ] ) { owned[ key + sfx ] = true; }
			} );
		} );
		return owned;
	}

	/**
	 * True when the whole slot currently holds a usable image — the one
	 * condition under which the layer controls must not exist.
	 *
	 * "Usable" is the server's answer, not the browser's: a value whose
	 * attachment WordPress reported as missing, blocked or an unpublishable
	 * MIME type renders the layered composition, so the layer controls have to
	 * be there to edit. Reading `attachmentStatus` here is what keeps the form
	 * agreeing with the page.
	 */
	function wholeIsActive( group, fields, values ) {
		var key = slotKey( group.wholeSlotId );
		if ( ! fields[ key ] ) { return false; }
		var value = values[ key ];
		if ( ! value || ! value.url ) { return false; }
		if ( value.attachmentStatus && 'ok' !== value.attachmentStatus ) { return false; }
		// A mockup slot also has to be switched to the image explicitly.
		if ( fields[ key + 'VisualMode' ] && 'media' !== values[ key + 'VisualMode' ] ) { return false; }
		return true;
	}

	/**
	 * One composite section's media controls.
	 *
	 * Two headed blocks — replace the whole cluster, or tune its parts — and a
	 * hard rule between them: while a usable whole image is active the child
	 * controls are NOT RENDERED. Not disabled, not visually hidden — absent, so
	 * they are out of the tab order and out of the accessibility tree, because
	 * a focusable control that changes nothing on screen is the exact defect
	 * 0.2.11 shipped and 0.2.12 fixed for single slots.
	 *
	 * The stored child values are untouched by any of this. The note says so,
	 * because an editor who cannot see their layer images has no other way to
	 * know they still exist.
	 */
	function compositeGroup( section, group, fields, values, readOnly ) {
		var wrap = h( 'div', { class: 'gcs-composite', dataset: { compositeGroup: group.groupId, section: section } } );

		function rerender() {
			clear( wrap );
			var wholeKey = slotKey( group.wholeSlotId );
			var active = wholeIsActive( group, fields, values );

			wrap.appendChild( h( 'div', { class: 'gcs-composite__head' }, [
				h( 'h4', { class: 'gcs-composite__title', text: 'Thay toàn bộ cụm' } ),
				h( 'p', { class: 'gcs-composite__hint', text: 'Một ảnh duy nhất thay cho cả cụm hình bên dưới.' } ),
			] ) );

			if ( fields[ wholeKey ] ) {
				wrap.appendChild( mediaGroup( section, wholeKey, fields, values, readOnly ) );
			}

			var layerKeys = ( group.layerSlotIds || [] ).map( slotKey ).filter( function ( k ) { return !! fields[ k ]; } );
			if ( ! layerKeys.length ) { return; }

			wrap.appendChild( h( 'div', { class: 'gcs-composite__head' }, [
				h( 'h4', { class: 'gcs-composite__title', text: 'Tùy chỉnh từng thành phần' } ),
			] ) );

			if ( active ) {
				/*
				 * The explanation replaces the controls rather than sitting
				 * beside them: it is the only thing on screen telling the
				 * editor their per-part images are still stored.
				 */
				wrap.appendChild( h( 'p', {
					class: 'gcs-composite__note',
					role: 'status',
					text: 'Đang dùng ảnh cho toàn bộ cụm, nên các ảnh thành phần tạm thời không hiển thị. '
						+ 'Ảnh và thiết lập của từng thành phần vẫn được lưu nguyên vẹn, và sẽ hiện lại ngay khi bạn gỡ ảnh "'
						+ ( fields[ wholeKey ] ? fields[ wholeKey ].label : 'toàn bộ cụm' ) + '".',
				} ) );
				return;
			}

			layerKeys.forEach( function ( key ) {
				wrap.appendChild( mediaGroup( section, key, fields, values, readOnly ) );
			} );
		}

		/*
		 * Setting or clearing the whole image flips which controls exist, so
		 * this listens for its own section's changes and redraws. Scoped to
		 * this section: another section's edit must not reset this one.
		 */
		wrap.addEventListener( 'gcs:media-changed', function ( event ) {
			if ( event.detail && event.detail.section === section ) {
				rerender();
			}
		} );

		rerender();
		return wrap;
	}

	/** Focal sliders are only meaningful for a cover crop. */
	function fitShowsFocal( fit ) { return 'cover' === fit; }

	/**
	 * One media slot: the image, and only the controls that currently do anything.
	 *
	 * The rule the old layout broke is that a visible, focusable control implies
	 * it affects something. With no image chosen, alt/fit/focal affect nothing;
	 * with `contain` or `natural`, the focal point affects nothing, because the
	 * whole image is shown. Those controls are removed from the DOM rather than
	 * merely dimmed, which also keeps them out of the tab order — `disabled`
	 * would do that too, but a disabled slider still reads as "a thing you could
	 * turn on", and there is nothing here to turn on.
	 */
	function mediaGroup( section, key, fields, values, readOnly ) {
		var wrap = h( 'div', { class: 'gcs-media', dataset: { mediaSlot: key, section: section } } );

		var has = function ( sfx ) { return !! fields[ key + sfx ]; };
		var val = function ( sfx ) { return values[ key + sfx ]; };

		function source() {
			// A slot with no visual-mode sibling (a plain photo slot, or the
			// legacy hero) has no second state: an image IS the media state.
			if ( ! has( 'VisualMode' ) ) { return values[ key ] ? 'media' : 'default'; }
			return 'media' === val( 'VisualMode' ) ? 'media' : 'default';
		}
		function fit() { return has( 'DisplayMode' ) ? ( val( 'DisplayMode' ) || 'natural' ) : 'natural'; }

		function rerender() {
			clear( wrap );
			var src = source();

			// The image control itself is always present; it carries the
			// default/custom/unusable explanation.
			wrap.appendChild( renderField( section, key, fields[ key ], values, readOnly, [ section, key ] ) );

			if ( 'default' === src ) {
				// Nothing else applies. No alt, no fit, no focal.
				return;
			}

			[ 'Alt', 'Decorative', 'DisplayMode' ].forEach( function ( sfx ) {
				if ( has( sfx ) ) {
					wrap.appendChild( renderField( section, key + sfx, fields[ key + sfx ], values, readOnly, [ section, key + sfx ] ) );
				}
			} );

			if ( has( 'FocalX' ) || has( 'FocalY' ) ) {
				if ( fitShowsFocal( fit() ) ) {
					wrap.appendChild( h( 'p', { class: 'gcs-media__note', text: 'Ảnh được cắt để lấp đầy khung. Chọn phần ảnh cần giữ lại.' } ) );
					if ( has( 'FocalX' ) ) {
						wrap.appendChild( focalRow( section, key + 'FocalX', fields[ key + 'FocalX' ], values, readOnly, [ 'Trái', 'Giữa', 'Phải' ] ) );
					}
					if ( has( 'FocalY' ) ) {
						wrap.appendChild( focalRow( section, key + 'FocalY', fields[ key + 'FocalY' ], values, readOnly, [ 'Trên', 'Giữa', 'Dưới' ] ) );
					}
				} else {
					wrap.appendChild( h( 'p', { class: 'gcs-media__note', text: 'Toàn bộ ảnh được hiển thị, không bị cắt — nên không cần chọn tâm ảnh.' } ) );
				}
			}
		}

		/*
		 * Source and fit change WHAT IS RELEVANT, so the group rebuilds itself
		 * when either moves. Without this, switching to `cover` would leave the
		 * focal sliders absent until the panel happened to be re-rendered.
		 */
		wrap.addEventListener( 'change', function ( e ) {
			var f = e.target.closest( '.gcs-field' );
			var name = f && f.dataset ? f.dataset.field : null;
			if ( name === key + 'VisualMode' || name === key + 'DisplayMode' ) {
				setTimeout( rerender, 0 );
			}
		} );

		// Picking an image is an instruction to use it (requirement 1): the
		// slot switches to `media` itself rather than leaving the editor to
		// discover a second control they must also flip.
		wrap.addEventListener( 'gcs:image-selected', function () {
			if ( has( 'VisualMode' ) && 'media' !== val( 'VisualMode' ) ) {
				setSectionValue( section, key + 'VisualMode', 'media' );
			}
			setTimeout( rerender, 0 );
		} );
		wrap.addEventListener( 'gcs:image-cleared', function () {
			if ( has( 'VisualMode' ) && 'default' !== val( 'VisualMode' ) ) {
				setSectionValue( section, key + 'VisualMode', 'default' );
			}
			setTimeout( rerender, 0 );
		} );

		rerender();
		return wrap;
	}

	/** A focal slider with its ends named, so 30 means something to a reader. */
	function focalRow( section, name, field, values, readOnly, ends ) {
		var row = renderField( section, name, field, values, readOnly, [ section, name ] );
		row.classList.add( 'gcs-field--focal' );
		row.appendChild( h( 'div', { class: 'gcs-focal__ends' }, [
			h( 'span', { text: ends[ 0 ] } ),
			h( 'span', { text: ends[ 1 ] } ),
			h( 'span', { text: ends[ 2 ] } ),
		] ) );
		return row;
	}

	/** Why a chosen attachment can no longer be published, in the editor's language. */
	var STATUS_TEXT = {
		missing: 'Ảnh đã bị xóa khỏi Thư viện Media.',
		blocked: 'Ảnh nằm trong danh sách chặn vì chứa dữ liệu nhạy cảm.',
		unsupported_mime: 'Định dạng không được hỗ trợ. Chỉ nhận JPEG, PNG hoặc WebP.',
		unavailable: 'Không thể truy cập attachment này.'
	};

	/**
	 * The media control, in three states the editor can tell apart at a glance.
	 *
	 * The old control had one shape for all of them: an empty thumbnail reading
	 * "Chưa chọn ảnh" beside a "Gỡ khỏi section" button. That said nothing about
	 * what the website is ACTUALLY showing — which, with no attachment, is the
	 * built-in mockup — and its remove button read as "delete this section".
	 * Worse, the button was never really hidden: `hidden` is defeated by
	 * WordPress's own `.wp-core-ui .button { display: inline-block }`, so the
	 * code believed it had hidden a control the user could still see and click.
	 *
	 *   DEFAULT   no attachment. Says the built-in mockup is live; offers only
	 *             "replace with an image". No remove button, no alt/focal noise.
	 *   CUSTOM    a usable attachment. Shows everything identifying it, and
	 *             offers a return to the mockup in those words.
	 *   UNUSABLE  an attachment that resolved but cannot be published. Names the
	 *             reason and states plainly that the public page is on the
	 *             mockup, so nobody thinks the site is broken.
	 */
	function imageField( id, section, name, field, values, readOnly, set ) {
		var image = values[ name ] || null;
		var wrap = h( 'div', { id: id, class: 'gcs-image' } );
		var preview = h( 'div', { class: 'gcs-image__preview' } );
		var info = h( 'div', { class: 'gcs-image__info' } );
		var choose = h( 'button', { type: 'button', class: 'button', disabled: readOnly } );
		var revert = h( 'button', {
			type: 'button', class: 'button', text: 'Quay về hình mô phỏng mặc định', disabled: readOnly,
			onClick: function () { image = null; set( null ); refresh(); wrap.dispatchEvent( new CustomEvent( 'gcs:image-cleared', { bubbles: true } ) ); }
		} );

		function siblingAlt() {
			var keys = Object.keys( values );
			var altKey = keys.filter( function ( k ) { return k.toLowerCase() === ( name + 'alt' ).toLowerCase(); } )[ 0 ];
			return altKey ? values[ altKey ] : null;
		}

		function refresh() {
			clear( preview );
			clear( info );

			var status = image ? ( image.attachmentStatus || 'ok' ) : null;
			var unusable = !!image && 'ok' !== status;

			if ( unusable ) {
				wrap.setAttribute( 'data-state', 'unusable' );
				preview.appendChild( h( 'div', { class: 'gcs-image__empty gcs-image__warn', text: 'Ảnh không dùng được' } ) );
				info.appendChild( h( 'div', { class: 'gcs-image__state gcs-image__warn', text: STATUS_TEXT[ status ] || STATUS_TEXT.unavailable } ) );
				if ( image.filename || image.attachmentId || image.id ) {
					info.appendChild( h( 'div', { class: 'gcs-image__meta', text: ( image.filename || '' ) + ' · ID ' + ( image.attachmentId || image.id ) } ) );
				}
				info.appendChild( h( 'div', { class: 'gcs-image__desc', text: 'Website hiện đang sử dụng hình mô phỏng mặc định.' } ) );
				choose.textContent = 'Chọn ảnh khác';
				revert.hidden = false;
			} else if ( image && image.url ) {
				wrap.setAttribute( 'data-state', 'custom' );
				preview.appendChild( h( 'img', { src: image.url, alt: '', loading: 'lazy' } ) );
				info.appendChild( h( 'div', { class: 'gcs-image__state', text: 'Đang sử dụng ảnh tùy chỉnh' } ) );
				info.appendChild( h( 'div', { class: 'gcs-image__meta', text: image.filename || image.url.split( '/' ).pop() } ) );
				info.appendChild( h( 'div', { class: 'gcs-image__meta', text: ( image.width || '?' ) + '×' + ( image.height || '?' ) + ' px · ID ' + ( image.attachmentId || image.id ) } ) );
				if ( image.mime ) {
					info.appendChild( h( 'div', { class: 'gcs-image__meta', text: image.mime + ( image.srcset ? ' · có srcset' : ' · không có bản responsive' ) } ) );
				}
				var alt = siblingAlt();
				info.appendChild( h( 'div', { class: alt ? 'gcs-image__meta' : 'gcs-image__meta gcs-image__warn', text: alt ? 'Alt: ' + alt : 'Chưa có alt (bắt buộc trừ khi đánh dấu trang trí).' } ) );
				choose.textContent = 'Chọn ảnh khác';
				revert.hidden = false;
			} else {
				wrap.setAttribute( 'data-state', 'default' );
				preview.appendChild( h( 'div', { class: 'gcs-image__mockup', text: 'Hình mô phỏng dựng sẵn' } ) );
				info.appendChild( h( 'div', { class: 'gcs-image__state', text: 'Đang sử dụng hình mô phỏng mặc định' } ) );
				info.appendChild( h( 'div', { class: 'gcs-image__desc', text: 'Hình mô phỏng được dựng sẵn đang hiển thị trên website. Bạn có thể chọn ảnh từ Thư viện Media để thay thế.' } ) );
				choose.textContent = 'Thay bằng hình ảnh';
				revert.hidden = true;
			}
		}

		choose.addEventListener( 'click', function () {
			if ( ! window.wp || ! wp.media ) {
				notice( 'error', 'Thư viện Media chưa sẵn sàng trên trang này.' );
				return;
			}
			var frame = wp.media( { title: field.label || 'Chọn ảnh', multiple: false, library: { type: 'image' }, button: { text: 'Dùng ảnh này' } } );
			frame.on( 'select', function () {
				var a = frame.state().get( 'selection' ).first().toJSON();
				api( 'media/check?ids=' + encodeURIComponent( a.id ) ).then( function ( rows ) {
					var r = ( rows || [] )[ 0 ];
					if ( ! r || ! r.ok || r.blocked ) {
						var why = '.';
						if ( r && r.blocked ) { why = ' (nằm trong danh sách chặn vì chứa dữ liệu nhạy cảm).'; }
						else if ( r && false === r.mimeOk ) { why = ' (định dạng ' + ( r.mime || 'không rõ' ) + ' không được hỗ trợ — chỉ JPEG, PNG, WebP).'; }
						notice( 'error', 'Ảnh này không được phép sử dụng' + why );
						return;
					}
					image = { id: r.id, url: r.url || a.url, width: r.width || a.width, height: r.height || a.height, filename: r.filename || a.filename, mime: r.mime };
					set( image );
					refresh();
					// Choosing an image IS choosing to use it.
					wrap.dispatchEvent( new CustomEvent( 'gcs:image-selected', { bubbles: true } ) );
				} ).catch( function ( err ) { notice( 'error', describeError( err ) ); } );
			} );
			frame.open();
		} );

		refresh();
		wrap.appendChild( preview );
		wrap.appendChild( info );
		wrap.appendChild( h( 'div', { class: 'gcs-image__actions' }, [ choose, revert ] ) );
		return wrap;
	}

	/* ───────────────────────── SEO tab ───────────────────────── */

	var SEO_FIELDS = [
		[ 'title', 'SEO title', 'text', 70 ],
		[ 'description', 'Meta description', 'textarea', 160 ],
		[ 'canonical', 'Canonical URL', 'url', null ],
		[ 'ogTitle', 'OG title', 'text', 95 ],
		[ 'ogDescription', 'OG description', 'textarea', 200 ],
		[ 'ogImage', 'OG image', 'image', null ],
		[ 'noindex', 'Không cho công cụ tìm kiếm lập chỉ mục (noindex)', 'toggle', null ],
	];

	function loadSeo() {
		// Same epoch as the content load: switching pages while the SEO tab is
		// fetching used to drop the previous page's metadata onto the new one.
		var token = { id: state.requestId, route: state.route };
		api( 'content/' + state.route + '/seo' ).then( function ( body ) {
			if ( ! owns( token ) ) {
				return;
			}
			state.seo = body || {};
			if ( 'seo' === state.tab ) {
				renderEditor( false );
			}
		} ).catch( function ( err ) {
			if ( ( err && err.aborted ) || ! owns( token ) ) {
				return;
			}
			notice( 'error', describeError( err ) );
		} );
	}

	function renderSeo( container ) {
		if ( ! state.seo ) {
			container.appendChild( h( 'p', { class: 'gcs-empty', text: 'Đang tải SEO…' } ) );
			return;
		}
		var seo = state.seo;
		var readOnly = ! isEditable( state.page );
		container.appendChild( h( 'p', { class: 'gcs-seo__managed', text: 'Nguồn quản lý: ' + ( 'rank-math' === seo.managedBy ? 'Rank Math (đồng bộ với metadata Rank Math của trang)' : 'Content Studio' ) } ) );
		var values = seo;
		SEO_FIELDS.forEach( function ( f ) {
			var key = f[ 0 ], field = { type: f[ 2 ], label: f[ 1 ], maxLen: f[ 3 ] };
			var ro = readOnly || ( 'noindex' === key && ! ( cfg.canManage || seo.canEditNoindex ) );
			if ( 'noindex' === key ) {
				field.help = ro ? 'Chỉ Administrator được thay đổi.' : 'Cẩn trọng: bật sẽ ẩn trang khỏi Google.';
			}
			container.appendChild( renderField( '__seo', key, field, values, ro, [ '__seo', key ], function ( v ) {
				seo[ key ] = v;
				state.seoDirty = true;
				refreshDirtyUi();
			} ) );
		} );
	}

	function saveSeo() {
		var payload = {};
		SEO_FIELDS.forEach( function ( f ) { payload[ f[ 0 ] ] = state.seo[ f[ 0 ] ]; } );
		return api( 'content/' + state.route + '/seo', { method: 'POST', body: payload } ).then( function () {
			state.seoDirty = false;
			refreshDirtyUi();
			notice( 'success', 'Đã lưu SEO.' );
		} );
	}

	/* ───────────────────────── actions ───────────────────────── */

	function renderActions() {
		var page = state.page;
		var bar = h( 'div', { class: 'gcs-actions' } );
		if ( ! isEditable( page ) ) {
			bar.appendChild( h( 'span', { class: 'gcs-actions__note', text: statusLabelOf( page ) } ) );
			return bar;
		}
		bar.appendChild( h( 'button', { type: 'button', class: 'button', text: i18n( 'saveDraft', 'Lưu bản nháp' ), onClick: onSaveDraft } ) );
		if ( cfg.canPublish ) {
			bar.appendChild( h( 'button', { type: 'button', class: 'button button-primary gcs-btn-brand', 'data-gcs-action': 'publish', 'aria-busy': 'false', text: i18n( 'publish', 'Cập nhật website' ), onClick: onPublish } ) );
			bar.appendChild( h( 'button', { type: 'button', class: 'button', text: i18n( 'revert', 'Hoàn tác' ), onClick: onRevert } ) );
		}
		bar.appendChild( h( 'button', { type: 'button', class: 'button-link gcs-link-danger', text: 'Huỷ bản nháp', onClick: onDiscard } ) );
		bar.appendChild( h( 'span', { class: 'gcs-actions__spacer' } ) );
		bar.appendChild( h( 'a', { class: 'button-link', href: pageUrl( page ), target: '_blank', rel: 'noopener', text: 'Mở trang công khai' } ) );
		return bar;
	}

	/**
	 * Disable the action bar while a write is in flight.
	 *
	 * The publish button keeps a visible label throughout — it swaps to
	 * "Đang cập nhật…" and carries aria-busy so screen readers announce the
	 * state. It must never become an unlabelled purple rectangle.
	 */
	function setBusy( busy ) {
		state.busy = busy;
		midEl.querySelectorAll( '.gcs-actions button' ).forEach( function ( b ) { b.disabled = busy; } );
		var pub = midEl.querySelector( '.gcs-actions [data-gcs-action="publish"]' );
		if ( pub ) {
			var idle = i18n( 'publish', 'Cập nhật website' );
			var busyLabel = i18n( 'publishing', 'Đang cập nhật…' );
			pub.textContent = busy ? busyLabel : idle;
			pub.setAttribute( 'aria-label', busy ? busyLabel : idle );
			pub.setAttribute( 'aria-busy', busy ? 'true' : 'false' );
		}
	}

	function applyMeta( meta ) {
		if ( ! meta ) {
			return;
		}
		state.meta = meta;
		state.version = meta.version || state.version;
		state.listMeta[ state.route ] = meta;
	}

	function showFieldErrors( errs ) {
		state.errors = {};
		var firstSection = null;
		errs.forEach( function ( code ) {
			var parts = String( code ).split( ':' );
			var kind = parts[ 0 ], key = ( parts[ 1 ] || '' ).split( '.' )[ 0 ]; // "cards.2.title" → "cards"
			var detail = ( parts[ 1 ] || '' ).indexOf( '.' ) !== -1 ? ' (mục ' + ( parseInt( parts[ 1 ].split( '.' )[ 1 ], 10 ) + 1 ) + ')' : '';
			var section = null;
			( state.page.sections || [] ).forEach( function ( s ) {
				if ( s.fields && s.fields[ key ] ) { section = section || s.key; }
			} );
			if ( ! section && state.dirty ) {
				section = state.section;
			}
			if ( ! section ) {
				return;
			}
			state.errors[ section ] = state.errors[ section ] || {};
			state.errors[ section ][ key ] = errorMessage( kind ) + detail;
			firstSection = firstSection || section;
		} );
		if ( firstSection ) {
			state.section = firstSection;
		}
		renderEditor( false );
	}

	function errorMessage( kind ) {
		return {
			required: 'Trường bắt buộc.',
			missing: 'Thiếu giá trị.',
			too_long: 'Vượt quá độ dài cho phép.',
			invalid_url: 'URL không hợp lệ (chỉ http(s), đường dẫn nội bộ, #, tel:, mailto:).',
			invalid_list: 'Danh sách không hợp lệ.',
			invalid_image: 'Ảnh không hợp lệ hoặc không thuộc Media Library.',
			missing_attachment: 'Ảnh đã bị xóa khỏi Media Library.',
			unsupported_mime: 'Định dạng ảnh không được phép (chỉ JPEG, PNG, WebP).',
			blocked_image: 'Ảnh nằm trong danh sách chặn (dữ liệu nhạy cảm).',
			blocked_media: 'Ảnh nằm trong danh sách chặn (dữ liệu nhạy cảm).',
			invalid_item: 'Mục không hợp lệ.',
			unknown_section: 'Section không còn tồn tại trong manifest.',
			no_draft: 'Chưa có bản nháp để cập nhật.',
			storage_failed: 'Không lưu được vào cơ sở dữ liệu.',
			invalid_option: 'Giá trị không nằm trong danh sách cho phép.',
			too_many: 'Quá số mục cho phép.',
			invalid_html: 'Nội dung định dạng không hợp lệ.',
			// The server refused this field as already-corrupted text — see
			// class-mojibake.php. It is deliberately not "repaired" for the
			// editor: guessing which word a broken escape used to be is how
			// wrong content gets published with confidence.
			mojibake: 'Chữ bị hỏng mã hoá (ví dụ "u1ed5" thay vì "ổ"). Hãy dán lại văn bản gốc.',
		}[ kind ] || ( 'Không hợp lệ: ' + kind.replace( /_/g, ' ' ) );
	}

	function handleWriteError( err, retry ) {
		if ( 409 === err.status ) {
			applyMeta( err.data && err.data.meta );
			notice( 'error', describeError( err ), [ { label: 'Tải lại trang này', onClick: function () { state.dirty = {}; state.seoDirty = false; loadPage( state.route ); } } ] );
			return;
		}
		if ( 422 === err.status ) {
			showFieldErrors( errorsOf( err ) );
			notice( 'error', describeError( err ) );
			return;
		}
		notice( 'error', describeError( err ), retry ? [ { label: 'Thử lại', onClick: retry } ] : [] );
	}

	/**
	 * What a save sends for one section: the keys the stored row already has,
	 * plus the keys the editor actually changed — never the rest of the
	 * defaults.
	 *
	 * `state.values` is defaults ⊕ published ⊕ draft so the form has something
	 * to show for every field. Sending all of it wrote every default the row
	 * did not hold into the row the first time anyone saved the section: a
	 * child layer the editor never opened came back with `…Decorative: false`
	 * it had never had. A missing key and its default render the same, but
	 * they are not the same stored value, and a save must not turn one into
	 * the other behind the editor's back.
	 *
	 * A section with no stored row is the exception: it is being created, and
	 * the server enforces `required` on the whole payload, so it is sent whole
	 * exactly as before.
	 */
	function draftPayload( key ) {
		var values = state.values[ key ] || {};
		var stored = state.draft[ key ] || state.published[ key ];
		if ( ! stored || ! Object.keys( stored ).length ) {
			return clone( values );
		}
		var out = {};
		Object.keys( stored ).concat( Object.keys( state.touched[ key ] || {} ) ).forEach( function ( k ) {
			if ( Object.prototype.hasOwnProperty.call( values, k ) ) {
				out[ k ] = clone( values[ k ] );
			}
		} );
		return out;
	}

	/** Saves every dirty section sequentially (draft endpoint is per section). */
	function saveDirtySections() {
		var sections = Object.keys( state.dirty );
		var p = Promise.resolve();
		sections.forEach( function ( key ) {
			p = p.then( function () {
				var fields = draftPayload( key );
				return api( 'content/' + state.route + '/draft', { method: 'POST', body: { section: key, fields: fields, baseVersion: state.version } } ).then( function ( body ) {
					applyMeta( body.meta );
					state.draft[ key ] = fields;
					delete state.dirty[ key ];
					delete state.touched[ key ];
				} );
			} );
		} );
		return p;
	}

	function onSaveDraft() {
		if ( state.busy ) {
			return;
		}
		setBusy( true );
		var chain = saveDirtySections();
		if ( state.seoDirty ) {
			chain = chain.then( saveSeo );
		}
		chain.then( function () {
			setBusy( false );
			notice( 'success', 'Đã lưu bản nháp. Website công khai chưa thay đổi.' );
			renderEditor( false );
			refreshPageChips();
		} ).catch( function ( err ) {
			setBusy( false );
			handleWriteError( err, onSaveDraft );
		} );
	}

	function onPublish() {
		if ( state.busy || ! cfg.canPublish ) {
			return;
		}
		var changed = [];
		( state.page.sections || [] ).forEach( function ( s ) {
			if ( JSON.stringify( state.values[ s.key ] ) !== JSON.stringify( Object.assign( clone( s.defaults || {} ), state.published[ s.key ] || {} ) ) ) {
				changed.push( s.label );
			}
		} );
		var body = h( 'div', {}, [
			h( 'p', { class: 'gcs-modal__warn', text: i18n( 'confirmPublish', 'Nội dung này sẽ được hiển thị ngay trên website.' ) } ),
			h( 'p', { text: 'Trang: ' + state.page.label + ' (' + state.page.path + ')' } ),
			h( 'p', { text: 'Section thay đổi: ' + ( changed.join( ', ' ) || '(không có thay đổi so với bản đang xuất bản)' ) } ),
		] );
		modal( {
			title: i18n( 'publish', 'Cập nhật website' ),
			body: body,
			buttons: [ { label: 'Huỷ' }, { label: i18n( 'publish', 'Cập nhật website' ), primary: true, onClick: function ( close ) { close(); doPublish(); } } ],
		} );
	}

	function doPublish() {
		setBusy( true );
		saveDirtySections()
			.then( function () { return state.seoDirty ? saveSeo() : null; } )
			.then( function () { return api( 'content/' + state.route + '/publish', { method: 'POST', body: { baseVersion: state.version } } ); } )
			.then( function ( body ) {
				applyMeta( body.meta );
				// What the server now publishes is the stored row, not the form's
				// defaults-merged view of it — see draftPayload().
				( state.page.sections || [] ).forEach( function ( s ) {
					if ( state.draft[ s.key ] ) { state.published[ s.key ] = clone( state.draft[ s.key ] ); }
				} );
				state.draft = {};
				state.dirty = {};
				setBusy( false );
				renderEditor( false );
				refreshPageChips();
				var url = body.publicUrl || pageUrl( state.page );
				var link = h( 'a', { href: url, target: '_blank', rel: 'noopener', text: i18n( 'viewUpdated', 'Xem trang vừa cập nhật' ) } );
				clear( noticeEl );
				noticeEl.appendChild( h( 'div', { class: 'gcs-notice gcs-notice--success', role: 'status' }, [ h( 'span', { text: 'Đã cập nhật website. ' } ), link ] ) );
				loadPreview();
			} )
			.catch( function ( err ) {
				setBusy( false );
				handleWriteError( err, null );
			} );
	}

	function onDiscard() {
		confirmModal( 'Huỷ bản nháp', 'Bản nháp trên máy chủ và các thay đổi chưa lưu sẽ bị bỏ. Website công khai không đổi.', 'Huỷ bản nháp', function () {
			setBusy( true );
			api( 'content/' + state.route + '/discard-draft', { method: 'POST' } ).then( function () {
				state.dirty = {};
				state.seoDirty = false;
				setBusy( false );
				loadPage( state.route );
			} ).catch( function ( err ) { setBusy( false ); handleWriteError( err, null ); } );
		} );
	}

	/* ───────────────────────── revisions (Hoàn tác) ───────────────────────── */

	function onRevert() {
		if ( state.busy ) {
			return;
		}
		var revToken = { id: state.requestId, route: state.route };
		api( 'content/' + state.route + '/revisions' ).then( function ( revisions ) {
			if ( ! owns( revToken ) ) {
				return;
			}
			var list = h( 'ul', { class: 'gcs-revisions', role: 'list' } );
			if ( ! revisions || ! revisions.length ) {
				list.appendChild( h( 'li', { text: 'Chưa có phiên bản nào.' } ) );
			}
			( revisions || [] ).forEach( function ( r ) {
				var row = h( 'li', { class: 'gcs-revisions__row' + ( r.isPublished ? ' is-published' : '' ) }, [
					h( 'div', { class: 'gcs-revisions__meta' }, [
						h( 'strong', { text: '#' + r.id + ( r.isPublished ? ' · đang xuất bản' : '' ) } ),
						h( 'div', { text: formatDate( r.date ) + ' · ' + ( r.author || '—' ) + ( r.summary ? ' · ' + r.summary : '' ) } ),
					] ),
					h( 'div', { class: 'gcs-revisions__btns' }, [
						h( 'button', { type: 'button', class: 'button button-small', text: 'Xem trước', onClick: function () {
							state.previewRevision = r.id;
							loadPreview();
							// Queued behind loadPreview()'s own 'loading' state,
							// which would otherwise overwrite this line.
							setTimeout( function () { setPreviewState( 'loading' ); previewStatus.appendChild( h( 'span', { text: ' Đang xem phiên bản #' + r.id + ' (chỉ đọc).' } ) ); }, 0 );
						} } ),
						r.isPublished ? null : h( 'button', { type: 'button', class: 'button button-small button-primary gcs-btn-brand', text: 'Khôi phục bản này', onClick: function () { confirmRestore( r.id ); } } ),
					] ),
				] );
				list.appendChild( row );
			} );
			var panel = h( 'div', { class: 'gcs-revert' }, [
				h( 'p', { text: 'Chọn một phiên bản, xem trước ở khung bên phải, rồi xác nhận khôi phục. Khôi phục sẽ xuất bản lại phiên bản đó lên website.' } ),
				list,
			] );
			modal( { title: i18n( 'revert', 'Hoàn tác' ), body: panel, buttons: [ { label: 'Đóng', onClick: function ( close ) { close(); state.previewRevision = null; loadPreview(); } } ] } );
		} ).catch( function ( err ) { notice( 'error', describeError( err ) ); } );
	}

	function confirmRestore( id ) {
		modal( {
			title: 'Khôi phục phiên bản #' + id,
			body: h( 'p', { class: 'gcs-modal__warn', text: i18n( 'confirmPublish', 'Nội dung này sẽ được hiển thị ngay trên website.' ) } ),
			buttons: [ { label: 'Huỷ' }, { label: 'Khôi phục và cập nhật website', primary: true, onClick: function ( close ) {
				close();
				setBusy( true );
				api( 'content/' + state.route + '/restore/' + id, { method: 'POST', body: { baseVersion: state.version } } ).then( function ( body ) {
					applyMeta( body.meta );
					state.previewRevision = null;
					state.dirty = {};
					setBusy( false );
					notice( 'success', 'Đã khôi phục phiên bản #' + id + '.', [] );
					loadPage( state.route );
				} ).catch( function ( err ) { setBusy( false ); handleWriteError( err, null ); } );
			} } ],
		} );
	}

	/* ───────────────────────── right: preview ───────────────────────── */

	/**
	 * Preview canvas.
	 *
	 * The iframe ALWAYS keeps its logical viewport (1440 / 768 / 390 CSS px) so
	 * the page inside answers the same media queries it would on a real device.
	 * Fitting it into a narrower admin column is done with a CSS transform on
	 * the iframe, never by shrinking the iframe's width — resizing the iframe
	 * would change which breakpoints the page sees, so "Desktop 1440" would
	 * stop being desktop 1440.
	 *
	 *   .gcs-preview__frame-wrap   scroll container; its width is what we fit into
	 *     .gcs-preview__canvas     sized to logical × scale, so layout reserves
	 *                              the SCALED box and no phantom gap appears
	 *       iframe                 logical size + transform: scale(s)
	 *
	 *   scale = min( availableWidth / logicalWidth, 1 )   // never magnifies
	 */

	var frame, previewStatus, viewportBtns = [], zoomBtns = [], previewCanvas,
		previewWrap, fullscreenBtn, previewObserver;

	/** Logical device sizes. Height matters: the page inside sees it as the viewport. */
	var LOGICAL = {
		desktop: { w: 1440, h: 900 },
		tablet: { w: 768, h: 1024 },
		mobile: { w: 390, h: 844 },
	};

	function logicalSize() {
		var base = LOGICAL[ state.viewport ] || LOGICAL.desktop;
		// cfg.viewports is the authority on width; height stays a sane device height.
		var w = ( cfg.viewports && cfg.viewports[ state.viewport ] ) || base.w;
		return { w: w, h: base.h };
	}

	/** Usable width inside the scroll container, excluding its padding. */
	function availableWidth() {
		if ( ! previewWrap ) {
			return 0;
		}
		var cs = window.getComputedStyle( previewWrap );
		var pad = parseFloat( cs.paddingLeft || 0 ) + parseFloat( cs.paddingRight || 0 );
		return Math.max( 0, previewWrap.clientWidth - pad );
	}

	/**
	 * Default zoom when a viewport is selected.
	 *
	 * Numerically 'fit' already caps at 1, so a 390px frame in a wide column
	 * renders at 100% either way — this only decides which toolbar button reads
	 * as active, which is what a non-technical user goes by.
	 */
	function defaultZoomFor( viewport ) {
		if ( 'mobile' === viewport ) {
			return availableWidth() >= ( ( cfg.viewports && cfg.viewports.mobile ) || 390 ) ? 1 : 'fit';
		}
		return 'fit';
	}

	function currentScale() {
		var logical = logicalSize();
		if ( 'fit' === state.zoom ) {
			var avail = availableWidth();
			if ( ! avail ) {
				return 1;
			}
			return Math.min( avail / logical.w, 1 );
		}
		return Number( state.zoom ) || 1;
	}


	function applyViewport() {
		if ( ! frame || ! previewCanvas ) {
			return;
		}
		var logical = logicalSize();
		var scale = currentScale();

		// THE FRAME IS THE DEVICE, NOT THE DOCUMENT.
		//
		// It used to be stretched to the measured document height so the whole
		// page showed as one long thumbnail. That cannot work, because an
		// iframe's viewport height IS its element height: `100vh` inside the
		// frame resolves to whatever we set here. The homepage hero is
		// `min-h-screen`, so stretching the frame stretched the hero by exactly
		// as much, and everything below it was pushed out of sight.
		//
		// Measured on the live install before this fix: frame 18759px, hero
		// 18759px, document 36586px. The hero alone filled the entire visible
		// frame and the other twelve sections sat below the fold — which is why
		// the preview read as "header, then nothing". The old measurement had
		// already been taught to measure at the logical height so the NUMBER
		// stopped running away, but applying that number re-inflated the hero,
		// so the picture was wrong even though the arithmetic had settled.
		//
		// A device preview is supposed to be a 1440x900 window, so that is what
		// the frame now is. `100vh` means 900px here exactly as it does on a
		// real screen, the hero is its true height, and the rest of the page is
		// reached by scrolling inside the frame — the same way a visitor reaches
		// it. Nothing is scaled away and nothing is hidden.
		frame.style.width = logical.w + 'px';
		frame.style.height = logical.h + 'px';
		frame.style.transform = 'scale(' + scale + ')';
		frame.style.transformOrigin = 'top left';

		// Canvas takes the scaled box, so no phantom whitespace and no h-scroll.
		previewCanvas.style.width = Math.round( logical.w * scale ) + 'px';
		previewCanvas.style.height = Math.round( logical.h * scale ) + 'px';

		viewportBtns.forEach( function ( b ) {
			var on = b.dataset.viewport === state.viewport;
			b.classList.toggle( 'is-active', on );
			b.setAttribute( 'aria-pressed', on ? 'true' : 'false' );
		} );
		zoomBtns.forEach( function ( b ) {
			var on = String( b.dataset.zoom ) === String( state.zoom );
			b.classList.toggle( 'is-active', on );
			b.setAttribute( 'aria-pressed', on ? 'true' : 'false' );
		} );

		if ( previewCanvas ) {
			previewCanvas.setAttribute( 'data-scale', String( Math.round( scale * 1000 ) / 1000 ) );
			previewCanvas.setAttribute( 'data-logical-width', String( logical.w ) );
		}
	}

	function setViewport( viewport ) {
		state.viewport = viewport;
		state.zoom = defaultZoomFor( viewport );
		applyViewport();
	}

	function setZoom( zoom ) {
		state.zoom = zoom;
		applyViewport();
	}

	/**
	 * Fullscreen.
	 *
	 * Implemented as a class on the EXISTING preview column rather than by
	 * moving the iframe into a new container: re-parenting an iframe reloads
	 * its document, which would drop the unsaved edits already pushed into the
	 * preview. Nothing is saved or published here.
	 */
	function setFullscreen( on ) {
		state.fullscreen = !! on;
		rightEl.classList.toggle( 'is-fullscreen', state.fullscreen );
		document.body.classList.toggle( 'gcs-preview-locked', state.fullscreen );
		if ( fullscreenBtn ) {
			fullscreenBtn.setAttribute( 'aria-pressed', state.fullscreen ? 'true' : 'false' );
			fullscreenBtn.textContent = state.fullscreen ? 'Thoát toàn màn hình' : 'Toàn màn hình';
		}
		// The available width changed, so a Fit scale must be recomputed.
		window.requestAnimationFrame( applyViewport );
		if ( ! state.fullscreen && fullscreenBtn ) {
			fullscreenBtn.focus();
		}
	}

	function renderPreviewShell() {
		clear( rightEl );
		rightEl.classList.remove( 'is-fullscreen' );

		var bar = h( 'div', { class: 'gcs-preview__bar' } );

		var vp = h( 'div', { class: 'gcs-preview__viewports', role: 'group', 'aria-label': 'Kích thước xem trước' } );
		viewportBtns = [];
		[ [ 'desktop', 'Desktop' ], [ 'tablet', 'Tablet' ], [ 'mobile', 'Mobile' ] ].forEach( function ( v ) {
			var b = h( 'button', {
				type: 'button', class: 'button button-small', 'aria-pressed': 'false',
				text: v[ 1 ] + ' ' + ( ( cfg.viewports && cfg.viewports[ v[ 0 ] ] ) || LOGICAL[ v[ 0 ] ].w ),
				dataset: { viewport: v[ 0 ] },
				onClick: function () { setViewport( v[ 0 ] ); },
			} );
			viewportBtns.push( b );
			vp.appendChild( b );
		} );
		bar.appendChild( vp );

		var zoomRow = h( 'div', { class: 'gcs-preview__zoom', role: 'group', 'aria-label': 'Tỷ lệ hiển thị' } );
		zoomBtns = [];
		[ [ 'fit', 'Fit' ], [ 0.5, '50%' ], [ 0.75, '75%' ], [ 1, '100%' ] ].forEach( function ( z ) {
			var b = h( 'button', {
				type: 'button', class: 'button button-small', 'aria-pressed': 'false',
				text: z[ 1 ], dataset: { zoom: String( z[ 0 ] ) },
				onClick: function () { setZoom( z[ 0 ] ); },
			} );
			zoomBtns.push( b );
			zoomRow.appendChild( b );
		} );
		bar.appendChild( zoomRow );

		fullscreenBtn = h( 'button', {
			type: 'button', class: 'button button-small', 'aria-pressed': 'false',
			text: 'Toàn màn hình',
			onClick: function () { setFullscreen( ! state.fullscreen ); },
		} );

		bar.appendChild( h( 'div', { class: 'gcs-preview__tools' }, [
			fullscreenBtn,
			/*
			 * B6 — Refresh reloads the CURRENT route and mints a fresh frame
			 * instance, so the reply is attributable to this load. Unsaved
			 * edits survive: they live in `state.values` and are pushed again
			 * on the new handshake, never read back from the frame.
			 */
			h( 'button', { type: 'button', class: 'button button-small', text: 'Refresh Preview', onClick: function () {
				if ( ! state.route ) {
					return;
				}
				resetPreviewForRoute();
				loadPreview();
			} } ),
			h( 'button', { type: 'button', class: 'button button-small', text: 'Mở tab mới', onClick: function () { var u = previewUrl(); if ( u ) { window.open( u, '_blank', 'noopener' ); } } } ),
		] ) );
		rightEl.appendChild( bar );

		previewWrap = h( 'div', { class: 'gcs-preview__frame-wrap' } );
		previewCanvas = h( 'div', { class: 'gcs-preview__canvas' } );
		frame = h( 'iframe', { class: 'gcs-preview__frame', title: 'Xem trước website', sandbox: 'allow-scripts allow-same-origin allow-forms allow-popups' } );
		frame.addEventListener( 'load', function () {
			/*
			 * `load` means the DOCUMENT arrived. It says nothing about whether
			 * the page RENDERED — a header above an empty body fires this event
			 * exactly as happily, which is why the previous "Preview sẵn sàng."
			 * here was the bug rather than a report of it. Readiness is decided
			 * in the message handler, against the document itself.
			 */
			applyViewport();
			// The document keeps growing as lazy routes settle; re-measure a few times.
			[ 150, 600, 1500 ].forEach( function ( ms ) { setTimeout( applyViewport, ms ); } );

			if ( ! state.desiredSrc || 'about:blank' === state.desiredSrc ) {
				return;
			}
			/*
			 * Compare the DOCUMENT's address, not the `src` attribute: the
			 * attribute already reads as the new URL while the frame is still
			 * showing about:blank, so an attribute comparison always agrees
			 * with itself and detects nothing. What is being checked is whether
			 * the navigation that just finished actually delivered the document
			 * that was asked for — if not, the assignment was lost to a racing
			 * navigation and is re-asserted.
			 */
			var landed = '';
			try {
				landed = frame.contentWindow.location.href;
			} catch ( e ) {
				landed = '';
			}
			if ( 'about:blank' === landed ) {
				frame.setAttribute( 'src', state.desiredSrc );
				return;
			}

			/*
			 * A shell too old to announce itself would otherwise leave the
			 * column on "Đang tải…" for ever. Give it a moment to speak, then
			 * fall back to inspecting the document directly — same verdict,
			 * reached without the handshake.
			 */
			/*
			 * KEEP LOOKING UNTIL THE DEADLINE, don't look once.
			 *
			 * This used to inspect a single time at 2.5s and call whatever it
			 * saw final. A route whose chunk is still arriving has an empty
			 * document at that instant, so it was declared broken — and then
			 * rendered perfectly a moment later, leaving "Không thể tải bản xem
			 * trước (CS-PRV-EMPTY: 0 section(s), 0 chars)" on screen above a
			 * working page. The UI audit found this on 18 of 38 routes; the
			 * heavier the route, the likelier it was.
			 *
			 * Polling to the same deadline the timeout already uses means a slow
			 * route is simply slow, and only a route that never renders is
			 * reported as an error. `previewFallbackTimer` is cleared whenever
			 * the route changes, so a late verdict cannot land on a new frame.
			 */
			if ( state.previewFallbackTimer ) {
				clearInterval( state.previewFallbackTimer );
			}
			var fallbackStarted = Date.now();
			var frameAtStart = state.frameInstanceId;
			state.previewFallbackTimer = setInterval( function () {
				if ( state.previewReady || state.previewRoute !== state.route || state.frameInstanceId !== frameAtStart ) {
					clearInterval( state.previewFallbackTimer );
					state.previewFallbackTimer = null;
					return;
				}
				var seen = inspectPreviewDocument();
				if ( seen.ok ) {
					clearInterval( state.previewFallbackTimer );
					state.previewFallbackTimer = null;
					state.previewReady = true;
					if ( state.previewTimeout ) {
						clearTimeout( state.previewTimeout );
						state.previewTimeout = null;
					}
					setPreviewState( isEditable( state.page ) ? 'ready' : 'review' );
					Object.keys( state.values ).forEach( function ( key ) {
						post( { type: 'preview-update', section: key, fields: sectionValues( key ) } );
					} );
					if ( state.section ) {
						sendFocus( state.section );
					}
					return;
				}
				if ( Date.now() - fallbackStarted >= PREVIEW_TIMEOUT_MS ) {
					clearInterval( state.previewFallbackTimer );
					state.previewFallbackTimer = null;
					setPreviewState( 'error', seen.code, seen.detail );
				}
			}, 400 );
		} );
		previewCanvas.appendChild( frame );
		previewWrap.appendChild( previewCanvas );
		rightEl.appendChild( previewWrap );

		previewStatus = h( 'div', { class: 'gcs-preview__status', 'aria-live': 'polite', text: 'Chọn trang để xem trước.' } );
		rightEl.appendChild( previewStatus );

		// A Fit scale depends on the column width, so track it.
		if ( previewObserver ) {
			previewObserver.disconnect();
		}
		if ( window.ResizeObserver ) {
			previewObserver = new window.ResizeObserver( function () { applyViewport(); } );
			previewObserver.observe( previewWrap );
		}

		state.zoom = defaultZoomFor( state.viewport );
		applyViewport();
	}

	function previewUrl() {
		if ( ! state.route ) {
			return '';
		}
		var nonce = cfg.previewNonces && cfg.previewNonces[ state.route ];
		var params = new URLSearchParams( {
			gcalls_content_preview: '1',
			route: state.route,
			section: state.section || ( state.page.sections[ 0 ] && state.page.sections[ 0 ].key ) || '',
			_wpnonce: nonce || '',
			/*
			 * B4 — the frame instance this document belongs to. `event.source
			 * === frame.contentWindow` is NOT sufficient on its own: a
			 * same-origin navigation reuses the WindowProxy, so the previous
			 * DOCUMENT in the same iframe passes that check and its
			 * `preview-ready` would be accepted for the new route. The id is
			 * minted per load, travels in the URL, and must come back.
			 */
			frame: state.frameInstanceId || '',
		} );
		if ( state.previewRevision ) {
			params.set( 'revision', String( state.previewRevision ) );
		}
		// The preview document is served on the route's OWN path so the React
		// router renders that route (a preview on "/" would always show Home).
		var routePath = ( state.page && state.page.path ) || '/';
		return ( cfg.homeUrl || '/' ).replace( /\/$/, '' ) + routePath + '?' + params.toString();
	}

	/**
	 * Clears the preview so no route is ever shown under another route's name.
	 *
	 * Called the moment a different page is selected, before its content has
	 * arrived: until then the frame still holds the PREVIOUS route's document,
	 * and leaving it visible is the same lie as leaving the previous page's
	 * fields in the editor.
	 */
	function resetPreviewForRoute() {
		state.previewReady = false;
		state.frameInstanceId = null;
		if ( state.previewTimeout ) {
			clearTimeout( state.previewTimeout );
			state.previewTimeout = null;
		}
		// The previous route's poll must not deliver its verdict onto this one.
		if ( state.previewFallbackTimer ) {
			clearInterval( state.previewFallbackTimer );
			state.previewFallbackTimer = null;
		}
		setFrameSrc( 'about:blank' );
		setPreviewState( 'loading' );
	}

	/**
	 * The ONE place the preview iframe's `src` is assigned.
	 *
	 * Blanking the frame on a route change and then assigning the real URL a
	 * task later is two navigations racing each other, and the second one can
	 * be lost: measured on `/gcalls-plus-webphone/`, where the frame stayed on
	 * about:blank and the column sat on "Đang tải bản xem trước…" until the
	 * 20-second timeout. Recording the INTENDED url and re-asserting it when a
	 * load lands on the wrong document makes the sequence converge rather than
	 * depend on which navigation wins.
	 */
	function setFrameSrc( url ) {
		state.desiredSrc = url;
		if ( frame ) {
			frame.setAttribute( 'src', url );
		}
	}

	function loadPreview() {
		if ( ! frame || ! state.route ) {
			return;
		}
		state.previewReady = false;
		state.frameInstanceId = uid( 'frame' );
		state.previewRoute = state.route;
		if ( state.previewTimeout ) {
			clearTimeout( state.previewTimeout );
		}
		/*
		 * A preview that never announces itself must not sit on "Đang tải…"
		 * for ever. On expiry the reader is told, and offered the two things
		 * that actually help: try again, or open the public page.
		 */
		state.previewTimeout = setTimeout( function () {
			if ( ! state.previewReady ) {
				setPreviewState( 'error', 'CS-PRV-TIMEOUT' );
			}
		}, PREVIEW_TIMEOUT_MS );
		setPreviewState( 'loading' );
		setFrameSrc( previewUrl() );
	}

	function schedulePreview( section ) {
		if ( state.previewTimer ) {
			clearTimeout( state.previewTimer );
		}
		state.previewTimer = setTimeout( function () { sendUpdate( section ); }, PREVIEW_DEBOUNCE_MS );
	}

	/**
	 * Every outgoing message carries its full identity (contract §4).
	 *
	 * `pageId` is the route KEY and `route` the route PATH — both, because the
	 * receiver indexes overrides by path while the editor reasons in keys, and
	 * a mismatch between the two is exactly the kind of drift worth failing on
	 * rather than papering over.
	 */
	function post( message ) {
		if ( ! frame || ! frame.contentWindow || state.previewRevision || ! state.page ) {
			return;
		}
		var envelope = {
			source: 'gcalls-content-studio',
			protocolVersion: PROTOCOL_VERSION,
			pageId: state.route,
			route: state.page.path,
			frameInstanceId: state.frameInstanceId,
			version: state.version,
		};
		Object.keys( message ).forEach( function ( k ) { envelope[ k ] = message[ k ]; } );
		frame.contentWindow.postMessage( envelope, window.location.origin );
	}

	function sendUpdate( section ) {
		if ( ! section || ! state.page ) {
			return;
		}
		post( { type: 'preview-update', section: section, fields: sectionValues( section ) } );
		// Only annotate a preview that is genuinely showing something; saying
		// "updated at 19:42" over a blank frame is how the old status line hid
		// the failure it was supposed to report.
		if ( state.previewReady ) {
			setPreviewState( isEditable( state.page ) ? 'ready' : 'review', null, 'cập nhật lúc ' + new Date().toLocaleTimeString() );
		}
	}

	function sendFocus( section ) {
		if ( ! state.page ) {
			return;
		}
		var focusDef = ( state.page.sections || [] ).filter( function ( s ) { return s.key === section; } )[ 0 ];
		post( { type: 'preview-focus', section: section, selector: focusDef ? focusDef.previewSelector : undefined } );
	}

	/**
	 * Is the preview document actually SHOWING the page, or merely loaded?
	 *
	 * This is the whole of B5. The old code declared readiness from the
	 * iframe's `load` event, which fires just as happily for a document with a
	 * header and an empty body — the reported failure exactly. The preview is
	 * same-origin, so instead of taking the frame's word for it, look:
	 * header, main, footer, and real content inside main.
	 *
	 * A cross-origin document (misconfigured public URL) throws here; that is
	 * reported as its own error code rather than silently counted as ready.
	 */
	function inspectPreviewDocument() {
		if ( ! frame ) {
			return { ok: false, code: 'CS-PRV-NOFRAME' };
		}
		var doc;
		try {
			doc = frame.contentDocument;
		} catch ( e ) {
			return { ok: false, code: 'CS-PRV-XORIGIN' };
		}
		if ( ! doc || ! doc.body ) {
			return { ok: false, code: 'CS-PRV-NODOC' };
		}
		var path = '';
		try {
			path = frame.contentWindow.location.pathname;
		} catch ( e ) {
			return { ok: false, code: 'CS-PRV-XORIGIN' };
		}
		var expected = ( state.page && state.page.path ) || '/';
		if ( path !== expected ) {
			return { ok: false, code: 'CS-PRV-ROUTE', detail: path + ' ≠ ' + expected };
		}
		var main = doc.querySelector( 'main, [role="main"]' );
		var hasHeader = !! doc.querySelector( 'header, [role="banner"]' );
		var hasFooter = !! doc.querySelector( 'footer, [role="contentinfo"]' );
		if ( ! hasHeader || ! main || ! hasFooter ) {
			return { ok: false, code: 'CS-PRV-SHELL', detail: 'header ' + hasHeader + ', main ' + !! main + ', footer ' + hasFooter };
		}
		var sections = main.querySelectorAll( 'section, article, [data-section]' ).length;
		var text = ( main.innerText || main.textContent || '' ).trim().length;
		if ( sections < 1 && text < 120 ) {
			return { ok: false, code: 'CS-PRV-EMPTY', detail: sections + ' section(s), ' + text + ' chars' };
		}
		return { ok: true, sections: sections, chars: text };
	}

	/** Renders the preview column's status line and its recovery actions. */
	function setPreviewState( kind, code, detail ) {
		state.previewState = kind;
		if ( ! previewStatus ) {
			return;
		}
		clear( previewStatus );
		if ( 'loading' === kind ) {
			previewStatus.appendChild( h( 'span', { text: 'Đang tải bản xem trước…' } ) );
			return;
		}
		if ( 'ready' === kind ) {
			previewStatus.appendChild( h( 'span', { text: 'Bản xem trước đã sẵn sàng' + ( detail ? ' — ' + detail : '' ) + '.' } ) );
			return;
		}
		if ( 'review' === kind ) {
			previewStatus.appendChild( h( 'span', { text: 'Chưa cấu hình chỉnh sửa — đang hiển thị trang công khai.' } ) );
			return;
		}
		// error
		previewStatus.appendChild( h( 'strong', { text: 'Không thể tải bản xem trước' } ) );
		if ( code ) {
			previewStatus.appendChild( h( 'span', { class: 'gcs-preview__code', text: ' (' + code + ( detail ? ': ' + detail : '' ) + ')' } ) );
		}
		previewStatus.appendChild( h( 'button', {
			type: 'button', class: 'button button-small', text: 'Thử lại',
			onClick: function () { loadPreview(); },
		} ) );
		previewStatus.appendChild( h( 'button', {
			type: 'button', class: 'button button-small', text: 'Mở trang công khai',
			onClick: function () { var u = previewUrl(); if ( u ) { window.open( u, '_blank', 'noopener' ); } },
		} ) );
	}

	window.addEventListener( 'message', function ( event ) {
		if ( event.origin !== window.location.origin ) {
			return;
		}
		if ( ! frame || event.source !== frame.contentWindow ) {
			return;
		}
		var d = event.data;
		if ( ! d || 'gcalls-react-shell' !== d.source ) {
			return;
		}
		if ( 'preview-ready' !== d.type ) {
			return;
		}
		/*
		 * B4 — five things must line up before a readiness claim is believed.
		 * A message failing any of them comes from a frame or a route that is
		 * no longer on screen, and acting on it is how the editor ends up
		 * declaring one page ready while showing another.
		 *
		 * `protocolVersion` is checked loosely on purpose: a shell that predates
		 * the envelope sends none, and refusing it outright would turn a version
		 * skew into a dead preview rather than a diagnosable one.
		 */
		if ( undefined !== d.protocolVersion && d.protocolVersion !== PROTOCOL_VERSION ) {
			setPreviewState( 'error', 'CS-PRV-PROTOCOL', 'v' + d.protocolVersion + ' ≠ v' + PROTOCOL_VERSION );
			return;
		}
		if ( d.frameInstanceId && d.frameInstanceId !== state.frameInstanceId ) {
			return; // a document from a superseded load in the same iframe
		}
		if ( d.pageId && d.pageId !== state.route ) {
			return;
		}
		if ( d.route && state.page && d.route !== state.page.path ) {
			return;
		}
		if ( state.previewRoute !== state.route ) {
			return; // the frame was pointed at a route that is no longer selected
		}

		var seen = inspectPreviewDocument();
		if ( ! seen.ok ) {
			state.previewReady = false;
			setPreviewState( 'error', seen.code, seen.detail );
			return;
		}

		if ( state.previewTimeout ) {
			clearTimeout( state.previewTimeout );
			state.previewTimeout = null;
		}
		// The handshake won; stop the fallback poll looking.
		if ( state.previewFallbackTimer ) {
			clearInterval( state.previewFallbackTimer );
			state.previewFallbackTimer = null;
		}
		state.previewReady = true;
		setPreviewState( isEditable( state.page ) ? 'ready' : 'review' );

		// Push every section's working copy so the whole page reflects unsaved edits.
		Object.keys( state.values ).forEach( function ( key ) {
			post( { type: 'preview-update', section: key, fields: sectionValues( key ) } );
		} );
		if ( state.section ) {
			sendFocus( state.section );
		}
	} );

	// Escape leaves fullscreen. Modals bind their own handler and close first,
	// so this never fights them: it only acts when no modal is open.
	document.addEventListener( 'keydown', function ( e ) {
		if ( 'Escape' === e.key && state.fullscreen && ! document.querySelector( '.gcs-modal-backdrop' ) ) {
			e.preventDefault();
			setFullscreen( false );
		}
	} );

	/* ───────────────────────── unsaved guard ───────────────────────── */

	window.addEventListener( 'beforeunload', function ( e ) {
		if ( isDirty() ) {
			e.preventDefault();
			e.returnValue = i18n( 'unsaved', 'Bạn có thay đổi chưa lưu.' );
			return e.returnValue;
		}
		return undefined;
	} );

	/* ───────────────────────── boot ───────────────────────── */

	renderPreviewShell();
	renderPages();
	renderEditor( true );
	loadList().then( function () {
		var initial = ( new URLSearchParams( window.location.search ).get( 'route' ) ) || ( state.pages[ 0 ] && state.pages[ 0 ].key );
		if ( initial && state.pages.some( function ( p ) { return p.key === initial; } ) ) {
			loadPage( initial );
		}
	} );
} )();
