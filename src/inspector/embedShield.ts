// A page's own frames (iframe, embed, object) are documents the inspector can't hear: a wheel or a press over one goes
// into it and never reaches the page. So while the board hasn't chosen this screen, they take no pointer at all, and
// a wheel over one pans the board like any other part of the page, and a press on one lands on the page, which tells
// the board (wheel.ts). It's a constructed sheet adopted beside the page's own, like a preview an override that's
// taken away again: nothing in the page's tree or state changes, and a snapshot of the page leaves it out.

import { attempt } from './attempt.ts';
import type { FrameReplay } from './frameReplay.ts';
import { nextFrame } from './frames.ts';
import { finishShieldTransitions } from './frameTransitions.ts';
import { openRootsIn, WeakRoots, watchOpenRoots } from './openRoots.ts';
import { onRootMade } from './pageRoots.ts';
import type { WheelFocus } from './wheel.ts';

// The page's copy is kept to the page: inside a shadow root `:root` matches nothing, so a component that copies the
// document's sheets into its own root (a closed one, which the shield can't reach to take it off again) holds no frame.
// Open roots get the plain rule in a sheet of their own.
const RULE = ':root :is(iframe, embed, object) { pointer-events: none !important; }';
const ROOT_RULE = 'iframe, embed, object { pointer-events: none !important; }';
// Chrome keeps sending a wheel over an iframe of the page's own process (same origin, srcdoc, another port of the same
// host) to the page while that frame loaded under the rule above, even once it's gone. A wheel listener that isn't
// passive, on the page for two frames as the rule goes, makes it work out again where a wheel in the page goes. It does
// nothing with the wheel and changes nothing in the page's style or tree, so nothing shows; any change to the frames'
// own style that does the same (a filter, opacity, paint containment, a clip) draws them differently for a frame, and
// a change to their `touch-action` is nothing under the board's own `touch-action: none`.
const NUDGE: AddEventListenerOptions = { passive: false };
const noop = () => {};
const EMBEDS = 'iframe, embed, object';

const ours = new WeakSet<CSSStyleSheet>();

/** Whether a sheet is this one, so a snapshot of the page leaves it out (pageSheets.ts). */
export const isOwnSheet = (sheet: CSSStyleSheet): boolean => ours.has(sheet);

/** Registers a sheet as the canvas's own, so a snapshot of the page leaves it out and a read of its rules skips it. */
export const markOwnSheet = (sheet: CSSStyleSheet): void => {
  ours.add(sheet);
};

type Frame = (fn: FrameRequestCallback) => void;

/** Where a sheet can be adopted: the page, and each open shadow root in it (a component's own tree). */
type Tree = Document | ShadowRoot;

export class EmbedShield {
  private readonly sheets = new Map<string, CSSStyleSheet | null>();
  private readonly roots = new WeakRoots(undefined, (root) => this.strip(root));
  private shielded = false;
  private unwatch: (() => void) | null = null;

  constructor(
    private readonly doc: Document = document,
    private readonly frame: Frame = nextFrame,
  ) {}

  /** On while the screen isn't chosen. */
  set(on: boolean): void {
    this.watch();
    const was = this.shielded;
    this.shielded = on;
    this.refresh();
    if (was && !on) this.nudgeForTwoFrames();
  }

  /** Whether the frames take no pointer now: the screen isn't chosen. */
  isOn(): boolean {
    return this.shielded;
  }

  /** Puts the sheets back where the page has dropped them (a page that sets its own `adoptedStyleSheets`). */
  refresh(): void {
    for (const tree of this.trees()) this.apply(tree);
  }

  /** A listener the page never hears of, there for two frames. What the page put in place of the calls stops them. */
  private nudgeForTwoFrames(): void {
    const doc = this.doc;
    const added = attempt(() => {
      doc.addEventListener('wheel', noop, NUDGE);
      return true;
    }, false);
    if (!added) return;
    this.frame(() => this.frame(() => attempt(() => doc.removeEventListener('wheel', noop, NUDGE), undefined)));
  }

  /** Stops looking for components coming into the page. */
  stop(): void {
    this.unwatch?.();
    this.unwatch = null;
  }

  private watch(): void {
    if (this.unwatch) return;
    const win = this.doc.defaultView;
    // With the early script, every root made by `attachShadow` is heard as it's made, wherever it is. Roots nothing
    // made that way (a declarative one, parsed or set in, or a copy of a clonable root) are found in what's added to
    // the page, as is a root that comes back after it was let go. A root found both ways is taken once.
    const unhear = win ? onRootMade(win, (root) => this.adopt([root])) : () => {};
    const unobserve = watchOpenRoots(this.doc, (roots) => this.adopt(roots));
    this.unwatch = () => {
      unhear();
      unobserve();
    };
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

  /** Takes the sheet off a root no longer followed, so none is left holding its frames. */
  private strip(root: ShadowRoot): void {
    this.apply(root, false);
  }

  /**
   * Shows or hides the sheet in `tree`, then finishes any transition the page has on its frames of `pointer-events` (a
   * `transition: all … allow-discrete` would otherwise put the change off past the two frames).
   */
  private apply(tree: Tree, shielded = this.shielded): void {
    if (this.showIn(tree, tree === this.doc ? RULE : ROOT_RULE, shielded)) finishShieldTransitions(tree);
  }

  /** Whether `tree`'s sheets changed. */
  private showIn(tree: Tree, rule: string, on: boolean): boolean {
    const sheets = tree.adoptedStyleSheets ?? [];
    const sheet = on ? this.made(rule) : this.sheets.get(rule);
    if (!sheet || sheets.includes(sheet) === on) return false;
    tree.adoptedStyleSheets = on ? [...sheets, sheet] : sheets.filter((s) => s !== sheet);
    return true;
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

/** How often, at most, the pointer on the page puts the shield back. */
const REFRESH_MS = 250;

/**
 * Puts the shield back where the page dropped it, as the pointer comes over the page or moves on it, before it can be
 * used. A pointer resting in one element sends no `pointerover` when the page changes under it, and one that came over
 * just before the page dropped the shield would be held back by the throttle: so moves count too, and an event the
 * throttle held back is acted on once its window has passed. Most events cost a time check; a window sets one timer.
 */
export function refreshOnPointer(
  shield: { refresh(): void },
  win: Window = window,
  now = () => performance.now(),
): () => void {
  let last = Number.NEGATIVE_INFINITY;
  let later: ReturnType<typeof setTimeout> | null = null;
  const refresh = () => {
    later = null;
    last = now();
    shield.refresh();
  };
  const on = () => {
    if (later !== null) return;
    const wait = REFRESH_MS - (now() - last);
    if (wait <= 0) refresh();
    else later = setTimeout(refresh, wait);
  };
  const options = { capture: true, passive: true } as const;
  win.addEventListener('pointerover', on, options);
  win.addEventListener('pointermove', on, options);
  return () => {
    win.removeEventListener('pointerover', on, { capture: true });
    win.removeEventListener('pointermove', on, { capture: true });
    if (later !== null) clearTimeout(later);
    later = null;
  };
}

/** The board's choice of this screen, passed on to `wheel`, with the frames shielded while it isn't chosen. */
export function shieldUntilChosen(
  wheel: WheelFocus,
  shield: EmbedShield = new EmbedShield(),
  /** Passes the press that chose the screen on into a frame of the page's own it landed on (frameReplay.ts). */
  replay?: FrameReplay,
): WheelFocus {
  shield.set(true);
  refreshOnPointer(shield);
  return {
    setFocus: (focused) => {
      const wasShielded = shield.isOn();
      shield.set(!focused);
      wheel.setFocus(focused);
      if (!replay) return;
      if (focused && wasShielded) replay.chosen();
      else replay.forget();
    },
    boardWheel: () => wheel.boardWheel(),
    scrollOn: (w) => wheel.scrollOn(w),
  };
}
