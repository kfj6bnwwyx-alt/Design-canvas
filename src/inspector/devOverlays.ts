// A dev server's error overlay, shown over the page while the server is up but the code doesn't build (SPEC.md,
// "Last-seen snapshots"): no snapshot is taken while one is in the page, or a build error would replace the last good
// picture of it. Only names checked against the tools themselves. Astro and Nuxt show Vite's. A framework's own error
// page, which may come as a success (a client-side exception in Next, a Storybook story that failed to render), is told
// by its markup or its heading; Rails and Django's debug pages come as errors, so the page's status says
// (brokenPage.ts).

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

/** Next's document for an error the app router caught (`<html id="__next_error__">`). */
const NEXT_ERROR_DOCUMENT = '__next_error__';
/**
 * The heading a framework's error page opens with: Next's client- or server-side exception, its "couldn't load", and
 * React Router's own screen for an error no route handles.
 */
const ERROR_HEADING =
  /^(?:application error: a (?:client|server)-side exception has occurred|this page couldn['’]t load|unexpected application error!)/i;

/** Storybook's body class while a story that failed to render shows its error, and the root its page renders into. */
const STORYBOOK_ERROR_CLASS = 'sb-show-errordisplay';
const STORYBOOK_ROOT = '#storybook-root';

/** A page's own mark on the element that shows its error state (an error boundary, a banner). */
const DECLARED = '[data-canvas-error]';

function storyFailed(doc: Document): boolean {
  return !!doc.body?.classList.contains(STORYBOOK_ERROR_CLASS) && !!doc.querySelector(STORYBOOK_ROOT);
}

/** Whether the page is a framework's own error page, by its markup or its first headings. */
export function frameworkErrorShown(doc: Document): boolean {
  if (doc.documentElement.id === NEXT_ERROR_DOCUMENT || storyFailed(doc)) return true;
  const headings = Array.from(doc.querySelectorAll('h1, h2')).slice(0, 2);
  return headings.some((h) => ERROR_HEADING.test((h.textContent ?? '').trim()));
}

/**
 * Whether the page says it is showing its own error state. Only what it marks counts: error words, an alert role or a
 * red banner are also how a working page talks, and calling one broken would cost the person their saved page.
 */
export function declaredErrorShown(doc: Document): boolean {
  return Array.from(doc.querySelectorAll(DECLARED)).some(
    (el) => !el.closest('[hidden]') && (el.checkVisibility?.({ visibilityProperty: true }) ?? true),
  );
}
