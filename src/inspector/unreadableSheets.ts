// The stylesheets of a page that no script may read: another origin's loaded without `crossorigin`. Their tokens can't
// be listed, so the board says where they are from and what would let it read them (SPEC.md, "Tokens").

import { MAX_HOST, MAX_UNREADABLE } from '../shared/tokens.ts';
import { sheetsOf } from './tokenSheets.ts';

/** The host of a sheet from another origin than the page's; null for the page's own, or one with no address. */
function otherHost(sheet: CSSStyleSheet, page: string): string | null {
  if (!sheet.href) return null;
  try {
    const url = new URL(sheet.href);
    return url.origin === new URL(page).origin ? null : url.host.slice(0, MAX_HOST);
  } catch {
    return null;
  }
}

function readable(sheet: CSSStyleSheet): boolean {
  try {
    return !!sheet.cssRules;
  } catch {
    return false;
  }
}

/** The hosts of the other origins' stylesheets the page can't read, each once, at most `MAX_UNREADABLE`. */
export function unreadableHosts(doc: Document): string[] {
  const hosts = new Set<string>();
  for (const sheet of sheetsOf(doc)) {
    const host = otherHost(sheet, doc.location.href);
    if (host && !readable(sheet)) hosts.add(host);
  }
  return [...hosts].slice(0, MAX_UNREADABLE);
}
