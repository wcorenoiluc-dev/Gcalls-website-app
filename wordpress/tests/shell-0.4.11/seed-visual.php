<?php
// Visual-check seed (throwaway Playground only): the CRM acceptance seed, then the
// privacy page filled with the owner-approved HTML exactly as published on production.
require '/seed/seed.php';
$p = get_page_by_path( 'chinh-sach-bao-mat' );
$html = (string) file_get_contents( '/seed/policy.html' );
$title = (string) file_get_contents( '/seed/policy-title.txt' );
wp_update_post( wp_slash( array( 'ID' => $p->ID, 'post_title' => trim( $title ), 'post_content' => $html, 'post_status' => 'publish' ) ) );
file_put_contents( '/seed/visual.txt', 'privacy=' . $p->ID . ' sha=' . hash( 'sha256', get_post( $p->ID )->post_content ) . "\n" );
