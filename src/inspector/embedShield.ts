// A page's own frames (iframe, embed, object) are documents the inspector can't hear: a wheel or a press over one goes
// into it and never reaches the page. So while the board hasn't chosen this screen, they take no pointer at all, and
// a wheel over one pans the board like any other part of the page, and a press on one lands on the page, which tells
// the board (wheel.ts). It's a constructed sheet adopted beside the page's own, like a preview an override that's
// taken away again: nothing in the page's tree or state changes, and a snapshot of the page leaves it out.

import { nextFrame } from './frames.ts';
import { openRootsIn, takeRootControl, WeakRoots, watchOpenRoots } from './openRoots.ts';
import type { WheelFocus } from './wheel.ts';

const RULE = 'iframe, embed, object { pointer-events: none !important; }';
// Chrome keeps sending a wheel over a frame of the page's own process (same origin, srcdoc, another port of the same
// host) to the page while that frame loaded under the rule above, even once it's gone. Paint containment on the frames,
// for two frames, makes it work out again where their wheel goes (a layer, `will-change`, isn't enough for another
// port). It changes nothing that shows on a frame, and it's never animated, so a page's `transition: all` starts
// nothing; with no specificity, anything the page says of its frames' `contain` wins (and then they go without).
const LAYER = ':where(iframe, embed, object) { contain: paint; }';
const EMBEDS = 'iframe, embed, object';

const ours = new WeakSet<CSSStyleSheet>();

/** Whether a sheet is this one, so a snapshot of the page leaves it out (pageSheets.ts). */
export const isOwnSheet = (sheet: CSSStyleSheet): boolean => ours.has(sheet);

type Frame = (fn: FrameRequestCallback) => void;

/** Where a sheet can be adopted: the page, and each open shadow root in it (a component's own tree). */
type Tree = Document | ShadowRoot;

export class EmbedShield {
  private readonly sheets = new Map<string, CSSStyleSheet | null>();
  private readonly roots = new WeakRoots(undefined, (root) => this.strip(root));
  private shielded = false;
  private layered = false;
  private round = 0;
  private unwatch: (() => void) | null = null;

  constructor(
    private readonly doc: Document = document,
    private readonly frame: Frame = nextFrame,
  ) {}

  /** On while the screen isn't chosen. */
  set(on: boolean): void {
    this.watch();
    const was = this.shielded;
    this.round++;
    this.shielded = on;
    this.layered = !on && was;
    this.refresh();
    if (this.layered) this.layerForTwoFrames();
  }

  /** Puts the sheets back where the page has dropped them (a page that sets its own `adoptedStyleSheets`). */
  refresh(): void {
    for (const tree of this.trees()) this.apply(tree);
  }

  private layerForTwoFrames(): void {
    const round = this.round;
    const done = () => {
      if (round !== this.round) return;
      this.layered = false;
      this.refresh();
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
    const win = this.doc.defaultView;
    const control = win ? takeRootControl(win) : null;
    // With the early script, every root made by `attachShadow` is heard as it's made, wherever it is. Roots nothing
    // made that way (a declarative one, parsed or set in, or a copy of a clonable root) are found in what's added to
    // the page, as is a root that comes back after it was let go. A root found both ways is taken once.
    control?.take((root) => this.adopt([root]));
    this.unwatch = watchOpenRoots(this.doc, (roots) => this.adopt(roots));
    this.adopt(openRootsIn(this.doc));
  }

  /**
   * New roots get whatever the page has now, then again once what made them has finished, and a frame later: a
   * component (lit) sets its root's sheets right after making it, which drops any put there first.
   */
  private adopt(roots: ShadowRoot[]): void {
    const Root = this.doc.defaultView?.ShadowRoot;
    const added = roots.filter((root) => Root && root instanceof Root && this.roots.add(root));
    if (!added.length) return;
    const again = () => {
      for (const root of added) this.apply(root);
    };
    again();
    queueMicrotask(again);
    this.frame(again);
  }

  private trees(): Tree[] {
    return [this.doc, ...this.roots.alive()];
  }

  /** Takes the sheets off a root no longer followed, so none is left holding its frames. */
  private strip(root: ShadowRoot): void {
    for (const rule of [RULE, LAYER]) this.showIn(root, rule, false);
  }

  private apply(tree: Tree): void {
    this.showIn(tree, RULE, this.shielded);
    this.showIn(tree, LAYER, this.layered);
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

/** How often, at most, the pointer coming over the page puts the shield back. */
const REFRESH_MS = 250;

/** Puts the shield back where the page dropped it as the pointer comes over the page, before it can be used. */
export function refreshOnPointer(shield: EmbedShield, win: Window = window, now = () => performance.now()): () => void {
  let last = Number.NEGATIVE_INFINITY;
  const over = () => {
    if (now() - last < REFRESH_MS) return;
    last = now();
    shield.refresh();
  };
  win.addEventListener('pointerover', over, { capture: true, passive: true });
  return () => win.removeEventListener('pointerover', over, { capture: true });
}

/** The board's choice of this screen, passed on to `wheel`, with the frames shielded while it isn't chosen. */
export function shieldUntilChosen(wheel: WheelFocus, shield: EmbedShield = new EmbedShield()): WheelFocus {
  shield.set(true);
  refreshOnPointer(shield);
  return {
    setFocus: (focused) => {
      shield.set(!focused);
      wheel.setFocus(focused);
    },
    boardWheel: () => wheel.boardWheel(),
  };
}
