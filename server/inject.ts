export const INSPECTOR_PATH = '/__canvas/inspector.js';

/**
 * Insert the inspector script tag into an HTML document: right after `<head>`
 * when there is one, else after `<html>`, else at the very start. `shellPort`
 * tells the inspector which origin may switch it on: the canvas's, on the same
 * host (see src/inspector/handshake.ts).
 */
export function injectInspector(html: string, shellPort?: number): string {
  const tag = `<script src="${INSPECTOR_PATH}" data-canvas-inspector`;
  if (html.includes(tag)) return html;
  const port = shellPort === undefined ? '' : ` data-shell-port="${shellPort}"`;
  const TAG = `${tag}${port} defer></script>`;
  const at = endOfTag(html, 'head') ?? endOfTag(html, 'html') ?? 0;
  return html.slice(0, at) + TAG + html.slice(at);
}

/** Where the first of these tags ends, passing over any written in a comment. */
function endOfTag(html: string, name: string): number | null {
  for (const m of html.matchAll(new RegExp(`<!--[\\s\\S]*?(?:-->|$)|<${name}(\\s[^>]*)?>`, 'gi'))) {
    if (!m[0].startsWith('<!--')) return m.index + m[0].length;
  }
  return null;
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
