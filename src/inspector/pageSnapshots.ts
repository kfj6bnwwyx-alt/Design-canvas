// When a screen's last-seen snapshot is taken (SPEC.md, "Last-seen snapshots"): once its page has loaded and settled,
// and again after it changes, but never while someone is using the screen and at most once a minute, so a board of many
// screens doesn't spend its time writing pages out. A page that differs every time (a clock, a feed) is taken less and
// less often, down to once in ten minutes. Each screen's moments are put off by up to 4 s of its own (`JITTER`) and
// written out when the browser has time to spare (`requestIdleCallback`), so a board's screens don't all do it at once. Only while the shell asks (`keep-snapshots`): it knows whether this board
// keeps them, and says stop (`stop-snapshots`) once the app is down, so a broken page doesn't replace a good one. Nor
// while a dev server's error overlay is up (devOverlays.ts). The page is written out without the canvas's previews (`styleOf`), as the app served it.

import type { InspectorMessage } from '../shared/protocol.ts';
import { MAX_SNAPSHOT, snapshotBytes } from '../shared/snapshots.ts';
import { devOverlayShown } from './devOverlays.ts';
import { inlineImages } from './pageImages.ts';
import { type Serialized, type SerializeOptions, serializePage } from './pageSerialize.ts';
import { remoteSheets } from './pageSheets.ts';

/** How long the page has to stay still before it's taken. */
export const QUIET = 2000;
/** A page that never stops changing (a clock, a carousel) is taken anyway once it has waited this long. */
export const MOST_WAIT = 30_000;
/** The least time between two snapshots of one screen. */
export const EVERY = 60_000;
/** The most it grows to for a page that's different every time. */
export const MOST_EVERY = 10 * 60_000;
/**
 * The most a screen's snapshots are put off by, picked once for each screen: a board's screens load together, and
 * writing them all out in the same moment would hold up the board's one renderer thread for frames together.
 */
export const JITTER = 4000;
/** How long a snapshot waits for the browser to have a moment to spare, before it's written out anyway. */
const IDLE_WAIT = 10_000;

/** Run `fn` when the browser has a moment to spare (not while the board is being panned), or soon where it can't say. */
function whenIdle(fn: () => void): void {
  if (typeof requestIdleCallback === 'function') requestIdleCallback(fn, { timeout: IDLE_WAIT });
  else setTimeout(fn, 0);
}

/** How often to look. */
const CHECK = 2000;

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

/** The time to the next snapshot: twice as long after one that differed from the last, back to a minute after one that didn't. */
export const nextEvery = (every: number, differed: boolean): number =>
  differed ? Math.min(every * 2, MOST_EVERY) : EVERY;

/** A page's fingerprint (its length and FNV-1a), so the last one needn't be kept to tell whether the next is new. */
export function pageHash(html: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < html.length; i++) h = Math.imul(h ^ html.charCodeAt(i), 0x01000193);
  return `${html.length}:${(h >>> 0).toString(36)}`;
}

/** What a page too big to keep shows in its place, so the screen says why rather than nothing. */
export function tooBigPage(elements: number): string {
  return `<!doctype html><meta charset="utf-8"><title>Not kept</title><body style="font:14px/1.5 system-ui;padding:32px;color:#333"><p>This page has ${elements} elements, too many to keep a snapshot of. It shows again once the app is running.</p>`;
}

/** The markup to send, or null when there's nothing new. */
export function snapshotHtml(result: Serialized): string {
  if ('tooMany' in result) return tooBigPage(result.tooMany);
  return snapshotBytes(result.html) > MAX_SNAPSHOT ? tooBigPage(result.elements) : result.html;
}

type Message = Extract<InspectorMessage, { type: 'page-snapshot' }>;

export class PageSnapshots {
  private clock: SnapshotClock = { dirty: true, changedAt: Date.now(), dirtySince: Date.now(), takenAt: null };
  private started = false;
  private keeping = false;
  private taking = false;
  /** The last page sent, as `pageHash`; null before the first. */
  private last: string | null = null;
  private every = EVERY;
  private readonly jitter = Math.random() * JITTER;

  constructor(
    private readonly send: (msg: Message) => void,
    private readonly inUse: () => boolean,
    private readonly options: Pick<SerializeOptions, 'styleOf' | 'skip'>,
  ) {}

  /** Start keeping snapshots of this page. Safe to call again. */
  start(): void {
    this.keeping = true;
    if (this.started) return;
    this.started = true;
    new MutationObserver(this.changed).observe(document.documentElement, {
      subtree: true,
      childList: true,
      attributes: true,
      characterData: true,
    });
    window.addEventListener('input', this.changed, true);
    window.addEventListener('scroll', this.changed, { passive: true });
    setInterval(this.check, CHECK);
  }

  /** Stop until told to start again: the app is down, so what this page shows now isn't how the app looks. */
  stop(): void {
    this.keeping = false;
  }

  private changed = (): void => {
    const now = Date.now();
    if (!this.clock.dirty) this.clock = { ...this.clock, dirty: true, dirtySince: now };
    this.clock.changedAt = now;
  };

  private check = (): void => {
    if (!this.keeping || this.taking || document.visibilityState === 'hidden') return;
    const due = snapshotDue(this.clock, Date.now(), this.inUse(), this.every, this.jitter);
    if (!due || devOverlayShown(document)) return;
    this.taking = true;
    whenIdle(() => {
      this.take()
        .catch(() => {})
        .finally(() => {
          this.taking = false;
        });
    });
  };

  private async take(): Promise<void> {
    // Before reading the pictures: whatever changes meanwhile is for the next one.
    this.clock = { ...this.clock, dirty: false, takenAt: Date.now() };
    const [images, sheets] = await Promise.all([inlineImages(document), remoteSheets(document)]);
    if (this.inUse() || !this.keeping || devOverlayShown(document)) {
      this.clock = { ...this.clock, dirty: true, takenAt: null };
      return;
    }
    const scrollY = window.scrollY;
    const html = snapshotHtml(serializePage(document, { ...this.options, images, sheets, scrollY }));
    const hash = pageHash(html);
    const differed = hash !== this.last;
    if (this.last !== null) this.every = nextEvery(this.every, differed);
    if (!differed) return;
    this.last = hash;
    this.send({ type: 'page-snapshot', url: location.href, html, scrollY });
  }
}
