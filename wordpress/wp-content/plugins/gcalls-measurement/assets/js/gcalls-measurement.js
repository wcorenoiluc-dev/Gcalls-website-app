/**
 * Gcalls measurement — CTA, phone, messenger and SPA page_view events.
 *
 * THE PII RULE, WHICH IS NOT NEGOTIABLE
 * -------------------------------------
 * Every value pushed below is categorical and comes from the ROUTE, from a
 * developer-authored attribute, or from an ALLOWLISTED campaign parameter.
 * Nothing here reads a form field, an input value, a cookie or a logged-in
 * identity. `page_path` is always `location.pathname`.
 *
 * The query string is not blanket-stripped, because GA4 reads campaign
 * attribution out of `page_location` and a bare path files every campaign visit
 * as direct/organic. Instead only the keys in `config.campaignParams` survive —
 * utm_*, Google click ids, the cross-domain linker — and each value is checked
 * before it is forwarded. A crafted `?email=` is dropped because the key is not
 * on the list; a crafted `?utm_source=someone@example.com` is dropped because
 * the value fails the check. `cta_text` is a link's own authored label, which is
 * site copy, not visitor data, and is length-capped anyway.
 *
 * WHY A DELEGATED LISTENER
 * ------------------------
 * The 37 marketing routes are a React SPA (`createBrowserRouter`), so most CTAs
 * do not exist in the server HTML and are re-created on every route change.
 * A single capture-phase listener on `document` sees them all, including ones
 * rendered minutes later, and needs no hook into the React tree.
 */
(function () {
  'use strict';

  var dataLayer = (window.dataLayer = window.dataLayer || []);
  var config = window.gcallsMeasurement || {};
  var MODE = config.mode === 'ga4' ? 'ga4' : 'gtm';
  /* Canonical list comes from PHP (Gcalls_Measurement::CAMPAIGN_PARAMS). */
  var CAMPAIGN_PARAMS = config.campaignParams || [];
  var MAX_PARAM_LENGTH = 100;

  /**
   * Whether one allowlisted campaign value is safe to forward.
   *
   * Mirrors Gcalls_Measurement::is_safe_param_value(). The keys are campaign
   * metadata, but anyone can craft a link, so a value shaped like an email
   * address or a phone number is dropped rather than cleaned — a half-redacted
   * campaign value is not worth keeping, and quietly altering one would corrupt
   * the attribution it exists to carry.
   */
  function isSafeParamValue(value) {
    if (!value || value.length > MAX_PARAM_LENGTH) return false;
    if (/[\x00-\x1f\x7f]/.test(value)) return false;
    if (/[^\s@]+@[^\s@]+\.[^\s@]+/.test(value)) return false;
    if (/\d{9,}/.test(value.replace(/[\s.()+-]/g, ''))) return false;
    return true;
  }

  /**
   * An absolute URL for `pathname`, carrying only allowlisted campaign params.
   *
   * Built in CAMPAIGN_PARAMS order rather than URL order, so the same visit
   * always produces a byte-identical page_location — matching what PHP emits on
   * the first load.
   */
  function locationFor(pathname, search) {
    var origin = (config.origin || window.location.origin).replace(/\/+$/, '');
    var pairs = [];

    if (search) {
      var params;
      try {
        params = new URLSearchParams(search);
      } catch (e) {
        params = null;
      }
      if (params) {
        for (var i = 0; i < CAMPAIGN_PARAMS.length; i++) {
          var key = CAMPAIGN_PARAMS[i];
          var value = params.get(key);
          if (value !== null && isSafeParamValue(value)) {
            pairs.push(encodeURIComponent(key) + '=' + encodeURIComponent(value));
          }
        }
      }
    }

    return origin + pathname + (pairs.length ? '?' + pairs.join('&') : '');
  }

  /**
   * Send one event, by whichever route this site is configured for.
   *
   * The dataLayer push happens in BOTH modes: under GTM it is what triggers the
   * tags, and under gtag.js it costs nothing and keeps the browser console a
   * truthful record of what was measured. But a dataLayer push alone sends
   * nothing to GA4 — gtag.js only transmits what is handed to
   * `gtag('event', ...)` — so direct mode makes that call as well.
   *
   * Nothing here ever runs twice for one action: the two branches are the same
   * event taking one transport each, not two tags.
   */
  function send(name, params) {
    var payload = { event: name };
    for (var key in params) {
      if (Object.prototype.hasOwnProperty.call(params, key)) payload[key] = params[key];
    }

    try {
      dataLayer.push(payload);
    } catch (e) {
      /* Measurement must never break the page. */
    }

    if (MODE === 'ga4' && typeof window.gtag === 'function') {
      try {
        window.gtag('event', name, params);
      } catch (e) {
        /* same */
      }
    }
  }

  /* ---------------------------------------------------------------- utils */

  var DIACRITICS = /[̀-ͯ]/g;

  /**
   * Vietnamese copy -> a stable ASCII snake_case token.
   *
   * `đ`/`Đ` are handled explicitly: they are not a base letter plus a combining
   * mark, so NFD normalisation leaves them untouched and they would otherwise
   * be stripped as non-ASCII, turning "đăng ký" into "ng_ky".
   */
  function slug(value) {
    return String(value == null ? '' : value)
      .normalize('NFD')
      .replace(DIACRITICS, '')
      .replace(/[đ]/g, 'd')
      .replace(/[Đ]/g, 'D')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 60);
  }

  function pageTypeFromPath(pathname) {
    if (pathname === '/' || pathname === '') return 'home';
    /* Gcalls_Measurement::THANK_YOU_PATH — the CRM's virtual thank-you route. */
    if (pathname === '/cam-on-dang-ky/') return 'thank_you';
    var prefixes = [
      ['/lien-he/', 'contact'],
      ['/san-pham/', 'product_hub'],
      ['/giai-phap/', 'solution_hub'],
      ['/tich-hop/', 'integration'],
      ['/nganh/', 'industry'],
      ['/tai-nguyen/', 'resource'],
      ['/bang-gia/', 'pricing'],
      ['/cong-ty/', 'company'],
      ['/blog/', 'blog']
    ];
    for (var i = 0; i < prefixes.length; i++) {
      if (pathname.indexOf(prefixes[i][0]) === 0) return prefixes[i][1];
    }
    return 'page';
  }

  /**
   * The page context for the CURRENT route.
   *
   * On first load the server already pushed an authoritative context (it knows
   * the WordPress query); that push is reused so the two never disagree. After
   * an SPA navigation the server context is stale, so it is recomputed from the
   * path with the same vocabulary.
   */
  var serverContext = null;
  for (var i = 0; i < dataLayer.length; i++) {
    if (dataLayer[i] && dataLayer[i].page_type) serverContext = dataLayer[i];
  }

  var navigated = false;

  function pageContext() {
    var pathname = window.location.pathname || '/';
    if (!navigated && serverContext) {
      return {
        page_type: serverContext.page_type,
        page_path: serverContext.page_path,
        language: serverContext.language
      };
    }
    return {
      page_type: pageTypeFromPath(pathname),
      page_path: pathname,
      language: (serverContext && serverContext.language) || 'vi'
    };
  }

  /* --------------------------------------------------- cta identification */

  /**
   * Where on the page the control lives — global chrome wins over the route.
   *
   * The selectors are the ones the site actually ships, not generic guesses.
   * `[data-gcalls-contact]` is the wrapper the React Shell's public-UI PHP
   * prints around BOTH contact docks (`.gcalls-floating-contact` on desktop and
   * `.gcalls-contact-bar` on mobile), so one selector covers the call and
   * Messenger buttons at every breakpoint. Matching only a `.gcalls-floating`
   * class — which does not exist — silently attributed every phone click to
   * whatever page the visitor happened to be on.
   */
  function regionOf(el) {
    if (el.closest('[data-gcalls-contact], .gcalls-contact, .gcalls-contact-bar, .gcalls-floating-contact')) {
      return 'floating';
    }
    if (el.closest('header, #gcalls-header, [data-gcalls-header], [data-gcalls-boot-header]')) {
      return 'header';
    }
    if (el.closest('footer, #gcalls-footer, [data-gcalls-footer]')) return 'footer';
    return null;
  }

  /**
   * The section a CTA sits in, best-effort and in priority order.
   *
   * `source` from the existing lead-CTA contract is preferred because it is
   * already authored, already categorical, and already stable across redesigns
   * — the same contract the form reads to attribute a lead.
   */
  function sectionOf(el, params) {
    /*
     * An explicit `data-cta-section` wins over `source`.
     *
     * `source` is authored, but it names the LEAD it produces, not the place
     * the button sits: a page's hero CTA and its closing band both send
     * `source=crm_integration`, so ordering `source` first made the two
     * indistinguishable on nineteen pages. `data-cta-section` is the only
     * value that describes position, so it has to be consulted first.
     */
    var marked = el.closest('[data-cta-section]');
    if (marked) return slug(marked.getAttribute('data-cta-section'));

    /*
     * The section the control is IN, before the lead `source` it carries.
     *
     * `aria-labelledby` is included because the pages built from the content
     * sections label their landmarks that way and give them no `id`; without
     * it the whole "bối cảnh triển khai" band fell through to `source` and
     * every one of those CTAs collided with its page's hero CTA.
     */
    var section = el.closest('section[data-section], section[id], section[aria-labelledby]');
    if (section) {
      return slug(
        section.getAttribute('data-section') ||
          section.getAttribute('id') ||
          section.getAttribute('aria-labelledby')
      );
    }

    var source = params && params.get('source');
    if (source) return slug(source);

    return 'body';
  }

  /**
   * A stable identifier for the control that was clicked.
   *
   * Tier 1 is an authored `data-cta-id`, which is the only tier that survives a
   * redesign untouched and is therefore what every CTA should eventually carry.
   * Tier 2 derives one from the route and the lead-CTA query contract so that
   * the whole site reports usefully before every call site has been annotated.
   * Derived IDs are marked with `cta_id_source` so a report can tell the two
   * apart and the annotation backlog stays visible in the data itself.
   */
  function identify(anchor, href) {
    var authored = anchor.closest('[data-cta-id]');
    if (authored) {
      return { id: slug(authored.getAttribute('data-cta-id')), derived: false };
    }

    var params = null;
    var queryAt = href.indexOf('?');
    if (queryAt !== -1) {
      try {
        params = new URLSearchParams(href.slice(queryAt + 1));
      } catch (e) {
        params = null;
      }
    }

    var region = regionOf(anchor);
    var action = actionOf(href, params);
    var scope = region || routeScope(window.location.pathname);

    var parts;
    if (region) {
      parts = [scope, action];
    } else {
      /* Authored `source` values are usually already page-scoped
         ("home_final"), so joining them to the page scope verbatim would
         yield "home_home_final_consultation". Drop the repeated prefix. */
      var section = sectionOf(anchor, params);
      if (section === scope) {
        section = '';
      } else if (section.indexOf(scope + '_') === 0) {
        section = section.slice(scope.length + 1);
      }
      parts = [scope, section, action];
    }

    /* GA4 truncates an event-parameter value at 100 characters. Truncating
       HERE, deterministically, is better than letting Google cut an id at an
       arbitrary byte: two controls whose names differ only past the limit
       would otherwise merge silently in reports. */
    return { id: parts.filter(Boolean).join('_').slice(0, 100), derived: true };
  }

  /**
   * The route this control sits on, used as the scope of a derived id.
   *
   * Deliberately NOT `page_type`. That vocabulary is coarse ON PURPOSE — nine
   * separate marketing pages all report as `page`, every /nganh/ child as
   * `industry` — which is right for grouping a report and wrong for naming a
   * control. Using it collapsed the CTAs of nine different routes into a single
   * `page_body_click`, and thirteen different buttons on /bang-gia/ into
   * `pricing_body_click`. The route is just as stable (these paths are the
   * site's public URLs) and is unique per page.
   */
  function routeScope(pathname) {
    var trimmed = String(pathname == null ? '/' : pathname).replace(/^\/+|\/+$/g, '');
    return trimmed ? slug(trimmed.replace(/\//g, ' ')) : 'home';
  }

  /**
   * What the control does: the authored lead-CTA `intent` when there is one,
   * otherwise where it goes.
   *
   * Contact channels and in-page destinations return 'click' so the phone and
   * messenger rename downstream still applies — their id is named after the
   * channel, not the href.
   */
  function actionOf(href, params) {
    var intent = params && params.get('intent');
    if (intent) return slug(intent);
    if (href.indexOf('tel:') === 0 || href.indexOf('mailto:') === 0) return 'click';
    if (/^https?:\/\/(m\.me|(?:www\.)?messenger\.com)\//i.test(href)) return 'click';
    if (/^https?:\/\/zalo\.me\//i.test(href)) return 'click';

    try {
      var url = new URL(href, window.location.origin);
      if (url.origin !== window.location.origin) {
        return slug(url.hostname.replace(/^www\./, ''));
      }
      var path = url.pathname.replace(/^\/+|\/+$/g, '');
      return path ? slug(path.replace(/\//g, ' ')) : 'home';
    } catch (e) {
      return 'click';
    }
  }

  /* ----------------------------------------------------------- the events */

  /**
   * Destination for reporting: a path for internal links, the bare scheme and
   * host for anything external. Never the full external URL, which can carry a
   * third party's own tracking parameters.
   */
  function destinationOf(href) {
    if (href.indexOf('tel:') === 0) return 'tel';
    if (href.indexOf('mailto:') === 0) return 'mailto';
    try {
      var url = new URL(href, window.location.origin);
      if (url.origin === window.location.origin) return url.pathname;
      return url.origin + url.pathname;
    } catch (e) {
      return '';
    }
  }

  function eventNameFor(href) {
    if (href.indexOf('tel:') === 0) return 'phone_click';
    if (/^https?:\/\/(m\.me|www\.messenger\.com|messenger\.com)\//i.test(href)) {
      return 'messenger_click';
    }
    if (/^https?:\/\/zalo\.me\//i.test(href)) return 'zalo_click';
    return 'cta_click';
  }

  document.addEventListener(
    'click',
    function (event) {
      var anchor = event.target && event.target.closest && event.target.closest('a[href]');
      if (!anchor) return;

      var href = anchor.getAttribute('href') || '';
      if (!href || href.charAt(0) === '#' || href.indexOf('javascript:') === 0) return;

      var name = eventNameFor(href);

      /* Only conversion controls and contact channels are events. A plain
         wayfinding link is navigation, and page_view already records it. */
      var isCta = anchor.hasAttribute('data-gcalls-button') || !!anchor.closest('[data-cta-id]');
      if (name === 'cta_click' && !isCta) return;

      var identity = identify(anchor, href);
      var context = pageContext();

      if (name === 'phone_click') identity.id = identity.id.replace(/_click$/, '_phone');
      if (name === 'messenger_click') identity.id = identity.id.replace(/_click$/, '_messenger');
      if (name === 'zalo_click') identity.id = identity.id.replace(/_click$/, '_zalo');

      send(name, {
        cta_id: identity.id,
        cta_id_source: identity.derived ? 'derived' : 'authored',
        cta_text: (anchor.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 80),
        cta_location: regionOf(anchor) || context.page_type,
        cta_destination: destinationOf(href),
        page_type: context.page_type,
        page_path: context.page_path,
        language: context.language
      });
    },
    true
  );

  /* ------------------------------------------- form_destination (0.4.1) */

  /**
   * GA4 Enhanced Measurement "form interactions" (form_start / form_submit)
   * sends `form_destination` = the form's action URL. A form with no `action`
   * attribute resolves to the CURRENT URL, query string and all, so the lead
   * form on /lien-he/?utm_term=0912…&foo=… put those raw values into GA4
   * (Google's own redaction masks email-like values and token/email keys, not
   * phones or arbitrary keys). Measured 2026-12-01 with the property's gtag.js.
   *
   * Before any form event can reach gtag — window capture runs ahead of every
   * document/element listener — an action-less form gets an explicit action:
   * this path plus the allowlisted campaign keys, the same rule as
   * page_location. A form that already names its action is never touched.
   * For the React lead form (submit is prevented, the API is called) the
   * attribute is inert; for a native action-less form it only drops query
   * keys a submit would not have needed (GET replaces the query anyway).
   */
  function pinFormAction(event) {
    var target = event.target;
    var form = target && (target.form || (target.closest && target.closest('form')));
    if (!form || form.hasAttribute('action')) return;
    try {
      form.setAttribute('action', locationFor(window.location.pathname || '/', window.location.search));
    } catch (e) {
      /* never break a form */
    }
  }
  if (MODE === 'ga4') {
    ['pointerdown', 'focusin', 'input', 'change', 'submit'].forEach(function (type) {
      window.addEventListener(type, pinFormAction, true);
    });
  }

  /* ----------------------------------------------------------- the lead */

  /**
   * Two different things, deliberately two different events.
   *
   * `lead_submit_click` is an ATTEMPT: the visitor pressed the button. It says
   * nothing about whether a lead exists — validation may reject it, the request
   * may fail, the guard may refuse it.
   *
   * `generate_lead` is a RESULT, and the only thing that may ever be counted as
   * a conversion. It is emitted from one place and one place only: a
   * `gcalls:lead-submitted` event that the form dispatches AFTER the server has
   * answered that the lead was stored. The measurement layer cannot observe
   * that itself — a 200 is not a save, and a submit is not a 200 — so it does
   * not try to infer it.
   *
   * Nothing below fires today: no form on gcalls.co dispatches this event yet
   * (the lead form is still behind the `forms` guard switch). That is on
   * purpose. The contract ships first so the form has something to call, and
   * so a conversion can never be wired to a button press by mistake.
   */
  var leadsSeen = {};

  document.addEventListener(
    'click',
    function (event) {
      var control =
        event.target &&
        event.target.closest &&
        event.target.closest('[data-gcalls-lead-submit]');
      if (!control) return;

      var form = control.closest('form');
      var context = pageContext();

      send('lead_submit_click', {
        form_id: slug(
          (form && (form.getAttribute('data-gcalls-form') || form.getAttribute('id'))) || 'lead'
        ),
        page_type: context.page_type,
        page_path: context.page_path,
        language: context.language
      });
    },
    true
  );

  /**
   * The server said the lead was stored.
   *
   * `detail` is read FIELD BY FIELD, never spread. A form holds the visitor's
   * name, address and message, and spreading its detail would put whatever it
   * happens to carry into GA4 — the one mistake this whole file exists to
   * prevent. Only these four categorical values are read, and each is slugged,
   * so even a detail that smuggles an email address under `intent` cannot
   * transmit one.
   *
   * `lead_id` is used ONLY to deduplicate, never sent: a retry, a double submit
   * or a component that remounts must not produce a second conversion.
   */
  document.addEventListener('gcalls:lead-submitted', function (event) {
    var detail = (event && event.detail) || {};

    var key = detail.leadId == null ? '' : String(detail.leadId);
    if (key) {
      if (leadsSeen[key]) return;
      leadsSeen[key] = true;
    }

    var context = pageContext();

    send('generate_lead', {
      form_id: slug(detail.formId || 'lead'),
      lead_intent: slug(detail.intent || ''),
      lead_source: slug(detail.source || ''),
      page_type: context.page_type,
      page_path: context.page_path,
      language: context.language
    });
  });

  /* ------------------------------------------------- SPA virtual pageview */

  /**
   * One page_view per route, and only one.
   *
   * The GA4 configuration tag sends the page_view for the initial document, so
   * this fires ONLY for subsequent client-side navigations. It is deliberately
   * a distinct event name rather than relying on GTM's built-in History Change
   * trigger: that trigger also fires on hash changes, and this site has in-page
   * anchor links on most long pages, which would have inflated page_view badly.
   *
   * `lastPath` compares pathname only, so an anchor jump or a query-string
   * change is correctly not a new page.
   */
  var lastPath = window.location.pathname;
  var lastSearch = window.location.search;
  var previousPath = window.location.pathname;
  var previousSearch = window.location.search;

  function routeChanged() {
    var pathname = window.location.pathname;
    if (pathname === lastPath) return;

    /* The route we are LEAVING, captured before the trackers move on — this is
       what page_referrer has to describe. routeChanged runs after pushState, so
       window.location already holds the new URL and the old one must come from
       here rather than from the browser. */
    previousPath = lastPath;
    previousSearch = lastSearch;
    lastPath = pathname;
    lastSearch = window.location.search;
    navigated = true;

    var context = pageContext();

    /*
     * Under GTM this is a custom event the container turns into a page_view,
     * which is why it is NOT called 'page_view': GTM's own History Change
     * trigger is switched off deliberately (it fires on hash changes too), and
     * a distinct name makes the container configuration unambiguous.
     *
     * Under gtag.js there is no container to translate anything, so GA4 has to
     * be sent a real 'page_view'. `page_location` is rebuilt from the path so
     * it stays query-free here exactly as it is on first load.
     */
    if (MODE === 'ga4') {
      /*
       * `page_referrer` is set explicitly to the route we just left. Without it
       * gtag reuses the ORIGINAL document referrer for every virtual page_view,
       * so each in-app navigation looks like a fresh arrival from outside and
       * the landing page never shows as the entrance. It goes through the same
       * allowlist, so it cannot leak a query string either.
       *
       * Both are also `set` (0.4.1): the head block sets the first route's
       * values globally, so without moving them on here every later event
       * (cta_click, scroll, form_start…) would report the landing URL.
       */
      var nextLocation = locationFor(context.page_path, window.location.search);
      var nextReferrer = locationFor(previousPath, previousSearch);
      if (typeof window.gtag === 'function') {
        try {
          window.gtag('set', { page_location: nextLocation, page_referrer: nextReferrer });
        } catch (e) {
          /* never break navigation */
        }
      }
      send('page_view', {
        page_path: context.page_path,
        page_location: nextLocation,
        page_referrer: nextReferrer,
        page_type: context.page_type,
        language: context.language
      });
      return;
    }

    send('gcalls_virtual_page_view', {
      page_type: context.page_type,
      page_path: context.page_path,
      language: context.language
    });
  }

  /**
   * History is patched rather than polled because `pushState` fires no event.
   * The original is always called first and its return value preserved, so a
   * throw in our handler cannot break React Router's navigation.
   */
  ['pushState', 'replaceState'].forEach(function (method) {
    var original = history[method];
    if (typeof original !== 'function') return;
    history[method] = function () {
      var result = original.apply(this, arguments);
      try {
        routeChanged();
      } catch (e) {
        /* never break navigation */
      }
      return result;
    };
  });

  window.addEventListener('popstate', routeChanged);
})();
