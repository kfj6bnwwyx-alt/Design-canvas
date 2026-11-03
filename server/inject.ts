export const INSPECTOR_PATH = '/__canvas/inspector.js';

/**
 * Insert the inspector script tag into an HTML document: right after `<head>`
 * when there is one, else after `<html>`, else at the very start. `shellPort`
 * tells the inspector which origin may switch it on: the canvas's, on the same
 * host (see the handshake in src/inspector/index.ts).
 */
export function injectInspector(html: string, shellPort?: number): string {
  if (html.includes('data-canvas-inspector')) return html;
  const port = shellPort === undefined ? '' : ` data-shell-port="${shellPort}"`;
  const TAG = `<script src="${INSPECTOR_PATH}" data-canvas-inspector${port} defer></script>`;
  for (const re of [/<head(\s[^>]*)?>/i, /<html(\s[^>]*)?>/i]) {
    const m = re.exec(html);
    if (m) {
      const at = m.index + m[0].length;
      return html.slice(0, at) + TAG + html.slice(at);
    }
  }
  return TAG + html;
}

/**
 * Only inject into page loads (top-level or iframe documents), not into HTML
 * fetched by the app's own code (htmx partials, `fetch('/fragment')`, …).
 */
export function wantsInjection(headers: Record<string, string | string[] | undefined>): boolean {
  const dest = headers['sec-fetch-dest'];
  if (typeof dest === 'string') return dest === 'document' || dest === 'iframe';
  const accept = headers.accept;
  return typeof accept === 'string' && accept.includes('text/html');
}

/**
 * A deployed site's pages often link to themselves by full URL, which would take a screen out of the canvas and away
 * from its inspector. Point those links at the current origin.
 */
export function localizeLinks(html: string, origin: string): string {
  const escaped = origin.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return html.replace(new RegExp(`(<a\\b[^>]*?\\shref=["'])${escaped}(?=[/"'])`, 'gi'), '$1');
}
