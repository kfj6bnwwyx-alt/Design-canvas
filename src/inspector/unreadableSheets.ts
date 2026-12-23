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

/** How far a chain of `@import`s is followed, which also ends a circle of them. */
const IMPORT_DEPTH = 4;

/** The sheets a readable one brings in with `@import`; one that didn't load has none. */
function imported(sheet: CSSStyleSheet): CSSStyleSheet[] {
  const rules = Array.from(sheet.cssRules) as { styleSheet?: CSSStyleSheet | null }[];
  return rules.flatMap((rule) => (rule.styleSheet ? [rule.styleSheet] : []));
}

/** Add the host of each sheet from another origin that can't be read: this one, or one it imports. */
function noteHosts(sheet: CSSStyleSheet, page: string, depth: number, hosts: Set<string>): void {
  if (!readable(sheet)) {
    const host = otherHost(sheet, page);
    if (host) hosts.add(host);
  } else if (depth < IMPORT_DEPTH) {
    for (const child of imported(sheet)) noteHosts(child, page, depth + 1, hosts);
  }
}

/** The hosts of the other origins' stylesheets the page can't read, linked or imported, each once, at most `MAX_UNREADABLE`. */
export function unreadableHosts(doc: Document): string[] {
  const hosts = new Set<string>();
  for (const sheet of sheetsOf(doc)) noteHosts(sheet, doc.location.href, 0, hosts);
  return [...hosts].slice(0, MAX_UNREADABLE);
}
