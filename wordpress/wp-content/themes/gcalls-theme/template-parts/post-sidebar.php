<?php
/**
 * Single-post reading sidebar.
 *
 * ---------------------------------------------------------------------------
 * WHY THIS EXISTS
 * ---------------------------------------------------------------------------
 * The article body is capped at `--gcalls-measure` (760px) for line length,
 * inside a 1216px container. Nothing occupied the remaining ~456px, so an
 * article read as a narrow column of text beside a large empty area. This
 * fills that space with the four things a reader of a Gcalls article actually
 * needs next, rather than widening the prose past a readable measure.
 *
 * Every module is driven by real WordPress data. There is no placeholder
 * content here: a module with nothing to show does not render at all.
 *
 * Order is fixed: same-hub reading, hub index, consultation CTA.
 *
 * @package Gcalls
 *
 * The contents list is NOT here. It is rendered in the article, immediately
 * after the banner — see single.php. Keeping this column short is what allows
 * it to stick while the reader scrolls.
 */

declare( strict_types = 1 );

defined( 'ABSPATH' ) || exit;

/*
 * Three, not four. The column only sticks while it fits the viewport, and with
 * seven hubs listed below, a fourth card pushed it past a 900px-tall screen.
 */
$gcalls_related  = gcalls_related_articles( 3 );
$gcalls_hubs     = gcalls_hub_index();
$gcalls_this_hub = null;

if ( taxonomy_exists( 'gcalls_hub' ) ) {
	$gcalls_terms = get_the_terms( get_the_ID(), 'gcalls_hub' );
	if ( is_array( $gcalls_terms ) && isset( $gcalls_terms[0] ) ) {
		$gcalls_this_hub = $gcalls_terms[0];
	}
}
?>
<aside class="gcalls-post-aside" aria-label="<?php esc_attr_e( 'Hỗ trợ đọc bài viết', 'gcalls-theme' ); ?>">
	<div class="gcalls-post-aside__inner">

		<?php if ( array() !== $gcalls_related ) : ?>
			<section class="gcalls-aside-card" aria-labelledby="gcalls-aside-related">
				<h2 class="gcalls-aside-card__title" id="gcalls-aside-related">
					<?php esc_html_e( 'Bài viết cùng chủ đề', 'gcalls-theme' ); ?>
				</h2>
				<ul class="gcalls-aside-posts">
					<?php
					global $post;
					$gcalls_saved = $post;

					foreach ( $gcalls_related as $post ) :
						setup_postdata( $post );
						?>
						<li class="gcalls-aside-post">
							<a class="gcalls-aside-post__link" href="<?php the_permalink(); ?>">
								<span class="gcalls-aside-post__thumb" aria-hidden="true">
									<?php
									/*
									 * gcalls_post_cover() already resolves featured image ->
									 * mapped image -> branded hub cover, so a post with no
									 * image gets the Gcalls fallback rather than a broken box.
									 */
									gcalls_post_cover( 'thumbnail' );
									?>
								</span>
								<span class="gcalls-aside-post__text">
									<span class="gcalls-aside-post__title"><?php the_title(); ?></span>
									<time class="gcalls-aside-post__date" datetime="<?php echo esc_attr( get_the_date( DATE_W3C ) ); ?>">
										<?php echo esc_html( get_the_date() ); ?>
									</time>
								</span>
							</a>
						</li>
						<?php
					endforeach;

					$post = $gcalls_saved;
					wp_reset_postdata();
					?>
				</ul>
			</section>
		<?php endif; ?>

		<?php if ( array() !== $gcalls_hubs ) : ?>
			<section class="gcalls-aside-card" aria-labelledby="gcalls-aside-hubs">
				<h2 class="gcalls-aside-card__title" id="gcalls-aside-hubs">
					<?php esc_html_e( 'Khám phá chủ đề', 'gcalls-theme' ); ?>
				</h2>
				<ul class="gcalls-aside-hubs">
					<?php foreach ( $gcalls_hubs as $gcalls_hub ) : ?>
						<li>
							<a
								class="gcalls-aside-hub<?php echo ( $gcalls_this_hub && $gcalls_this_hub->term_id === $gcalls_hub->term_id ) ? ' is-current' : ''; ?>"
								href="<?php echo esc_url( (string) get_term_link( $gcalls_hub ) ); ?>"
								<?php echo ( $gcalls_this_hub && $gcalls_this_hub->term_id === $gcalls_hub->term_id ) ? ' aria-current="true"' : ''; ?>
							>
								<span class="gcalls-aside-hub__name"><?php echo esc_html( $gcalls_hub->name ); ?></span>
								<span class="gcalls-aside-hub__count"><?php echo esc_html( (string) $gcalls_hub->count ); ?></span>
							</a>
						</li>
					<?php endforeach; ?>
				</ul>
			</section>
		<?php endif; ?>

		<section class="gcalls-aside-card gcalls-aside-cta" aria-labelledby="gcalls-aside-cta">
			<h2 class="gcalls-aside-card__title" id="gcalls-aside-cta">
				<?php esc_html_e( 'Cần tư vấn giải pháp phù hợp?', 'gcalls-theme' ); ?>
			</h2>
			<p class="gcalls-aside-cta__desc">
				<?php esc_html_e( 'Gcalls khảo sát quy mô đội ngũ và hệ thống đang dùng trước khi đề xuất cấu hình.', 'gcalls-theme' ); ?>
			</p>
			<?php
			/*
			 * The canonical CTA shortcode, same as the header and the end of the
			 * article — so the destination and its attribution stay in one place
			 * instead of being hardcoded here. `source` carries the hub, which is
			 * what makes it possible to tell which topic converts.
			 */
			if ( shortcode_exists( 'gcalls_cta' ) ) {
				echo do_shortcode(
					sprintf(
						'[gcalls_cta label="Đăng ký tư vấn" intent="consultation" source="post-sidebar-%s"]',
						esc_attr( $gcalls_this_hub ? $gcalls_this_hub->slug : 'blog' )
					)
				);
			}
			?>
		</section>

	</div>
</aside>
