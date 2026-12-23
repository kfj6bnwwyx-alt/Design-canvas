import { HeadScanner, injectInspector, localizeLinks, OURS } from './inject.ts';

/** What's done to a page on its way through the proxy. */
export interface Rewrite {
  shellPort?: number;
  /** Put the early script first in the head. */
  early: boolean;
  /** A site under review: its links to itself (this origin) point at the canvas's instead. */
  localizeFrom?: string;
  /** The status the app answered with: an error one is marked for the inspector (`injectInspector`). */
  status?: number;
}

/**
 * Past this much of a page with nowhere found to put the inspector, it's decided on what's come in: a head is never
 * this far in, and the page shouldn't wait any longer.
 */
export const HEAD_SCAN = 1024 * 1024;
/** A tag longer than this isn't held back whole for the review's link rewrite; it goes on as it is. */
const TAG_CARRY = 64 * 1024;

/**
 * A page's text as it streams in (one character per byte, as the proxy reads it), given out as soon as it can be:
 * held only until the place for the inspector is known, then passed on as it comes. What comes out, all of it, is what
 * the whole page would give at once (`injectInspector`, after `localizeLinks` for a site under review).
 */
export class PageRewriter {
  /** What's come in and not gone out, in its pieces: joined, a long page would be copied whole at every piece. */
  private held: string[] = [];
  private heldLength = 0;
  /** Given each piece once, so each is read once. */
  private readonly scanner = new HeadScanner();
  private placed = false;
  /** The start of a tag still coming in, kept for the link rewrite. */
  private carry = '';

  constructor(private readonly rewrite: Rewrite) {}

  /** What can go out now, after `text`. */
  push(text: string): string {
    const local = this.localize(text, false);
    if (this.placed) return local;
    return this.place(local, false);
  }

  /** The rest, once the page has all come in. */
  end(): string {
    const local = this.localize('', true);
    if (this.placed) return local;
    return this.place(local, true);
  }

  private place(text: string, complete: boolean): string {
    this.held.push(text);
    this.heldLength += text.length;
    const spot = this.scanner.scan(text, complete);
    if (spot === null) {
      if (!complete && this.heldLength < HEAD_SCAN) return '';
      return this.done(this.inject(this.held.join('')));
    }
    const html = this.held.join('');
    this.held = [html];
    // An earlier injection, from a canvas in front of this one, starts where this one would go, and came in with it.
    // While what follows could still be it, wait: a page's own next byte isn't, so only a page cut right there waits,
    // and only for one more byte. What follows includes a tag the review's link rewrite is holding back.
    const after = (html.slice(spot, spot + OURS.length) + this.carry).slice(0, OURS.length);
    if (!complete && after.length < OURS.length && OURS.startsWith(after)) return '';
    if (after === OURS) return this.done(html);
    // The start up to there has that same place at its end, so the inspector goes after it, as in the whole page.
    return this.done(this.inject(html.slice(0, spot)) + html.slice(spot));
  }

  private done(out: string): string {
    this.placed = true;
    this.held = [];
    return out;
  }

  private inject(html: string): string {
    const { shellPort, early, status, localizeFrom: reviewed } = this.rewrite;
    return injectInspector(html, shellPort, { early, status, reviewed });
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
