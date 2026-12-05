import { HeadScanner, injectInspector, localizeLinks } from './inject.ts';

/** What's done to a page on its way through the proxy. */
export interface Rewrite {
  shellPort?: number;
  /** Put the early script first in the head. */
  early: boolean;
  /** A site under review: its links to itself (this origin) point at the canvas's instead. */
  localizeFrom?: string;
}

/**
 * Past this much of a page with nowhere found to put the inspector, it's decided on what's come in: a head is never
 * this far in, and the page shouldn't wait any longer.
 */
export const HEAD_SCAN = 1024 * 1024;
/** A tag longer than this isn't held back whole for the review's link rewrite; it goes on as it is. */
const TAG_CARRY = 64 * 1024;
/** The canvas's own scripts (`INSPECTOR_PATH`, `EARLY_PATH`), as they start where an earlier injection put them. */
const OURS = '<script src="/__canvas/';

/**
 * A page's text as it streams in (one character per byte, as the proxy reads it), given out as soon as it can be:
 * held only until the place for the inspector is known, then passed on as it comes. What comes out, all of it, is what
 * the whole page would give at once (`injectInspector`, after `localizeLinks` for a site under review).
 */
export class PageRewriter {
  private held = '';
  /** Where it has read up to in what's held, so each piece is read once. */
  private readonly scanner = new HeadScanner();
  private placed = false;
  /** The start of a tag still coming in, kept for the link rewrite. */
  private carry = '';

  constructor(private readonly rewrite: Rewrite) {}

  /** What can go out now, after `text`. */
  push(text: string): string {
    const local = this.localize(text, false);
    if (this.placed) return local;
    this.held += local;
    return this.place(false);
  }

  /** The rest, once the page has all come in. */
  end(): string {
    const local = this.localize('', true);
    if (this.placed) return local;
    this.held += local;
    return this.place(true);
  }

  private place(complete: boolean): string {
    const html = this.held;
    const spot = this.scanner.scan(html, complete);
    if (spot === null) {
      if (!complete && html.length < HEAD_SCAN) return '';
      return this.done(this.inject(html));
    }
    // An earlier injection, from a canvas in front of this one, starts where this one would go, and came in with it:
    // a page that stops right there goes on, rather than wait to see what follows.
    const after = html.slice(spot, spot + OURS.length);
    if (!complete && after && after.length < OURS.length && OURS.startsWith(after)) return '';
    if (after === OURS) return this.done(html);
    // The start up to there has that same place at its end, so the inspector goes after it, as in the whole page.
    return this.done(this.inject(html.slice(0, spot)) + html.slice(spot));
  }

  private done(out: string): string {
    this.placed = true;
    this.held = '';
    return out;
  }

  private inject(html: string): string {
    const { shellPort, early } = this.rewrite;
    return injectInspector(html, shellPort, { early });
  }

  /** The review's link rewrite, holding back a tag cut off at the end until the rest of it comes. */
  private localize(text: string, complete: boolean): string {
    const from = this.rewrite.localizeFrom;
    if (!from) return text;
    const all = this.carry + text;
    const cut = complete ? -1 : unclosedTag(all);
    const ready = cut === -1 || all.length - cut > TAG_CARRY ? all : all.slice(0, cut);
    this.carry = all.slice(ready.length);
    return localizeLinks(ready, from);
  }
}

/** Where a tag starts that hasn't ended by the end of `text`, or -1. */
function unclosedTag(text: string): number {
  const lt = text.lastIndexOf('<');
  return lt !== -1 && text.indexOf('>', lt) === -1 ? lt : -1;
}
