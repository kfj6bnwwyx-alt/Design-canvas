// A page's own frames (iframe, embed, object) are documents the inspector can't hear: a wheel or a press over one goes
// into it and never reaches the page. So while the board hasn't chosen this screen, they take no pointer at all, and
// a wheel over one pans the board like any other part of the page, and a press on one lands on the page, which tells
// the board (wheel.ts). It's a constructed sheet adopted beside the page's own, like a preview an override that's
// taken away again: nothing in the page's tree or state changes, and a snapshot of the page leaves it out.

import { nextFrame } from './frames.ts';
import { openRootsIn, watchOpenRoots } from './openRoots.ts';
import type { WheelFocus } from './wheel.ts';

const RULE = 'iframe, embed, object { pointer-events: none !important; }';
// Chrome keeps sending a wheel over a frame of the page's own process (same origin, srcdoc) to the page while that
// frame loaded under the rule above, even once it's gone. A layer for the frames, for two frames, makes it work out
// again where their wheel goes.
const LAYER = 'iframe, embed, object { will-change: transform; }';
const EMBEDS = 'iframe, embed, object';

const ours = new WeakSet<CSSStyleSheet>();

/** Whether a sheet is this one, so a snapshot of the page leaves it out (pageSheets.ts). */
export const isOwnSheet = (sheet: CSSStyleSheet): boolean => ours.has(sheet);

type Frame = (fn: FrameRequestCallback) => void;

/** Where a sheet can be adopted: the page, and each open shadow root in it (a component's own tree). */
type Tree = Document | ShadowRoot;

export class EmbedShield {
  private readonly sheets = new Map<string, CSSStyleSheet | null>();
  private readonly roots = new Set<ShadowRoot>();
  private round = 0;
  private unwatch: (() => void) | null = null;

  constructor(
    private readonly doc: Document = document,
    private readonly frame: Frame = nextFrame,
  ) {}

  /** On while the screen isn't chosen. */
  set(on: boolean): void {
    this.watch();
    const shielded = this.has(RULE);
    this.round++;
    this.show(LAYER, false);
    if (on) {
      this.show(RULE, true);
    } else if (shielded) {
      this.show(RULE, false);
      this.layerForTwoFrames();
    }
  }

  private layerForTwoFrames(): void {
    const round = this.round;
    this.show(LAYER, true);
    const done = () => {
      if (round === this.round) this.show(LAYER, false);
    };
    this.frame(() => this.frame(done));
  }

  /** Stops looking for components coming into the page. */
  stop(): void {
    this.unwatch?.();
    this.unwatch = null;
  }

  private watch(): void {
    if (this.unwatch) return;
    this.unwatch = watchOpenRoots(this.doc, (roots) => this.adopt(roots));
    this.adopt(openRootsIn(this.doc));
  }

  /** New roots get whatever the page has now. */
  private adopt(roots: ShadowRoot[]): void {
    const shown = [RULE, LAYER].filter((rule) => this.has(rule));
    for (const root of roots) {
      this.roots.add(root);
      for (const rule of shown) this.showIn(root, rule, true);
    }
  }

  private trees(): Tree[] {
    for (const root of this.roots) if (!root.host.isConnected) this.roots.delete(root);
    return [this.doc, ...this.roots];
  }

  private has(rule: string): boolean {
    const sheet = this.sheets.get(rule);
    return !!sheet && (this.doc.adoptedStyleSheets ?? []).includes(sheet);
  }

  private show(rule: string, on: boolean): void {
    for (const tree of this.trees()) this.showIn(tree, rule, on);
  }

  private showIn(tree: Tree, rule: string, on: boolean): void {
    const sheets = tree.adoptedStyleSheets ?? [];
    const sheet = on ? this.made(rule) : this.sheets.get(rule);
    if (!sheet || sheets.includes(sheet) === on) return;
    tree.adoptedStyleSheets = on ? [...sheets, sheet] : sheets.filter((s) => s !== sheet);
  }

  private made(rule: string): CSSStyleSheet | null {
    if (this.sheets.has(rule)) return this.sheets.get(rule) ?? null;
    let sheet: CSSStyleSheet | null = null;
    try {
      sheet = new (this.doc.defaultView ?? window).CSSStyleSheet();
      sheet.replaceSync(rule);
      ours.add(sheet);
    } catch {
      // A browser without constructed sheets: its frames keep the pointer, as before.
      sheet = null;
    }
    this.sheets.set(rule, sheet);
    return sheet;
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
