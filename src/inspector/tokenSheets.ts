// The stylesheets of a page the inspector reads tokens from: its own and adopted ones, never the canvas's own.

import { isOwnSheet } from './embedShield.ts';

/** The readable stylesheets of the document the canvas didn't add. */
export function sheetsOf(doc: Document): CSSStyleSheet[] {
  return [...Array.from(doc.styleSheets), ...doc.adoptedStyleSheets].filter((s) => !isOwnSheet(s));
}
