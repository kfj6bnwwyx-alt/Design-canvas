// When a screen's last-seen snapshot is taken (SPEC.md, "Last-seen snapshots"): once its page has loaded and settled,
// and again after it changes, but never while someone is doing something in the screen (one in use is taken once it has
// been left still for a few seconds, handsOff.ts) and at most once a minute, so a board of many screens doesn't spend
// its time writing pages out. A page that differs every time (a clock, a feed) is taken less and less often, down to
// once in ten minutes. Each screen's moments are put off by up to 4 s of its own (`JITTER`) and written out when the
// browser has time to spare (`requestIdleCallback`), so a board's screens don't all do it at once. Only while the shell
// asks (`keep-snapshots`): it knows whether this board keeps them, and says stop (`stop-snapshots`) once the app is
// down, so a broken page doesn't replace a good one. Nor of a page whose own load was an error, a dev server's error
// overlay, a framework's error page or a blank document (brokenPage.ts). The page is written out without the canvas's
// previews (`styleOf`), as the app served it.

import { pageKey } from '../shared/paths.ts';
import type { InspectorMessage } from '../shared/protocol.ts';
import { MAX_SNAPSHOT, REQUESTS_FAILED, SNAPSHOT_SPREAD, snapshotBytes } from '../shared/snapshots.ts';
import { pageArrived } from './arrival.ts';
import { attempt } from './attempt.ts';
import { brokenPage, loadStatus } from './brokenPage.ts';
import { HandsOff } from './handsOff.ts';
import { drawForZoom } from './imageShrink.ts';
import { backgroundUrls } from './pageBackgrounds.ts';
import { planFonts } from './pageFonts.ts';
import { inlinePictures } from './pageImages.ts';
import { leaveOut, leavingOut, underPrivate } from './pagePrivate.ts';
import { type Serialized, type SerializeOptions, serializePage } from './pageSerialize.ts';
import { looksLike, type PageShape, pageShape, stillSays } from './pageShape.ts';
import { remoteSheets } from './pageSheets.ts';
import { RequestWatch, watchRequests } from './requestWatch.ts';
import { ShadowWatch } from './shadowWatch.ts';
import { SharedImages } from './sharedImages.ts';

/** How long the page has to stay still before it's taken. */
export const QUIET = 2000;
/** A page that never stops changing (a clock, a carousel) is taken anyway once it has waited this long. */
export const MOST_WAIT = 30_000;
/** The least time between two snapshots of one screen. */
export const EVERY = 60_000;
/**
 * The least for a page someone using the screen has gone to since the last one: a route just reached may have none yet.
 * Not for a page that changes its address by itself (a ticker), which waits as any that differs every time.
 */
export const EVERY_NEW_PAGE = 20_000;
/** The most it grows to for a page that's different every time. */
export const MOST_EVERY = 10 * 60_000;
/**
 * The most a screen's snapshots are put off by, the screen's own moment, which the board gives it on every load
 * (`keep-snapshots`, src/shell/snapshotDelay.ts): a board's screens load together, and writing them all out in the same
 * moment would hold up the board's one renderer thread for frames together.
 */
export const JITTER = SNAPSHOT_SPREAD;
/** How long a snapshot waits for the browser to have a moment to spare, before it's written out anyway. */
const IDLE_WAIT = 10_000;

/** Run `fn` when the browser has a moment to spare (not while the board is being panned), or soon where it can't say. */
function whenIdle(fn: () => void): void {
  if (typeof requestIdleCallback === 'function') requestIdleCallback(fn, { timeout: IDLE_WAIT });
  else setTimeout(fn, 0);
}

/**
 * A change to the page this soon before it's told to stop counts as made during the outage: the board learns the app
 * is down only when it next asks (every 2 s), and the page may have shown its error before then.
 */
const SUSPECT = 10_000;
/**
 * A page that changed around an outage takes snapshots again without a reload once the app has been back this long and
 * the page looks like its last good one (`looksLike`) or still says what it said (`stillSays`): a clock's page or a
 * grown feed does; one left showing its error doesn't.
 */
export const RECOVER = 60_000;

/** The longest between two looks; nearer one being due, the next look is when it is. */
const CHECK = 2000;
/** The shortest. */
const SOONEST_LOOK = 50;

export interface SnapshotClock {
  /** The page changed since the last snapshot (or there's none yet). */
  dirty: boolean;
  /** When it last changed, and when it first changed since the last snapshot. */
  changedAt: number;
  dirtySince: number;
  /** When the last snapshot was taken; null before the first. */
  takenAt: number | null;
}

/** Whether to take a snapshot now. */
export function snapshotDue(c: SnapshotClock, now: number, inUse: boolean, every = EVERY, jitter = 0): boolean {
  if (!c.dirty || inUse) return false;
  if (c.takenAt !== null && now - c.takenAt < every + jitter) return false;
  return now - c.changedAt >= QUIET + jitter || now - c.dirtySince >= MOST_WAIT;
}

/** How long until a snapshot would be due, the page staying as it is; infinite while there's nothing new. */
export function untilDue(c: SnapshotClock, now: number, every = EVERY, jitter = 0): number {
  if (!c.dirty) return Number.POSITIVE_INFINITY;
  const quiet = Math.min(c.changedAt + QUIET + jitter, c.dirtySince + MOST_WAIT);
  const spaced = c.takenAt === null ? quiet : Math.max(quiet, c.takenAt + every + jitter);
  return Math.max(0, spaced - now);
}

/** A delay the board gave, held to the spread; none that's a number counts as none. */
const heldToSpread = (delay: number): number => (Number.isFinite(delay) ? Math.min(Math.max(delay, 0), JITTER) : 0);

/** The time to the next snapshot: twice as long after one that differed from the last, back to a minute after one that didn't. */
export const nextEvery = (every: number, differed: boolean): number =>
  differed ? Math.min(every * 2, MOST_EVERY) : EVERY;

/** A page's fingerprint (its length and FNV-1a), so the last one needn't be kept to tell whether the next is new. */
export function pageHash(html: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < html.length; i++) h = Math.imul(h ^ html.charCodeAt(i), 0x01000193);
  return `${html.length}:${(h >>> 0).toString(36)}`;
}

/** The page this is, as snapshots are kept by. */
const pageHere = (): string => pageKey(`${location.pathname}${location.search}${location.hash}`);

/** What a page too big to keep shows in its place, so the screen says why rather than nothing. */
function tooBigPage(elements: number): string {
  return `<!doctype html><meta charset="utf-8"><title>Not kept</title><body style="font:14px/1.5 system-ui;padding:32px;color:#333"><p>This page has ${elements} elements, too many to keep a snapshot of. It shows again once the app is running.</p>`;
}

/** `rich` (with fonts and background images in it) if it is within what is kept, else `plain`. */
export function withinLimit(rich: () => Serialized, plain: () => Serialized): Serialized {
  const result = rich();
  return 'html' in result && snapshotBytes(result.html) > MAX_SNAPSHOT ? plain() : result;
}

/** The markup to send, or null when there's nothing new. */
export function snapshotHtml(result: Serialized): string {
  if ('tooMany' in result) return tooBigPage(result.tooMany);
  return snapshotBytes(result.html) > MAX_SNAPSHOT ? tooBigPage(result.elements) : result.html;
}

type Message = Extract<InspectorMessage, { type: 'page-snapshot' }>;

/** What is told of a page beside its markup. */
type Notes = Pick<Message, 'leftOut' | 'elements' | 'faces'>;
const notesOf = (leftOut: string[], elements: number | undefined, faces: string | undefined): Notes => ({
  ...(leftOut.length > 0 && { leftOut }),
  ...(elements !== undefined && { elements }),
  ...(faces && { faces }),
});

export class PageSnapshots {
  private clock: SnapshotClock = { dirty: true, changedAt: Date.now(), dirtySince: Date.now(), takenAt: null };
  private started = false;
  private keeping = false;
  /** Told to stop (the app went down), and whether the page changed since: it may be showing what broke. */
  private stopped = false;
  private changedWhileStopped = false;
  /** The address the page had when it came back changed from an outage: nothing is taken until it has another. */
  private brokenAt: string | null = null;
  /** When the page's own nodes last changed. */
  private pageChangedAt = Number.NEGATIVE_INFINITY;
  /** Since when it has been kept without a stop, and the shape of the last page it wrote out. */
  private keptSince = 0;
  private goodShape: PageShape | null = null;

  private taking = false;
  /** The open shadow roots the observer also watches. */
  private shadows: ShadowWatch | null = null;
  /** The last page sent, as `pageHash`; null before the first. */
  private last: string | null = null;
  /** A good snapshot of this page has been sent since it loaded; and the last of one sent while its requests failed. */
  private sentGood = false;
  private lastFailing: string | null = null;
  private every = EVERY;
  /** The page the last one was of. */
  private takenPage: string | null = null;
  /** The board asked for one even if the page looks as it did (`again`). */
  private forced = false;
  /** The screen's own moment, as the board gives it (`start`); picked here only where it doesn't. */
  private jitter = Math.random() * JITTER;

  constructor(
    private readonly send: (msg: Message) => void,
    private readonly inUse: () => boolean,
    private readonly options: Pick<SerializeOptions, 'styleOf' | 'skip'>,
    /** Whether the page has finished arriving (arrival.ts); a page still coming in isn't written out. */
    private readonly arrived: () => boolean = () => attempt(() => pageArrived(), true),
    /** The page's own data requests that failed and have not been answered since (requestWatch.ts). */
    private readonly requests: RequestWatch = new RequestWatch(location.origin),
    /** Whether a screen in use has been left still a while (handsOff.ts). */
    private readonly hands: HandsOff = new HandsOff(),
  ) {
    watchRequests(this.requests);
  }

  /**
   * Start keeping snapshots of this page. Safe to call again. After an outage in which the page changed, it may still
   * show the error it showed then, so nothing more is taken until it reloads (a new inspector) or goes to another address.
   */
  start(delay?: number, selectors?: readonly string[], zoom = 1): void {
    const sharper = drawForZoom(zoom);
    // Not said, it stays as `leave-out` had it.
    if ((selectors && leaveOut(selectors)) || sharper) this.takeAfresh();
    if (delay !== undefined) this.jitter = heldToSpread(delay);
    if (!this.keeping) this.keptSince = Date.now();
    this.keeping = true;
    if (this.stopped && this.changedWhileStopped) this.brokenAt = location.href;
    this.stopped = false;
    if (this.started) return;
    this.started = true;
    const changes = { subtree: true, childList: true, attributes: true, characterData: true };
    const observer = new MutationObserver(this.mutated);
    observer.observe(document.documentElement, changes);
    this.shadows = new ShadowWatch(observer, changes);
    this.shadows.start(document);
    this.hands.follow(window);
    window.addEventListener('input', this.changed, true);
    window.addEventListener('scroll', this.changed, { passive: true });
    setTimeout(this.look, CHECK);
  }

  /** What is left out has changed, said by itself (`leave-out`). */
  leftOutChanged(): void {
    if (this.started) this.takeAfresh();
  }

  /** What is left out has changed: the last one no longer stands, so the next needn't wait out the time between two. */
  private takeAfresh(): void {
    this.clock = { ...this.clock, takenAt: null };
    this.again();
  }

  /** Someone is doing something in the screen: it's in use, and hasn't been left still. */
  private busy = (): boolean => this.inUse() && !this.hands.still();

  /** Look whether one is due, and again when `check` says it's worth it. */
  private look = (): void => {
    setTimeout(this.look, this.check());
  };

  /** Stop until told to start again: the app is down, so what this page shows now isn't how the app looks. */
  stop(): void {
    this.keeping = false;
    if (!this.stopped) this.changedWhileStopped = Date.now() - this.pageChangedAt < SUSPECT;
    this.stopped = true;
  }

  /** Take it again though nothing changed, so the board has one from after an edit was verified (`snapshot-again`). */
  again(): void {
    this.forced = true;
    this.changed();
  }

  /**
   * Take one at once and send it, for a board that asked for it (`snapshot-now`, from `screenshot_page` with `as_seen`):
   * nothing waits for the page to be still or for the spacing between two, and it is sent though the page looks as it
   * did. It still isn't taken of a page that is kept from it (not kept, broken, being used that moment, still arriving): then nothing is
   * sent, and the board falls back to the one it has.
   */
  now(): void {
    if (this.taking || document.visibilityState === 'hidden' || !this.mayTake() || this.busy()) return;
    if (!this.arrived() || this.broken()) return;
    this.taking = true;
    this.take(true)
      .catch(() => {})
      .finally(() => {
        this.taking = false;
      });
  }

  /** The page's own nodes changed, not the canvas's. */
  private mutated = (records: MutationRecord[]): void => {
    this.shadows?.added(records);
    if (!records.some((r) => !this.ownNode(r.target))) return;
    this.pageChangedAt = Date.now();
    if (this.stopped) this.changedWhileStopped = true;
    this.changed();
  };

  private ownNode(node: Node): boolean {
    const skip = this.options.skip;
    for (let el = node instanceof Element ? node : node.parentElement; el && skip; el = el.parentElement)
      if (skip(el)) return true;
    return false;
  }

  /**
   * Whether the page may be taken: kept, and not showing what an outage left, unless it has gone elsewhere since or
   * has come right again.
   */
  private mayTake(): boolean {
    if (!this.keeping) return false;
    if (this.brokenAt !== null && this.brokenAt === location.href && !this.recovered()) return false;
    this.brokenAt = null;
    return true;
  }

  /**
   * Back from an outage: a page that makes requests of its own is good once one of them has been answered since the app
   * came back and none has failed since (`RequestWatch`); one that makes none, once it has been up for `RECOVER`
   * and looks like its last good one, or still says what it said (`stillSays`), with nothing broken about it.
   */
  private recovered(): boolean {
    if (this.requests.madeSince(this.keptSince)) return this.requests.recoveredSince(this.keptSince) && !this.broken();
    if (!this.goodShape || Date.now() - this.keptSince < RECOVER) return false;
    const shape = pageShape(document, this.options.skip);
    const same = looksLike(shape, this.goodShape) || stillSays(shape, this.goodShape);
    return same && !brokenPage(document, this.options.skip, shape);
  }

  private broken(): boolean {
    return brokenPage(document, this.options.skip) !== null;
  }

  private changed = (): void => {
    const now = Date.now();
    if (!this.clock.dirty) this.clock = { ...this.clock, dirty: true, dirtySince: now };
    this.clock.changedAt = now;
  };

  /**
   * Take one if it's due, and say how long until it's worth looking again: when it would be due, if only time stands in
   * the way; otherwise (one being written out, the screen hidden or in use, the page broken or not yet come right after
   * an outage) in `CHECK`, so no state looks again and again, walking the page each time.
   */
  private check = (): number => {
    if (this.taking || document.visibilityState === 'hidden' || !this.mayTake() || this.busy()) return CHECK;
    if (!this.arrived()) return SOONEST_LOOK * 10;
    const until = untilDue(this.clock, Date.now(), this.spacing(), this.jitter);
    if (until > 0) return Math.min(CHECK, Math.max(SOONEST_LOOK, until));
    // Its own requests failed since it was last good: what it shows may be a banner, which is no better than the snapshot.
    if (this.broken() || (this.sentGood && this.requests.failing())) return CHECK;
    this.taking = true;
    whenIdle(() => {
      this.take()
        .catch(() => {})
        .finally(() => {
          this.taking = false;
        });
    });
    return CHECK;
  };

  /** Someone using the screen went to this page since the last one was taken. */
  private reached(page: string): boolean {
    return this.takenPage !== null && this.takenPage !== page && this.inUse();
  }

  /** The least time between the last one and the next: less for a page someone has just gone to. */
  private spacing(): number {
    return this.reached(pageHere()) ? EVERY_NEW_PAGE : this.every;
  }

  /**
   * The status its snapshot carries: the page's own load's, or, for a page whose own requests failed since (so what it
   * shows may be an error banner), no better than a 4xx, which the server keeps only where there's no good snapshot.
   */
  private statusToSend(): number | null {
    const loaded = loadStatus(document);
    return this.requests.failing() ? Math.max(loaded ?? 0, REQUESTS_FAILED) : loaded;
  }

  /** Pictures are drawn smaller only while nothing is being done in the screen and its page has arrived. */
  private mayEncode = (): boolean => !this.busy() && this.arrived();

  private async take(asked = false): Promise<void> {
    // Before reading the pictures: whatever changes meanwhile is for the next one.
    this.clock = { ...this.clock, dirty: false, takenAt: Date.now() };
    const forced = this.forced;
    this.forced = false;
    const backgrounds = attempt(
      () => backgroundUrls(document, (el) => !!this.options.skip?.(el) || underPrivate(el)),
      [],
    );
    const [pictures, sheets] = await Promise.all([
      inlinePictures(document, undefined, undefined, { may: this.mayEncode, backgrounds, skip: underPrivate }),
      remoteSheets(document),
    ]);
    const fonts = await planFonts(document, { sheets }).catch(() => null);
    if (this.busy() || !this.mayTake() || this.broken() || !this.arrived()) {
      this.clock = { ...this.clock, dirty: true, takenAt: null };
      this.forced = this.forced || forced;
      return;
    }
    const scrollY = window.scrollY;
    const base = { ...this.options, images: pictures.images, sheets, scrollY };
    const rich = () => {
      const shared = new SharedImages(pictures.backgrounds);
      const assets = { data: shared.use, ...fonts?.assets };
      return serializePage(document, { ...base, assets, shared, remoteSheet: fonts?.remote });
    };
    const leftOut = leavingOut();
    const written = withinLimit(rich, () => serializePage(document, base));
    const html = snapshotHtml(written);
    // A page too big to keep is a short note in its place, which is light whatever the page was.
    const elements =
      'elements' in written && snapshotBytes(written.html) <= MAX_SNAPSHOT ? written.elements : undefined;
    this.deliver(html, scrollY, { forced: forced || asked, asked, notes: notesOf(leftOut, elements, fonts?.unused) });
  }

  /** Send the page, unless it's what was sent last. A page whose own requests failed is sent apart from the good ones. */
  private deliver(
    html: string,
    scrollY: number,
    { forced, asked, notes }: { forced: boolean; asked: boolean; notes: Notes },
  ): void {
    const hash = pageHash(html);
    const page = pageHere();
    const reached = this.reached(page);
    this.takenPage = page;
    const failing = this.requests.failing();
    if (failing) {
      if (hash === this.lastFailing && !asked) return;
      this.lastFailing = hash;
    } else {
      this.lastFailing = null;
      this.goodShape = pageShape(document, this.options.skip);
      const differed = hash !== this.last;
      if (reached) this.every = EVERY;
      else if (this.last !== null) this.every = nextEvery(this.every, differed);
      if (!differed && !forced) return;
      this.last = hash;
      this.sentGood = true;
    }
    // What its own load got, so the server judges it by this load, not a later one in another screen.
    const status = this.statusToSend();
    const extra = { ...(asked && { fresh: true }), ...notes };
    this.send({ type: 'page-snapshot', url: location.href, html, scrollY, status, ...extra });
  }
}
