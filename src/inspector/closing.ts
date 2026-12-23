// A menu on its way out, for `Esc` (escapeKey.ts). One that fades or slides shut still shows a frame after the key, so
// whether the key closed it can't be told yet. It isn't guessed: while something that started with the key is moving it
// (a transition or an animation with an end, or a script making it fainter or smaller), the answer waits, and is what
// it came to once that is over.

/** The longest a menu is given to finish closing, in ms: past that the key is taken as no use to the page. */
export const CLOSE_CAP = 1000;
/** How often a menu that is closing is looked at, in ms. */
export const LOOK_EVERY = 40;
/** How long after it last moved it may still go, in ms: an app often takes it out a little after its animation ended. */
export const REST_FOR = 120;

/** How much of something there is to see: how solid it is drawn, and how large. */
interface Sight {
  opacity: number;
  area: number;
}

type PageWindow = Window & typeof globalThis;

function sightOf(win: Window, el: Element): Sight {
  const { width, height } = el.getBoundingClientRect();
  const opacity = Number.parseFloat(win.getComputedStyle(el).opacity);
  return { opacity: Number.isNaN(opacity) ? 1 : opacity, area: width * height };
}

/** Whether there is less to see of it than before, and no more in the other way. */
function lessThan(now: Sight, was: Sight): boolean {
  return now.opacity <= was.opacity && now.area <= was.area && (now.opacity < was.opacity || now.area < was.area);
}

function runningIn(doc: Document): Animation[] {
  return doc.getAnimations?.() ?? [];
}

const hasEnd = (a: Animation): boolean => Number.isFinite(Number(a.effect?.getComputedTiming().endTime));

/** What was moving as the key was pressed, against which what the key set going is told. */
export class Closing {
  private readonly before: Set<Animation>;
  private readonly sights: Map<Element, Sight>;

  constructor(
    private readonly win: Window,
    open: readonly { el: Element }[],
  ) {
    this.before = new Set(runningIn(win.document));
    this.sights = new Map(open.map(({ el }) => [el, sightOf(win, el)]));
  }

  /** Whether any of them is being moved by something that began since the key, or is fainter or smaller than last asked. */
  moving(): boolean {
    const animated = this.animated();
    let any = false;
    for (const [el, was] of this.sights) {
      const now = sightOf(this.win, el);
      this.sights.set(el, now);
      if (lessThan(now, was) || animated.some((target) => target.contains(el))) any = true;
    }
    return any;
  }

  private animated(): Element[] {
    const { Element: PageElement } = this.win as PageWindow;
    return runningIn(this.win.document)
      .filter((a) => !this.before.has(a) && a.playState === 'running' && hasEnd(a))
      .map((a) => (a.effect as KeyframeEffect | null)?.target)
      .filter((el): el is Element => el instanceof PageElement);
  }
}

/**
 * Ask `closed` now, and again while `moving` says something is still on its way, then say (once) whether it closed.
 * `stopped` ends it with nothing said: someone has used the page since, and the key no longer matters.
 */
export function whenClosed(
  closed: () => boolean,
  moving: () => boolean,
  stopped: () => boolean,
  say: (closed: boolean) => void,
  later: (run: () => void, ms: number) => unknown,
): void {
  let waited = 0;
  let still = REST_FOR;
  const look = () => {
    if (stopped()) return;
    if (closed()) return say(true);
    // Nothing the key set going is seen at the first look: `still` is already used up, and the answer is no.
    still = moving() ? 0 : still + LOOK_EVERY;
    if (still > REST_FOR || waited >= CLOSE_CAP) return say(false);
    waited += LOOK_EVERY;
    later(look, LOOK_EVERY);
  };
  look();
}
