// A page's own frames (iframe, embed, object) are documents the inspector can't hear: a wheel or a press over one goes
// into it and never reaches the page. So while the board hasn't chosen this screen, they take no pointer at all, and
// a wheel over one pans the board like any other part of the page, and a press on one lands on the page, which tells
// the board (wheel.ts). It's a constructed sheet adopted beside the page's own, like a preview an override that's
// taken away again: nothing in the page's tree or state changes, and a snapshot of the page leaves it out.

import type { WheelFocus } from './wheel.ts';

const RULE = 'iframe, embed, object { pointer-events: none !important; }';
const EMBEDS = 'iframe, embed, object';

const ours = new WeakSet<CSSStyleSheet>();

/** Whether a sheet is this one, so a snapshot of the page leaves it out (pageSheets.ts). */
export const isOwnSheet = (sheet: CSSStyleSheet): boolean => ours.has(sheet);

export class EmbedShield {
  private sheet: CSSStyleSheet | null = null;

  constructor(private readonly doc: Document = document) {}

  /** On while the screen isn't chosen. */
  set(on: boolean): void {
    const sheets = this.doc.adoptedStyleSheets ?? [];
    if (!on) {
      if (this.sheet) this.doc.adoptedStyleSheets = sheets.filter((s) => s !== this.sheet);
      return;
    }
    const sheet = this.made();
    if (sheet && !sheets.includes(sheet)) this.doc.adoptedStyleSheets = [...sheets, sheet];
  }

  private made(): CSSStyleSheet | null {
    if (this.sheet) return this.sheet;
    try {
      const sheet = new (this.doc.defaultView ?? window).CSSStyleSheet();
      sheet.replaceSync(RULE);
      ours.add(sheet);
      this.sheet = sheet;
    } catch {
      // A browser without constructed sheets: its frames keep the pointer, as before.
    }
    return this.sheet;
  }
}

const contains = (r: DOMRect, x: number, y: number) => x >= r.left && x < r.right && y >= r.top && y < r.bottom;

/**
 * What the pointer is on at a page point: `el`, where the event landed, or a frame inside it there, which takes no
 * pointer while shielded and so is never where an event lands. The last such frame in the page's order is the one
 * drawn on top, as a rule.
 */
export function embedUnder(el: Element, x: number, y: number): Element {
  const frames = el.querySelectorAll(EMBEDS);
  for (let i = frames.length - 1; i >= 0; i--) {
    if (contains(frames[i].getBoundingClientRect(), x, y)) return frames[i];
  }
  return el;
}

/** The board's choice of this screen, passed on to `wheel`, with the frames shielded while it isn't chosen. */
export function shieldUntilChosen(wheel: WheelFocus, shield: EmbedShield = new EmbedShield()): WheelFocus {
  shield.set(true);
  return {
    setFocus: (focused) => {
      shield.set(!focused);
      wheel.setFocus(focused);
    },
    boardWheel: () => wheel.boardWheel(),
  };
}
