<?php
/**
 * Template helpers.
 *
 * Every function here prints escaped output. Templates call these instead of
 * assembling markup inline, so escaping is decided once per piece of data
 * rather than once per template that happens to print it.
 *
 * @package Gcalls
 */

declare( strict_types = 1 );

defined( 'ABSPATH' ) || exit;

/**
 * Prints the site branding: the custom logo if one is set, the site title
 * otherwise.
 *
 * The homepage gets an <h1> only when nothing else on the page would claim it;
 * on an inner page the site name is a link, not a heading, so the article title
 * stays the single h1.
 */
/**
 * Canonical navigation data, generated from the React app's own source.
 *
 * `wordpress/scripts/generate-theme-navigation.mjs` parses
 * `src/config/navigation.ts` into assets/data/navigation.json. The theme reads
 * that instead of `wp_nav_menu('primary')` so the header it renders on posts,
 * archives and 404s cannot drift from the header React Shell renders elsewhere.
 *
 * The drift this replaced was real and visible: the WordPress menu carried
 * "Blog" as a seventh top-level item, which the canonical header groups under
 * Tài nguyên.
 *
 * Returns an empty array when the file is missing or unreadable; callers fall
 * back to the WordPress menu so a partial install still renders navigation.
 *
 * @return array<string, mixed>
 */
function gcalls_navigation_data(): array {
	static $data = null;

	if ( null !== $data ) {
		return $data;
	}

	$file = get_template_directory() . '/assets/data/navigation.json';

	if ( ! is_readable( $file ) ) {
		$data = array();
		return $data;
	}

	$decoded = json_decode( (string) file_get_contents( $file ), true ); // phpcs:ignore WordPress.WP.AlternativeFunctions.file_get_contents_file_get_contents -- Local theme asset, not a remote request.

	$data = ( is_array( $decoded ) && ! empty( $decoded['navGroups'] ) ) ? $decoded : array();

	return $data;
}

/**
 * The primary navigation, rendered from canonical data.
 *
 * Each top-level group is a real <button> that owns its panel, so the mega menu
 * is operable by keyboard as well as pointer; the group's own overview link is
 * the first entry inside the panel rather than a separate control, which is how
 * the React header behaves.
 *
 * @return bool True when canonical data rendered; false to fall back.
 */
function gcalls_primary_navigation(): bool {
	$data = gcalls_navigation_data();

	if ( empty( $data['navGroups'] ) ) {
		return false;
	}

	echo '<ul class="gcalls-nav__list">';

	foreach ( $data['navGroups'] as $index => $group ) {
		$label = isset( $group['label'] ) ? (string) $group['label'] : '';
		$path  = isset( $group['path'] ) ? (string) $group['path'] : '';

		if ( '' === $label || '' === $path ) {
			continue;
		}

		$children = isset( $group['children'] ) && is_array( $group['children'] ) ? $group['children'] : array();
		$panel_id = 'gcalls-nav-panel-' . (int) $index;

		echo '<li class="gcalls-nav__item' . ( $children ? ' gcalls-nav__item--has-panel' : '' ) . '">';

		if ( $children ) {
			printf(
				'<button type="button" class="gcalls-nav__link gcalls-nav__toggle" aria-expanded="false" aria-controls="%1$s" data-gcalls-menu-toggle>%2$s'
					. '<svg class="gcalls-nav__chevron" viewBox="0 0 24 24" width="14" height="14" aria-hidden="true" focusable="false">'
					. '<path d="M6 9l6 6 6-6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>'
					. '</svg></button>',
				esc_attr( $panel_id ),
				esc_html( $label )
			);

			$columns = isset( $group['columns'] ) && is_array( $group['columns'] ) && $group['columns']
				? $group['columns']
				: array( array( 'heading' => null, 'items' => $children ) );
			$compact  = ! empty( $group['compact'] );
			$overview = isset( $group['overviewLabel'] ) && $group['overviewLabel'] ? (string) $group['overviewLabel'] : $label;
			$arrow    = '<svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true" focusable="false"><path d="M5 12h14M13 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';

			$panel_class = 'gcalls-nav__panel';
			if ( count( $columns ) > 1 ) {
				$panel_class .= ' gcalls-nav__panel--multi';
			}
			if ( $compact ) {
				$panel_class .= ' gcalls-nav__panel--compact';
			}

			echo '<div class="' . esc_attr( $panel_class ) . '" id="' . esc_attr( $panel_id ) . '" hidden>';

			printf(
				'<a class="gcalls-nav__panel-link gcalls-nav__panel-link--overview" href="%1$s"><span>%2$s</span>%3$s</a>',
				esc_url( home_url( $path ) ),
				esc_html( $overview ),
				$arrow // phpcs:ignore WordPress.Security.EscapeOutput -- static SVG.
			);

			echo '<div class="gcalls-nav__columns">';
			foreach ( $columns as $column ) {
				$items = isset( $column['items'] ) && is_array( $column['items'] ) ? $column['items'] : array();
				echo '<div class="gcalls-nav__column">';
				if ( ! empty( $column['heading'] ) ) {
					echo '<p class="gcalls-nav__heading">' . esc_html( (string) $column['heading'] ) . '</p>';
				}
				echo '<ul>';
				foreach ( $items as $child ) {
					$child_path = isset( $child['path'] ) ? (string) $child['path'] : '';
					if ( '' === $child_path ) {
						continue;
					}
					$child_label = isset( $child['label'] ) && $child['label'] ? (string) $child['label'] : gcalls_path_title( $child_path );
					printf(
						'<li><a class="gcalls-nav__panel-link" href="%1$s">%2$s</a></li>',
						esc_url( home_url( $child_path ) ),
						esc_html( $child_label )
					);
				}
				echo '</ul></div>';
			}
			echo '</div>';

			if ( ! empty( $group['cta']['path'] ) && ! empty( $group['cta']['label'] ) ) {
				printf(
					'<a class="gcalls-nav__panel-cta" href="%1$s">%2$s%3$s</a>',
					esc_url( home_url( (string) $group['cta']['path'] ) ),
					esc_html( (string) $group['cta']['label'] ),
					$arrow // phpcs:ignore WordPress.Security.EscapeOutput -- static SVG.
				);
			}

			echo '</div>';
		} else {
			printf(
				'<a class="gcalls-nav__link" href="%1$s">%2$s</a>',
				esc_url( home_url( $path ) ),
				esc_html( $label )
			);
		}

		echo '</li>';
	}

	echo '</ul>';

	return true;
}

/**
 * Human title for a route path, for menu entries the canonical source does not
 * name explicitly. Falls back to the slug turned into words rather than
 * printing a raw path.
 */
function gcalls_path_title( string $path ): string {
	$page = get_page_by_path( trim( $path, '/' ) );

	if ( $page instanceof WP_Post ) {
		return get_the_title( $page );
	}

	$slug = trim( (string) preg_replace( '#.*/([^/]+)/?$#', '$1', $path ), '/' );

	return '' === $slug ? $path : ucfirst( str_replace( '-', ' ', $slug ) );
}

function gcalls_site_branding(): void {
	/*
	 * ALWAYS A PARAGRAPH, NEVER AN H1.
	 *
	 * The classic-theme convention is to promote the site name to h1 on the
	 * front page, on the reasoning that the front page has no other title. That
	 * reasoning does not hold here: the front page is an Elementor layout whose
	 * hero carries a real h1, so the convention produced TWO h1 elements — the
	 * word "Gcalls" and the page's actual subject — with the brand first. A
	 * screen-reader user asking what this page is about heard the company name.
	 * React renders the logo as a link, and that is the correct shape.
	 */
	$tag = 'p';

	echo '<' . esc_attr( $tag ) . ' class="gcalls-branding">';

	if ( has_custom_logo() ) {
		the_custom_logo();
	} else {
		/*
		 * THE OFFICIAL LOGO ASSET, not a drawn approximation.
		 *
		 * This used to render an inline SVG phone glyph plus a two-tone "gcalls"
		 * wordmark, on the reasoning that React's <Logo> was a 32px brand tile.
		 * React Shell now ships `dist/brand/gcalls-logo-primary.png` and renders
		 * it at 143x47, so the drawn mark had become a visible mismatch: a 15x15
		 * glyph beside the word "gcalls" on theme-rendered pages, against the
		 * real logo everywhere else. Measured on the live site before this fix.
		 *
		 * The file is shipped INSIDE the theme rather than read from the React
		 * Shell plugin's dist directory: the theme has to render correctly with
		 * that plugin deactivated, and a cross-plugin asset path would break the
		 * moment the shell is updated or removed. `gcalls-logo-primary.png` in
		 * both places comes from the same source file in the repository.
		 *
		 * Width and height are declared so the header does not reflow while the
		 * image loads; the intrinsic file is larger and is scaled by CSS.
		 */
		printf(
			'<a class="gcalls-branding__link" href="%1$s" rel="home" aria-label="%2$s">'
				. '<img class="gcalls-branding__logo" src="%3$s" alt="%4$s" width="143" height="47" decoding="async" fetchpriority="high">'
				. '</a>',
			esc_url( home_url( '/' ) ),
			esc_attr__( 'Gcalls — về trang chủ', 'gcalls-theme' ),
			esc_url( GCALLS_THEME_URI . 'assets/brand/gcalls-logo-primary.png' ),
			esc_attr__( 'Gcalls', 'gcalls-theme' )
		);
	}

	echo '</' . esc_attr( $tag ) . '>';
}

/**
 * Prints the published/updated line for a post.
 *
 * Shows the updated date only when it is meaningfully later than the published
 * date — WordPress stores a modified date for every save, so an unconditional
 * "updated" line would mark a typo fix as new content.
 */
function gcalls_posted_on(): void {
	$published = (int) get_post_time( 'U', true );
	$modified  = (int) get_post_modified_time( 'U', true );

	printf(
		'<time class="gcalls-meta__date" datetime="%1$s">%2$s</time>',
		esc_attr( (string) get_the_date( DATE_W3C ) ),
		esc_html( (string) get_the_date() )
	);

	if ( $modified > $published + DAY_IN_SECONDS ) {
		printf(
			' <time class="gcalls-meta__updated" datetime="%1$s">%2$s</time>',
			esc_attr( (string) get_the_modified_date( DATE_W3C ) ),
			esc_html( sprintf( /* translators: %s: date the article was last updated. */ __( 'Cập nhật %s', 'gcalls-theme' ), get_the_modified_date() ) )
		);
	}
}

/**
 * Prints the taxonomy terms attached to a post.
 *
 * Prefers the Gcalls Core HUB taxonomy when the plugin is active, and falls
 * back to the built-in category so the template still says something useful
 * with the plugin switched off.
 */
function gcalls_post_terms(): void {
	$taxonomy = taxonomy_exists( 'gcalls_hub' ) ? 'gcalls_hub' : 'category';
	$terms    = get_the_terms( get_the_ID(), $taxonomy );

	if ( empty( $terms ) || is_wp_error( $terms ) ) {
		return;
	}

	echo '<ul class="gcalls-terms">';

	foreach ( $terms as $term ) {
		$link = get_term_link( $term );

		if ( is_wp_error( $link ) ) {
			continue;
		}

		printf(
			'<li class="gcalls-terms__item"><a href="%1$s">%2$s</a></li>',
			esc_url( $link ),
			esc_html( $term->name )
		);
	}

	echo '</ul>';
}

/**
 * Prints the featured image with the dimensions WordPress recorded.
 *
 * `post-thumbnail` carries width and height attributes, which is what stops the
 * page from reflowing as images arrive. The first image in the main query is
 * eager and high priority because it is the LCP candidate; everything after it
 * is lazy.
 *
 * @param string $size Registered image size.
 */
function gcalls_post_thumbnail( string $size = 'post-thumbnail' ): void {
	if ( post_password_required() || is_attachment() || ! has_post_thumbnail() ) {
		return;
	}

	static $rendered = 0;
	$is_first = ( 0 === $rendered );
	++$rendered;

	$attributes = $is_first
		? array(
			'loading'       => 'eager',
			'fetchpriority' => 'high',
			'decoding'      => 'async',
		)
		: array(
			'loading'  => 'lazy',
			'decoding' => 'async',
		);

	echo '<figure class="gcalls-thumbnail">';
	the_post_thumbnail( $size, $attributes );
	echo '</figure>';
}

/**
 * Prints the breadcrumb trail.
 *
 * Delegates to Gcalls Core when the plugin is active — the trail and its
 * structured data have to agree, and the plugin owns both. Prints nothing at
 * all when the plugin is absent, which is correct: a breadcrumb that disagrees
 * with the schema is worse than no breadcrumb.
 */
function gcalls_breadcrumbs(): void {
	if ( function_exists( 'gcalls_core_breadcrumbs' ) ) {
		gcalls_core_breadcrumbs();
	}
}

/**
 * Prints numbered pagination for archive templates.
 */
function gcalls_pagination(): void {
	the_posts_pagination(
		array(
			'mid_size'           => 2,
			'prev_text'          => esc_html__( 'Trang trước', 'gcalls-theme' ),
			'next_text'          => esc_html__( 'Trang sau', 'gcalls-theme' ),
			'screen_reader_text' => esc_html__( 'Điều hướng trang', 'gcalls-theme' ),
			'aria_label'         => esc_html__( 'Trang', 'gcalls-theme' ),
		)
	);
}

/**
 * Renders the footer navigation as one column per top-level item.
 *
 * WHY NOT wp_nav_menu()
 * `wp_nav_menu( depth 2 )` renders the five column titles as top-level LINKS
 * with their children nested underneath. React renders each column as its own
 * landmark with an `<h2>` title that is not a link — and that difference is not
 * cosmetic: it is five headings per page, on every page, that a screen-reader
 * user navigating by heading gets in one build and not the other. It is also
 * why the footer read as one long list of ten links on a phone instead of five
 * labelled groups.
 *
 * A walker could do it, but a walker that has to close one landmark and open
 * another between siblings is harder to read than the tree it renders. The menu
 * is five items deep by two; fetching it and rendering it is clearer.
 */
function gcalls_footer_columns(): void {
	/*
	 * Canonical data first, for the same reason as the header: the footer the
	 * theme renders on posts must be the footer React Shell renders elsewhere,
	 * and keeping two lists in step by hand is how they drift.
	 */
	$data = gcalls_navigation_data();

	if ( ! empty( $data['footerColumns'] ) ) {
		foreach ( $data['footerColumns'] as $column ) {
			$label = isset( $column['label'] ) ? (string) $column['label'] : '';
			$items = isset( $column['items'] ) && is_array( $column['items'] ) ? $column['items'] : array();

			if ( '' === $label || array() === $items ) {
				continue;
			}

			printf(
				'<nav class="gcalls-footer__column" aria-label="%s">',
				esc_attr( $label )
			);
			printf(
				'<h2 class="gcalls-footer__column-title">%s</h2><ul class="gcalls-footer__list gcalls-footer__column-list">',
				esc_html( $label )
			);

			foreach ( $items as $item ) {
				$path = isset( $item['path'] ) ? (string) $item['path'] : '';

				if ( '' === $path ) {
					continue;
				}

				$item_label = isset( $item['label'] ) && $item['label'] ? (string) $item['label'] : gcalls_path_title( $path );

				printf(
					'<li><a href="%1$s">%2$s</a></li>',
					esc_url( home_url( $path ) ),
					esc_html( $item_label )
				);
			}

			echo '</ul></nav>';
		}

		return;
	}

	$location = 'footer-nav';
	$locations = get_nav_menu_locations();

	if ( empty( $locations[ $location ] ) ) {
		return;
	}

	$items = wp_get_nav_menu_items( (int) $locations[ $location ] );

	if ( ! is_array( $items ) || array() === $items ) {
		return;
	}

	$children = array();

	foreach ( $items as $item ) {
		$parent = (int) $item->menu_item_parent;

		if ( 0 !== $parent ) {
			$children[ $parent ][] = $item;
		}
	}

	foreach ( $items as $item ) {
		if ( 0 !== (int) $item->menu_item_parent ) {
			continue;
		}

		$column = $children[ (int) $item->ID ] ?? array();

		// A column title with nothing under it is a link, not a heading. That
		// happens when the menu is edited by hand, and rendering an empty
		// group would leave a heading pointing at nothing.
		if ( array() === $column ) {
			continue;
		}

		printf(
			'<nav class="gcalls-footer__column" aria-label="%s">',
			esc_attr( (string) $item->title )
		);
		printf(
			'<h2 class="gcalls-footer__column-title">%s</h2>',
			esc_html( (string) $item->title )
		);
		echo '<ul class="gcalls-footer__list">';

		foreach ( $column as $child ) {
			printf(
				'<li><a href="%s">%s</a></li>',
				esc_url( (string) $child->url ),
				esc_html( (string) $child->title )
			);
		}

		echo '</ul></nav>';
	}
}

/**
 * The thirteen canonical HUB slugs, each with the hue and glyph its cover uses.
 *
 * Kept here rather than read from the plugin because this has to keep working
 * when the plugin is not active — a theme that fatals without a plugin cannot
 * be handed over. If a slug is not in this list the generic cover is used, so
 * a fourteenth hub degrades rather than breaks.
 *
 * The glyphs are lucide paths (ISC), the same set the product mockups draw
 * from, so the blog and the product pages are drawn in one hand.
 *
 * @return array<string, array{hue: int, glyph: string}>
 */
function gcalls_hub_cover_styles(): array {
	return array(
		'tong-dai-va-call-center'                 => array( 'hue' => 262, 'glyph' => 'M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z' ),
		'gcalls-plus-webphone'                    => array( 'hue' => 258, 'glyph' => 'M5 2h14a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2zM12 18h.01' ),
		'crm-helpdesk-va-tich-hop'                => array( 'hue' => 272, 'glyph' => 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 3a4 4 0 1 1 0 8 4 4 0 0 1 0-8zM22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75' ),
		'telesales-va-sales-operations'           => array( 'hue' => 250, 'glyph' => 'M3 3v16a2 2 0 0 0 2 2h16M18 17V9M13 17V5M8 17v-3' ),
		'customer-service-va-customer-experience' => array( 'hue' => 200, 'glyph' => 'M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z' ),
		'gcalls-cx'                               => array( 'hue' => 210, 'glyph' => 'M4 4h16v12H5.17L4 17.17V4zM8 9h8M8 12h5' ),
		'qa-qc-va-quan-tri-chat-luong'            => array( 'hue' => 160, 'glyph' => 'M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1zM9 12l2 2 4-4' ),
		'voicebot-ai-va-tu-dong-hoa'              => array( 'hue' => 285, 'glyph' => 'M12 2a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3zM19 10v1a7 7 0 0 1-14 0v-1M12 18v4' ),
		'tong-dai-quoc-te'                        => array( 'hue' => 190, 'glyph' => 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zM2 12h20M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20' ),
		'cloud-call-center-va-lam-viec-tu-xa'     => array( 'hue' => 220, 'glyph' => 'M17.5 19a4.5 4.5 0 1 0 0-9 6 6 0 0 0-11.6-1.5A4 4 0 0 0 6.5 19z' ),
		'van-hanh-doanh-nghiep'                   => array( 'hue' => 240, 'glyph' => 'M3 21h18M5 21V7l7-4 7 4v14M9 21v-6h6v6' ),
		'huong-dan-su-dung-gcalls'                => array( 'hue' => 280, 'glyph' => 'M4 19.5A2.5 2.5 0 0 1 6.5 17H20M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z' ),
		'case-study'                              => array( 'hue' => 175, 'glyph' => 'M20 7h-3V5a2 2 0 0 0-2-2H9a2 2 0 0 0-2 2v2H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2zM9 7V5h6v2' ),
	);
}

/**
 * Prints a cover for the current post.
 *
 * WHY THIS IS DRAWN AND NOT AN UPLOADED IMAGE
 * The audit is unambiguous: not one of the 250 articles has a featured image,
 * and every inline image is hotlinked to a host this site does not control —
 * 169 to gcalls.co, which is production and off limits, and 87 to
 * cdn.gcalls.co / cdn.cdn.gcalls.co, neither of which resolves at all. So
 * there is no existing asset to fall back to for any article.
 *
 * The alternative was generating 250 images and uploading them, which means
 * 250 attachment rows, 250 files, and a media library nobody asked for, to
 * illustrate articles whose real artwork is still to come. This draws the
 * cover instead: one gradient and one glyph per HUB, resolved at render time,
 * writing nothing. When real artwork arrives, setting a featured image is all
 * it takes — step 1 below wins and this never runs for that post.
 *
 * Resolution order, first match wins:
 *   1. A featured image on the post.
 *   2. A manifest image, if one is ever mapped for this post.
 *   3. The cover for the post's HUB.
 *   4. The generic Gcalls cover.
 *
 * @param string $size Image size to use when a real image is available.
 */
function gcalls_post_cover( string $size = 'medium_large' ): void {
	/* 1 — a real featured image always wins. */
	if ( has_post_thumbnail() ) {
		gcalls_post_thumbnail( $size );
		return;
	}

	/*
	 * 2 — a manifest image, if one is ever mapped to this post. No article
	 * carries this today; the filter is the seam that lets the media pipeline
	 * supply one later without touching this function or any post body.
	 */
	$manifest = apply_filters( 'gcalls_post_cover_image', '', get_the_ID() );

	if ( is_string( $manifest ) && '' !== $manifest ) {
		printf(
			'<img class="gcalls-cover__img" src="%1$s" alt="%2$s" loading="lazy" decoding="async">',
			esc_url( $manifest ),
			esc_attr( get_the_title() )
		);
		return;
	}

	/* 3 and 4 — the drawn cover, keyed on the HUB when there is one. */
	$styles = gcalls_hub_cover_styles();
	$hub    = null;

	if ( taxonomy_exists( 'gcalls_hub' ) ) {
		$terms = get_the_terms( get_the_ID(), 'gcalls_hub' );

		if ( is_array( $terms ) && array() !== $terms ) {
			$hub = $terms[0];
		}
	}

	$slug  = $hub instanceof WP_Term ? $hub->slug : '';
	$style = $styles[ $slug ] ?? array( 'hue' => 262, 'glyph' => $styles['tong-dai-va-call-center']['glyph'] );

	$label = $hub instanceof WP_Term
		? $hub->name
		: __( 'Gcalls', 'gcalls-theme' );

	/*
	 * role="img" with a label naming the topic. The cover carries no
	 * information the title does not, so the accessible name says what it is —
	 * an illustration for this hub — rather than repeating the headline that
	 * sits directly beneath it.
	 */
	printf(
		'<span class="gcalls-cover" style="--gcalls-cover-hue:%1$d" role="img" aria-label="%2$s">',
		(int) $style['hue'],
		/* translators: %s: hub name. */
		esc_attr( sprintf( __( 'Ảnh minh họa chủ đề %s', 'gcalls-theme' ), $label ) )
	);

	echo '<svg class="gcalls-cover__glyph" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" '
		. 'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">'
		. '<path d="' . esc_attr( $style['glyph'] ) . '"/></svg>';

	echo '<span class="gcalls-cover__label">' . esc_html( $label ) . '</span>';
	echo '</span>';
}

/**
 * Splits rendered article HTML into a table of contents and a body with anchors.
 *
 * THE CONTENT IS FILTERED EXACTLY ONCE
 * single.php captures one the_content() call and hands the result here. This
 * function never filters, never runs a shortcode and never touches the post
 * row — it is given HTML and returns HTML. That is what stops a second filter
 * pass from rendering every shortcode twice, which on these articles would
 * mean two CTAs and two FAQ blocks on the page.
 *
 * WHY THE IDS ARE ADDED TO THE OUTPUT
 * The obvious implementation writes anchor ids into post_content once. That
 * edits the article, and the eighteen published articles are being edited by a
 * person right now — their bodies and modified dates must not move. So the ids
 * are added to the rendered output and the post row is untouched. Turn this
 * off and the articles are byte-identical to what the editor saved.
 *
 * WHY DOM AND NOT A REGULAR EXPRESSION
 * A heading is not always `<h2>text</h2>`. It carries `<strong>`, `<em>`,
 * links and entities, its attributes can contain a `>` inside a quoted value,
 * and legacy imported bodies are not well-formed. A pattern that copes with
 * all of that is a parser written badly, so this uses the one PHP ships.
 * libxml is told to swallow the errors malformed legacy markup produces rather
 * than warn on the page.
 *
 * A heading that already carries an id keeps it: someone may have shared that
 * link. Duplicate slugs get a numeric suffix, so ids stay unique and stable
 * for a given body.
 *
 * @param string $html    Rendered post content. Already filtered.
 * @param int    $minimum Headings required before a contents list is worth it.
 * @return array{toc: string, body: string}
 */
function gcalls_article_contents( string $html, int $minimum = 3 ): array {
	$plain = array(
		'toc'  => '',
		'body' => $html,
	);

	if ( '' === trim( $html ) ) {
		return $plain;
	}

	if ( ! class_exists( 'DOMDocument' ) ) {
		return gcalls_article_contents_fallback( $html, $minimum );
	}

	$document = new DOMDocument();

	/*
	 * The meta charset is what makes DOMDocument read this as UTF-8; without
	 * it every Vietnamese heading comes back mojibake. The wrapper div gives a
	 * single node to serialise back from, so the html/body elements libxml
	 * inserts do not end up in the output.
	 */
	$previous = libxml_use_internal_errors( true );
	$loaded   = $document->loadHTML(
		'<?xml encoding="UTF-8"><!DOCTYPE html><html><body><div id="gcalls-root">' . $html . '</div></body></html>',
		LIBXML_HTML_NODEFDTD | LIBXML_HTML_NOIMPLIED
	);
	libxml_clear_errors();
	libxml_use_internal_errors( $previous );

	if ( ! $loaded ) {
		return gcalls_article_contents_fallback( $html, $minimum );
	}

	$root = $document->getElementById( 'gcalls-root' );

	if ( ! $root instanceof DOMElement ) {
		return gcalls_article_contents_fallback( $html, $minimum );
	}

	$entries = array();
	$used    = array();

	$headings = array();

	foreach ( $root->getElementsByTagName( '*' ) as $node ) {
		$tag = strtolower( $node->nodeName );

		if ( 'h2' === $tag || 'h3' === $tag || 'h4' === $tag ) {
			$headings[] = $node;
		}
	}

	foreach ( $headings as $node ) {
		$text = trim( (string) $node->textContent );

		if ( '' === $text ) {
			continue;
		}

		$id = $node->getAttribute( 'id' );

		/*
		 * An id authored in the body is kept as-is, because existing links and
		 * shared #hashes point at it. The ONE exception is a repeat: two
		 * elements with the same id make every anchor to it ambiguous, so the
		 * FIRST occurrence keeps the id (old links still land where they did)
		 * and later ones are suffixed.
		 */
		if ( '' !== $id && in_array( $id, $used, true ) ) {
			$base = $id;
			$n    = 2;
			while ( in_array( $id, $used, true ) ) {
				$id = $base . '-' . $n;
				++$n;
			}
			$node->setAttribute( 'id', $id );
		}

		if ( '' === $id ) {
			// sanitize_title() runs remove_accents(), so Vietnamese headings
			// become stable ASCII slugs rather than percent-encoded anchors.
			$id = sanitize_title( $text );
			$id = '' === $id ? 'muc' : $id;

			$base = $id;
			$n    = 2;

			while ( in_array( $id, $used, true ) ) {
				$id = $base . '-' . $n;
				++$n;
			}

			$node->setAttribute( 'id', $id );
		}

		$level = (int) substr( strtolower( $node->nodeName ), 1 );

		$used[]    = $id;
		$entries[] = array(
			'id'    => $id,
			'text'  => $text,
			'level' => ( $level >= 2 && $level <= 4 ) ? $level : 2,
		);
	}

	if ( count( $entries ) < $minimum ) {
		return $plain;
	}

	/* Serialise the wrapper's children, so the wrapper itself is not output. */
	$body = '';

	foreach ( $root->childNodes as $child ) {
		$body .= (string) $document->saveHTML( $child );
	}

	return array(
		'toc'  => gcalls_article_toc_markup( $entries ),
		'body' => $body,
	);
}

/**
 * Builds the contents list markup.
 *
 * @param array<int, array{id: string, text: string, level: int}> $entries Headings.
 */
/**
 * Turn a flat, document-ordered heading list into a tree.
 *
 * Rule: a heading becomes a child of the nearest PRECEDING heading with a
 * smaller level. Implemented with a stack rather than by assuming H2/H3/H4 are
 * always well nested, because real articles are not.
 *
 * Two cases that must not lose a heading:
 *  - A level jump (H2 -> H4) does NOT get a fabricated H3. The H4 attaches to
 *    the nearest shallower heading, which is that H2.
 *  - An article starting at H3 or H4 with no H2 above it puts that heading at
 *    the top level instead of dropping it.
 *
 * Document order is preserved throughout.
 *
 * @param array<int, array{id:string,text:string,level:int}> $entries
 * @return array<int, array{id:string,text:string,level:int,children:array}>
 */
function gcalls_article_toc_tree( array $entries ): array {
	$roots = array();

	/*
	 * Stack of OPEN ancestors, each holding its own node by value.
	 *
	 * Deliberately reference-free. An earlier version walked into the tree with
	 * `$target = &$target['children'][ $i ]`, which re-seats a reference from a
	 * value derived from itself — PHP does not build the structure you expect,
	 * and the symptom was silent: articles containing an H4 produced no
	 * contents list at all while flat ones looked fine.
	 *
	 * Here a node is only attached to its parent when it is CLOSED, so children
	 * are complete before they are copied, and document order is preserved
	 * because a sibling always closes before the next one opens.
	 */
	$stack = array();

	$close_one = static function () use ( &$stack, &$roots ): void {
		$done = array_pop( $stack );

		if ( empty( $stack ) ) {
			$roots[] = $done['node'];
			return;
		}

		$parent                       = array_pop( $stack );
		$parent['node']['children'][] = $done['node'];
		$stack[]                      = $parent;
	};

	foreach ( $entries as $entry ) {
		$level = (int) $entry['level'];

		$node = array(
			'id'       => $entry['id'],
			'text'     => $entry['text'],
			'level'    => $level,
			'children' => array(),
		);

		/*
		 * Close every open ancestor that is not shallower than this heading.
		 * What remains on the stack is the nearest preceding heading with a
		 * SMALLER level, which is this node's parent.
		 *
		 * A jump (H2 -> H4) therefore attaches the H4 to that H2: no
		 * intermediate H3 is fabricated. An article opening at H3 or H4 empties
		 * the stack and the heading becomes a root rather than being dropped.
		 */
		while ( ! empty( $stack ) && $stack[ count( $stack ) - 1 ]['level'] >= $level ) {
			$close_one();
		}

		$stack[] = array(
			'level' => $level,
			'node'  => $node,
		);
	}

	while ( ! empty( $stack ) ) {
		$close_one();
	}

	return $roots;
}

/**
 * Render one level of the contents tree as a real nested <ol>.
 *
 * Nesting is structural, not simulated with padding on a flat list: a screen
 * reader announces list depth, and "H3 under H2" has to be true in the markup
 * for that to mean anything.
 *
 * @param array<int, array> $nodes
 */
function gcalls_article_toc_list( array $nodes ): string {
	if ( array() === $nodes ) {
		return '';
	}

	$out = '<ol class="gcalls-toc__list">';

	foreach ( $nodes as $node ) {
		$out .= '<li class="gcalls-toc__item gcalls-toc__item--h' . (int) $node['level'] . '">'
			. '<a class="gcalls-toc__link" href="#' . esc_attr( $node['id'] ) . '">'
			. esc_html( $node['text'] ) . '</a>'
			. gcalls_article_toc_list( $node['children'] )
			. '</li>';
	}

	return $out . '</ol>';
}

/**
 * The collapsible table of contents.
 *
 * The heading list comes from the ARTICLE BODY only — gcalls_article_contents()
 * is handed the output of the_content(), so sidebar, related-posts, CTA and
 * footer headings are structurally out of reach rather than filtered out.
 *
 * @param array<int, array{id:string,text:string,level:int}> $entries
 */
function gcalls_article_toc_markup( array $entries ): string {
	if ( array() === $entries ) {
		return '';
	}

	$panel_id = 'gcalls-toc-panel';
	$tree     = gcalls_article_toc_tree( $entries );

	/*
	 * A real <button> with aria-expanded / aria-controls, not a clickable div:
	 * that is what gives keyboard users Enter and Space for free and what makes
	 * the state announceable. The panel ships with `hidden` so the list is
	 * collapsed on every page load — no persisted state, by design.
	 *
	 * Without JavaScript the toggle cannot work, so the <noscript> block below
	 * un-hides the panel. The contents stay reachable; only the collapsing is
	 * an enhancement.
	 */
	return '<nav class="gcalls-toc" aria-label="' . esc_attr__( 'Mục lục bài viết', 'gcalls-theme' ) . '">'
		. '<h2 class="gcalls-toc__title">'
		. '<button type="button" class="gcalls-toc__toggle" aria-expanded="false" aria-controls="'
		. esc_attr( $panel_id ) . '" data-gcalls-toc-toggle>'
		. '<span class="gcalls-toc__label">' . esc_html__( 'Nội dung bài viết', 'gcalls-theme' ) . '</span>'
		. '<span class="screen-reader-text" data-gcalls-toc-state>'
		. esc_html__( 'Mở mục lục', 'gcalls-theme' ) . '</span>'
		. '<svg class="gcalls-toc__chevron" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false">'
		. '<path d="M6 9l6 6 6-6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>'
		. '</svg></button></h2>'
		. '<div class="gcalls-toc__panel" id="' . esc_attr( $panel_id ) . '" hidden>'
		. gcalls_article_toc_list( $tree )
		. '</div>'
		. '<noscript><style>#' . esc_attr( $panel_id ) . '{display:block!important}'
		. '.gcalls-toc__chevron{display:none}</style></noscript>'
		. '</nav>';
}

/**
 * Editorial hubs that actually have published posts.
 *
 * `gcalls_hub`, never `category`: every post on this install sits in
 * `Uncategorized`, so a category list would be one meaningless row. Terms with
 * no published post are dropped rather than rendered as empty links.
 *
 * @return array<int, WP_Term>
 */
function gcalls_hub_index(): array {
	if ( ! taxonomy_exists( 'gcalls_hub' ) ) {
		return array();
	}

	$terms = get_terms(
		array(
			'taxonomy'   => 'gcalls_hub',
			'hide_empty' => true,
			'orderby'    => 'count',
			'order'      => 'DESC',
		)
	);

	if ( is_wp_error( $terms ) || ! is_array( $terms ) ) {
		return array();
	}

	return array_values(
		array_filter(
			$terms,
			static fn( $term ) => $term instanceof WP_Term && $term->count > 0
		)
	);
}

/**
 * Contents list without DOMDocument.
 *
 * ext-dom is enabled on essentially every WordPress host, so this exists for
 * the one that is not rather than as the main path. It is deliberately
 * conservative: it only recognises a heading whose attributes contain no `>`,
 * and if anything about a heading looks unusual it leaves that heading
 * untouched rather than rewriting markup it did not fully understand. The body
 * is returned with anchors added and nothing else changed — a fallback that
 * mangles the article is worse than a page with no contents list.
 *
 * @param string $html    Rendered post content.
 * @param int    $minimum Headings required.
 * @return array{toc: string, body: string}
 */
function gcalls_article_contents_fallback( string $html, int $minimum = 3 ): array {
	$entries = array();
	$used    = array();

	$body = (string) preg_replace_callback(
		'#<(h[234])((?:\s+[a-zA-Z-]+="[^"]*")*)\s*>(.*?)</\1\s*>#is',
		static function ( array $match ) use ( &$entries, &$used ): string {
			list( , $tag, $attributes, $inner ) = $match;

			$text = trim( wp_strip_all_tags( $inner ) );

			if ( '' === $text ) {
				return $match[0];
			}

			if ( preg_match( '/\bid="([^"]*)"/i', $attributes, $found ) && '' !== $found[1] && ! in_array( $found[1], $used, true ) ) {
				// Authored id kept, except when it repeats — see the DOM path.
				$id = $found[1];
			} else {
				$id   = sanitize_title( $text );
				$id   = '' === $id ? 'muc' : $id;
				$base = $id;
				$n    = 2;

				while ( in_array( $id, $used, true ) ) {
					$id = $base . '-' . $n;
					++$n;
				}

				$attributes  = (string) preg_replace( '/\s*\bid="[^"]*"/i', '', $attributes );
				$attributes .= ' id="' . esc_attr( $id ) . '"';
			}

			$level = (int) substr( strtolower( $tag ), 1 );

			$used[]    = $id;
			$entries[] = array(
				'id'    => $id,
				'text'  => $text,
				'level' => ( $level >= 2 && $level <= 4 ) ? $level : 2,
			);

			return '<' . $tag . $attributes . '>' . $inner . '</' . $tag . '>';
		},
		$html
	);

	if ( count( $entries ) < $minimum || null === $body ) {
		return array(
			'toc'  => '',
			'body' => $html,
		);
	}

	return array(
		'toc'  => gcalls_article_toc_markup( $entries ),
		'body' => $body,
	);
}

/**
 * Whether an article already carries its own call to action.
 *
 * 238 of the 250 articles have no CTA, and the answer to that is a renderer
 * that adds one — not an edit to 238 bodies. But twelve articles DO have one,
 * and appending a second would give those a page that asks twice. This looks
 * at the rendered body and reports what is there.
 *
 * A link to the contact page is the signal, whether it arrived as a shortcode
 * or was typed by an editor: both are the reader being asked to get in touch.
 *
 * @param string $html Rendered article body.
 */
function gcalls_article_has_cta( string $html ): bool {
	if ( false !== strpos( $html, 'gcalls-cta' ) ) {
		return true;
	}

	return (bool) preg_match( '#href="[^"]*/lien-he/#i', $html );
}

/**
 * Related articles for the current post.
 *
 * Same hub first, newest first, and topped up with recent articles when the
 * hub cannot supply enough — four of the thirteen hubs hold two articles or
 * fewer, so "same hub only" would leave those pages with one suggestion or
 * none.
 *
 * Two queries at most, never one per post: the top-up is a second bounded
 * query with the already-chosen ids excluded, not a loop.
 *
 * Published posts only, and `post_status` is stated rather than left to
 * default — a logged-in editor's default query would otherwise surface their
 * own drafts to them and make the page look different to different people.
 *
 * @param int $limit How many to return.
 * @return array<int, WP_Post>
 */
function gcalls_related_articles( int $limit = 3 ): array {
	$current = (int) get_the_ID();
	$exclude = array( $current );
	$found   = array();

	$terms = taxonomy_exists( 'gcalls_hub' ) ? get_the_terms( $current, 'gcalls_hub' ) : array();

	$common = array(
		'post_type'              => 'post',
		'post_status'            => 'publish',
		'ignore_sticky_posts'    => true,
		'no_found_rows'          => true,
		'update_post_meta_cache' => false,
		'orderby'                => 'date',
		'order'                  => 'DESC',
	);

	if ( is_array( $terms ) && isset( $terms[0] ) ) {
		$in_hub = get_posts(
			$common + array(
				'numberposts' => $limit,
				'exclude'     => $exclude,
				'tax_query'   => array( // phpcs:ignore WordPress.DB.SlowDBQuery.slow_db_query_tax_query -- Bounded by $limit, one term.
					array(
						'taxonomy' => 'gcalls_hub',
						'field'    => 'term_id',
						'terms'    => $terms[0]->term_id,
					),
				),
			)
		);

		foreach ( $in_hub as $post ) {
			$found[]   = $post;
			$exclude[] = (int) $post->ID;
		}
	}

	if ( count( $found ) >= $limit ) {
		return $found;
	}

	/* Top up. One more query, not one per missing slot. */
	$recent = get_posts(
		$common + array(
			'numberposts' => $limit - count( $found ),
			'exclude'     => $exclude,
		)
	);

	return array_merge( $found, $recent );
}
