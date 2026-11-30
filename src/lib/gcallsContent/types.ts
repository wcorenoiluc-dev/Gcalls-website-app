/**
 * Runtime shape of the Gcalls Content Studio payload the React Shell reads.
 * Mirrors docs/content-studio/CONTRACT-0.2.0.md §3–§4.
 *
 * Content Studio never injects its own top-level `window` global. It
 * contributes a `gcallsContent` key to `window.__GCALLS_SHELL_CONFIG__`, the
 * bootstrap object Gcalls React Shell (a separate WordPress plugin) already
 * sets — via the `gcalls_react_shell_config` filter, applied in
 * `Gcalls_React_Shell::render_root_html()`. That keeps the dependency
 * one-directional: React Shell has no idea Content Studio exists, and the
 * adapter degrades to `defaults` whenever `gcallsContent` is absent —
 * outside WordPress entirely, with React Shell active but Content Studio
 * deactivated, or with neither plugin present at all.
 */

export interface HeroImage {
  id: number;
  url: string;
  width: number;
  height: number;
}

export interface HomeHeroContent {
  enabled: boolean;
  badgeText: string;
  heading: string;
  headingHighlight: string;
  description: string;
  primaryCtaLabel: string;
  primaryCtaUrl: string;
  secondaryCtaLabel: string;
  secondaryCtaUrl: string;
  checklist: string[];
  heroImage: HeroImage | null;
  heroImageAlt: string;
  heroImageDecorative: boolean;
  disclaimerText: string;
}

/** Published (or, in preview, draft) content for one route, keyed by section. Unknown keys are ignored by the adapter, never trusted. */
export type PublishedRouteContent = {
  sections: Partial<Record<string, Record<string, unknown>>>;
};

export interface GcallsSeoOverride {
  title?: string;
  description?: string;
  canonical?: string;
  ogTitle?: string;
  ogDescription?: string;
  ogImage?: { id: number; url: string } | null;
  noindex?: boolean;
}

export interface GcallsContentBootstrap {
  restUrl: string;
  nonce: string | null;
  schemaVersion: number;
  version?: number;
  publishedContent: PublishedRouteContent;
  seo?: GcallsSeoOverride;
  previewMode: boolean;
  previewSection?: string;
  previewRevision?: number;
  /**
   * Identity of the iframe load this document was served for, and of the page
   * it belongs to. Both are echoed on `preview-ready` so the editor can reject
   * a reply from a superseded load — `event.source === iframe.contentWindow`
   * cannot do that on its own, because a same-origin navigation reuses the
   * WindowProxy and the previous document passes that check.
   */
  previewFrameId?: string;
  pageId?: string;
}

/** The bootstrap object Gcalls React Shell sets on every route it renders. `routePath` is React Shell's own key, reused here instead of duplicating it inside `gcallsContent`. */
export interface GcallsShellConfig {
  routePath: string;
  routeKey: string;
  gcallsContent?: GcallsContentBootstrap;
  /**
   * A published WordPress page rendered inside the Shell layout (0.4.11,
   * e.g. /chinh-sach-bao-mat/). PHP reads it from the database on every
   * request; the Shell never hard-codes its text. Present only on that path.
   */
  wpPage?: WpPageBootstrap;
}

export interface WpPageBootstrap {
  /** Plain-text page title (entities decoded server-side). */
  title: string;
  /** Post content, rendered and passed through wp_kses_post() by WordPress. */
  html: string;
  /** ISO 8601 last-modified time, informational. */
  modified?: string;
}

/** Fields every Content Studio message carries (contract §4). */
export interface PreviewEnvelope {
  source: 'gcalls-content-studio';
  protocolVersion: number;
  /** Route KEY, e.g. `gcallsPlus`. */
  pageId: string;
  /** Route PATH, e.g. `/gcalls-plus-webphone/`. */
  route: string;
  frameInstanceId?: string;
  version?: number;
}

export interface PreviewUpdateMessage extends PreviewEnvelope {
  type: 'preview-update';
  section: string;
  fields: Record<string, unknown>;
}

export interface PreviewFocusMessage extends PreviewEnvelope {
  type: 'preview-focus';
  section: string;
  /** CSS selector from the manifest (`previewSelector`); the admin sends it so the bundle need not embed the manifest. */
  selector?: string;
}

export interface PreviewReadyMessage {
  source: 'gcalls-react-shell';
  type: 'preview-ready';
  protocolVersion: number;
  /** Route PATH, as the editor's `route`. */
  route: string;
  /** Route KEY, echoed from the bootstrap. */
  pageId?: string;
  /** Echoed from the bootstrap; absent when the editor sent none. */
  frameInstanceId?: string;
}

declare global {
  interface Window {
    __GCALLS_SHELL_CONFIG__?: GcallsShellConfig;
  }
}
