// What Show similar knows (SPEC.md, "Show similar"): what is being looked for, and what each screen has said of it. Only
// view state: never saved, no step of undo's, and nothing of it is on a published board. One for the page, like
// `restingScreens`. When a screen at rest is woken to be counted is similarWaking.ts.

import type { FrameModel } from '../model/board.ts';
import { type EditPages, NO_ROUTES } from '../model/editPages.ts';
import { pageKey } from '../shared/paths.ts';
import type { InspectorMessage } from '../shared/protocol.ts';
import { boundedReach, type Likeness, type SimilarReach, type TakenOut } from '../shared/similar.ts';
import type { ElementSelection } from './selection.ts';

type Found = Extract<InspectorMessage, { type: 'similar-found' }>;
type Answer = Pick<Found, 'count' | 'variants' | 'capped' | 'settled'>;

/** How long a screen is let take to say its count once it's asked, or woken, in ms: a page that never comes isn't waited for. */
export const GIVE_UP = 20_000;

/** The element looked from: the one selected when Show similar was turned on. */
export interface Subject {
  elementId: string;
  frameId: string;
  page: string;
  selector: string;
}

/** Where one screen's count stands. `counting`: more may come; `unknown`: it couldn't be counted. */
export interface ScreenCount {
  frameId: string;
  state: 'counted' | 'counting' | 'unknown';
  /** What it has said so far, if anything. */
  count: number | null;
  /** How many of those are variants; absent where none are. */
  variants?: number;
  capped: boolean;
}

/** What a look at the screens goes by. */
export interface Standing {
  now: number;
  appUp: boolean;
  /** The screen has no live page and hasn't been woken. */
  isResting: (frameId: string) => boolean;
}

/** Most matches one thing looked for keeps out. */
const MAX_TAKEN = 200;

const NONE_OUT: readonly TakenOut[] = [];

type Frames = readonly Pick<FrameModel, 'id' | 'path'>[];

const isSame = (a: TakenOut, b: TakenOut): boolean => a.selector === b.selector && pageKey(a.page) === pageKey(b.page);
const onPage = (frames: Frames, page: string): string[] =>
  frames.filter((f) => pageKey(f.path) === pageKey(page)).map((f) => f.id);

type Listener = () => void;

export class SimilarCounts {
  private subjectNow: Subject | null = null;
  private asked: { requestId: string; likeness: Likeness; except?: TakenOut[] } | null = null;
  private askedAt = 0;
  /** What each screen's page said, and what its last-seen snapshot did, for when there is no page to ask. */
  private readonly live = new Map<string, Answer>();
  private readonly saved = new Map<string, Answer>();
  /** Screens at rest woken to be counted, and when. */
  private readonly woken = new Map<string, number>();
  private readonly listeners = new Set<Listener>();
  /** What was taken out, for each thing looked for: kept as long as the tab, never saved. */
  private readonly taken = new Map<string, TakenOut[]>();
  private n = 0;
  private changes = 0;
  /** The screen with the selected element is loading afresh, and the element is being found again there. */
  private followed: string | null = null;

  subject(): Subject | null {
    return this.subjectNow;
  }

  /**
   * What to ask each screen, or null while nothing is looked for. A screen that is finding the element again isn't
   * asked yet: it would count the element itself, which isn't selected there.
   */
  ask(frameId?: string): { requestId: string; likeness: Likeness; except?: TakenOut[] } | null {
    return frameId !== undefined && frameId === this.followed ? null : this.asked;
  }

  /** The screen looking again for the selected element, after its page loaded. */
  following(): string | null {
    return this.followed;
  }

  /** The page holding the selected element is loading afresh. */
  follow(frameId: string): void {
    this.followed = frameId;
    this.publish();
  }

  /**
   * The element was picked again on the new page. If it looks as it did, the other screens' counts stand; if not,
   * everything is counted afresh and `true` says to ask every screen.
   */
  rebind(selection: ElementSelection): boolean {
    const { frameId, el } = selection;
    this.followed = null;
    if (!el.likeness || JSON.stringify(el.likeness) !== JSON.stringify(this.asked?.likeness)) {
      if (el.likeness) this.start(selection);
      else this.stop();
      return true;
    }
    this.subjectNow = { elementId: el.id, frameId, page: el.page, selector: el.selector };
    this.publish();
    return false;
  }

  start({ frameId, el }: ElementSelection, now = Date.now()): void {
    if (!el.likeness) return;
    this.clear();
    this.subjectNow = { elementId: el.id, frameId, page: el.page, selector: el.selector };
    this.asked = this.asking(`s${++this.n}`, el.likeness);
    this.askedAt = now;
    this.publish();
  }

  /** The person pressed a match's ×: it's left out, and the screens of its page are counted again. */
  takeOut({ page, selector }: TakenOut, frames: Frames): void {
    if (!this.asked) return;
    const key = JSON.stringify(this.asked.likeness);
    const list = [...this.out().filter((t) => !isSame(t, { page, selector })), { page, selector }];
    this.taken.set(key, list.slice(-MAX_TAKEN));
    this.recount(onPage(frames, page));
  }

  /** One that was taken out, or everything, is counted again. */
  putBack(frames: Frames, one?: TakenOut): void {
    if (!this.asked) return;
    const key = JSON.stringify(this.asked.likeness);
    const left = one ? this.out().filter((t) => !isSame(t, one)) : [];
    if (left.length) this.taken.set(key, left);
    else this.taken.delete(key);
    this.recount(one ? onPage(frames, one.page) : frames.map((f) => f.id));
  }

  /** What is taken out of what's looked for now. */
  out(): readonly TakenOut[] {
    return this.asked?.except ?? NONE_OUT;
  }

  /** How many are taken out of what's looked for now. */
  takenOut(): number {
    return this.out().length;
  }

  /** What is taken out now, to have again later, whatever was taken out or put back meanwhile. */
  remember(): (frames: Frames) => void {
    if (!this.asked) return () => {};
    const key = JSON.stringify(this.asked.likeness);
    const list = this.taken.get(key);
    return (frames) => {
      if (this.taken.get(key) === list) return;
      if (list) this.taken.set(key, list);
      else this.taken.delete(key);
      if (this.asked && JSON.stringify(this.asked.likeness) === key) this.recount(frames.map((f) => f.id));
    };
  }

  private asking(requestId: string, likeness: Likeness) {
    const except = this.taken.get(JSON.stringify(likeness));
    return { requestId, likeness, ...(except && { except }) };
  }

  /** The same question, with what's now taken out: these screens' answers are no longer theirs. */
  private recount(frameIds: string[]): void {
    if (!this.asked) return;
    this.asked = this.asking(this.asked.requestId, this.asked.likeness);
    for (const id of frameIds) {
      this.live.delete(id);
      this.saved.delete(id);
      this.woken.delete(id);
    }
    this.askedAt = Date.now();
    this.publish();
  }

  stop(): void {
    if (!this.asked) return;
    this.clear();
    this.publish();
  }

  /** A screen said how many it has. One that answers an earlier question isn't heard. */
  answered(frameId: string, msg: Found, fromSnapshot: boolean): void {
    if (msg.requestId !== this.asked?.requestId) return;
    const { count, variants, capped, settled } = msg;
    (fromSnapshot ? this.saved : this.live).set(frameId, { count, variants, capped, settled });
    this.publish();
  }

  /** The whole of what a screen last said, as one text to tell whether it says something else. */
  said(frameId: string): string {
    return JSON.stringify([this.asked?.requestId, this.live.get(frameId) ?? this.saved.get(frameId)]);
  }

  /** The screen left the board: what it said is of a page that's gone, and nothing is looked for in it. */
  forget(frameId: string): void {
    const said = [this.live, this.saved, this.woken].map((of) => of.delete(frameId)).includes(true);
    const followed = this.followed === frameId;
    if (followed) this.followed = null;
    if (said || followed) this.publish();
  }

  woke(frameId: string, now = Date.now()): void {
    this.woken.set(frameId, now);
  }

  /** Whether a screen's page is still to say its count: at rest, it's to be woken for it. */
  wants(frameId: string): boolean {
    return this.asked !== null && !this.live.get(frameId)?.settled && !this.woken.has(frameId);
  }

  /** Whether a screen was woken for its count and hasn't said it yet: it's kept live until it has, or has had its time. */
  holds(frameId: string, now = Date.now()): boolean {
    const at = this.woken.get(frameId);
    return at !== undefined && !this.live.get(frameId)?.settled && now - at < GIVE_UP;
  }

  count(frameId: string, s: Standing): ScreenCount {
    const live = this.live.get(frameId);
    const saved = this.saved.get(frameId);
    const as = (state: ScreenCount['state'], a: Answer | undefined): ScreenCount => ({
      frameId,
      state,
      count: a?.count ?? null,
      ...(a?.variants && { variants: a.variants }),
      capped: a?.capped ?? false,
    });
    if (live?.settled) return as('counted', live);
    if (this.mayCome(frameId, s)) return as('counting', live);
    const known = s.appUp ? (live ?? saved) : (saved ?? live);
    return as(known ? 'counted' : 'unknown', known);
  }

  /** Whether the screen's page may still say it. */
  private mayCome(frameId: string, { now, appUp, isResting }: Standing): boolean {
    const wokenAt = this.woken.get(frameId);
    // With the app down no page is coming: its snapshot is what there is, once it has been read.
    if (!appUp) return !this.saved.has(frameId) && !this.live.has(frameId) && now - this.askedAt < GIVE_UP / 4;
    if (wokenAt === undefined && isResting(frameId)) return true;
    return now - (wokenAt ?? this.askedAt) < GIVE_UP;
  }

  /** Changes whenever anything here does. */
  version = (): number => this.changes;

  subscribe = (listener: Listener): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  private clear(): void {
    this.subjectNow = null;
    this.followed = null;
    this.asked = null;
    this.live.clear();
    this.saved.clear();
    this.woken.clear();
  }

  private publish(): void {
    this.changes++;
    for (const l of [...this.listeners]) l();
  }
}

export interface Tally {
  total: number;
  /** How many of those are variants; absent where none are. */
  variants?: number;
  /** Screens with at least one. */
  screens: number;
  /** There may be more: a cap was met, or a screen couldn't be counted. */
  atLeast: boolean;
  /** Screens still to say. */
  waiting: number;
}

/** The counts put together, as they are listed. */
export function tally(counts: readonly ScreenCount[]): Tally {
  const variants = counts.reduce((sum, c) => sum + (c.variants ?? 0), 0);
  return {
    ...(variants && { variants }),
    total: counts.reduce((sum, c) => sum + (c.count ?? 0), 0),
    screens: counts.filter((c) => c.count).length,
    atLeast: counts.some((c) => c.capped || c.state === 'unknown'),
    waiting: counts.filter((c) => c.state === 'counting').length,
  };
}

/**
 * How far an edit to the element reaches, for Claude: itself and those like it, each page counted once (the screen of it
 * that shows most), since the same page at three sizes is the same markup, and so are two addresses of one param route;
 * and how many screens show one. While screens are still to answer it's what is known so far, said to be at least that.
 */
export function reachOf(
  subject: Subject,
  counts: readonly ScreenCount[],
  frames: readonly Pick<FrameModel, 'id' | 'path'>[],
  pages: EditPages = NO_ROUTES,
): SimilarReach {
  const pageOf = new Map(frames.map((f) => [f.id, pages.keyOf(f.path)]));
  const perPage = new Map<string, { n: number; variants: number }>();
  let screens = 0;
  for (const c of counts) {
    const page = pageOf.get(c.frameId);
    if (page === undefined) continue;
    // Its own screen leaves the selected one out of its count.
    const here = (c.count ?? 0) + (c.frameId === subject.frameId ? 1 : 0);
    if (here > 0) screens++;
    if (here > (perPage.get(page)?.n ?? 0)) perPage.set(page, { n: here, variants: c.variants ?? 0 });
  }
  const sumOf = (key: 'n' | 'variants') => [...perPage.values()].reduce((sum, p) => sum + p[key], 0);
  const count = sumOf('n');
  const { atLeast, waiting } = tally(counts);
  const variants = sumOf('variants');
  return boundedReach({
    count,
    ...(variants && { variants }),
    screens,
    ...((atLeast || waiting > 0) && { atLeast: true as const }),
  });
}

/** The shell's own. */
export const similarCounts = new SimilarCounts();
