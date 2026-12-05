// A dev server's error overlay, shown over the page while the server is up but the code doesn't build (SPEC.md,
// "Last-seen snapshots"): no snapshot is taken while one is in the page, or a build error would replace the last good
// picture of it. Only names checked against the tools themselves. Astro and Nuxt show Vite's.

/** Overlays that are only ever there for an error: Vite's custom element, webpack-dev-server's frame or box. */
const ALWAYS_ERRORS = ['vite-error-overlay', '#webpack-dev-server-client-overlay'];
/** Next.js keeps its portal for toasts too; an error opens a dialog in its shadow root. */
const NEXT_PORTAL = 'nextjs-portal';
const NEXT_ERROR = '[data-nextjs-dialog-overlay], [data-nextjs-dialog]';

/** Whether a dev server's error overlay is in the page now. */
export function devOverlayShown(doc: Document): boolean {
  if (doc.querySelector(ALWAYS_ERRORS.join(', '))) return true;
  return Array.from(doc.querySelectorAll(NEXT_PORTAL)).some((p) => !!p.shadowRoot?.querySelector(NEXT_ERROR));
}
