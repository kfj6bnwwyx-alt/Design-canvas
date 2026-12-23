// Whether a held page changes from outside its animation loops (lateFrames.ts): a change to its document made from a
// timer, an event or data arriving, a chain of frames started outside any frame, as a library waking its ticker
// does, or a `setTimeout` callback having run (timerWrap.ts), as one starting a tween on a held ticker changes nothing
// until the ticker's next frame. What a loop's own frame changes is no such change, or a loop that redraws the page every frame would never be
// held: right after each of a loop's callbacks (told by the frame hold, `FrameEvent`), what it changed is taken off
// the observer unread. Changes reach the observer's callback only after the script that made them, so this is the
// only way to tell whose they were. It watches only while frames are held: a screen in use costs nothing here.
//
// Only news counts (routine.ts): a timer's key (timerKeys.ts), a chain's first function or a kind of change to an
// element that has come a third time at a steady period of a few seconds or less (a clock, a poll that re-renders) is
// the page's routine, and neither opens a window nor keeps the page from being quiet. An element coming to hold more
// elements than it ever has (a message added to a list) is new content, never routine, and is said to be (`grew`):
// it's let in even after a run that ran its longest (leeway.ts). `setInterval` isn't heard at all; what its
// callback changes in the document is, as any change is.

import { observerFor } from './docObserver.ts';
import type { FrameEvent } from './frameHold.ts';
import { openRootsIn } from './openRoots.ts';
import { pageChanged } from './pageStir.ts';
import { Routine, type Source } from './routine.ts';

const EVERYTHING: MutationObserverInit = { subtree: true, childList: true, attributes: true, characterData: true };
/** The most open shadow roots watched besides the document: a page of many components still costs a bounded walk. */
const MAX_WATCHED_ROOTS = 200;

export class PageChanges {
  private observer: MutationObserver | null = null;
  private readonly routine = new Routine();

  constructor(
    /** The page changed from outside its loops, in a way it doesn't every few seconds anyway; `grew` if a list grew. */
    private readonly changed: (grew: boolean) => void,
    /** The page's own frames changed it: what a window is open for is still moving. */
    private readonly moved: () => void = () => {},
    private readonly now: () => number = () => performance.now(),
    private readonly doc: Document = document,
  ) {}

  watch(on: boolean): void {
    if (on && !this.observer) {
      this.observer = observerFor(this.doc, (records) => this.heard(records));
      this.observer?.observe(this.doc.documentElement, EVERYTHING);
      this.roots = 0;
      this.watchRoots(this.doc);
    } else if (!on && this.observer) {
      this.observer.disconnect();
      this.observer = null;
    }
  }

  /** How many shadow roots are watched now. */
  private roots = 0;

  /**
   * The open shadow roots in and under `node` watched too: a document's observer doesn't see into them, and a
   * component's own toast, appended in its root from a message or data arriving, would otherwise go unheard.
   */
  private watchRoots(node: Node): void {
    if (!this.observer || this.roots >= MAX_WATCHED_ROOTS) return;
    for (const root of openRootsIn(node, MAX_WATCHED_ROOTS - this.roots)) {
      this.observer.observe(root, EVERYTHING);
      this.roots++;
    }
  }

  /** A page frame or timer, as the frame hold tells it (`FrameHold.onFrame`), with where it came from. */
  readonly frame = (event: FrameEvent, source?: Source): void => {
    if (!this.observer) return;
    if (event === 'start' || event === 'timer') {
      if (!source || !this.routine.seen(source, this.now())) this.changed(false);
      return;
    }
    const records = this.observer.takeRecords();
    if (!pageChanged(records)) return;
    this.moved();
    // What a chain that isn't a loop changes, frame by frame, is the animation the window is for: always news.
    if (event === 'other') this.changed(false);
  };

  /** Changes made outside any frame: news unless each kind of change, on each element, comes every few seconds anyway. */
  private heard(records: MutationRecord[]): void {
    const now = this.now();
    for (const record of records) {
      for (const node of record.addedNodes) if (node.nodeType === Node.ELEMENT_NODE) this.watchRoots(node);
    }
    const { kinds, growth } = changedKinds(records);
    for (const [target, gained] of growth) if (this.grewPast(target, gained)) kinds.get(target)?.add(GREW);
    if (this.news(kinds, now)) this.changed([...kinds.values()].some((set) => set.has(GREW)));
  }

  /** Whether any of these kinds of change is news: growth always, anything else unless it's routine. */
  private news(kinds: Map<Node, Set<string>>, now: number): boolean {
    let news = false;
    for (const [target, set] of kinds) {
      for (const kind of set) if (kind === GREW || !this.routine.seen(target, now, kind)) news = true;
    }
    return news;
  }

  /** The most elements each element that has grown has held. */
  private readonly most = new WeakMap<Node, number>();

  /**
   * Whether an element that gained `gained` elements holds more than it ever has: a list growing. One that grows back
   * to what it held before (a spinner put in again, a toast shown again in the same place, a list that's trimmed and
   * filled) is showing what it showed, and may be routine.
   */
  private grewPast(target: Node, gained: number): boolean {
    const count = (target as ParentNode).childElementCount;
    if (typeof count !== 'number') return true;
    const most = this.most.get(target) ?? count - gained;
    this.most.set(target, Math.max(most, count));
    return count > most;
  }
}

/** The kind of change an element has when it holds more elements than it ever has: new content, never routine. */
const GREW = 'grew';

/**
 * Each element changed, with the kinds of change made to it (its children or text, or which attribute), and those
 * whose children gained more elements than they lost, by how many. Children replaced by as many (a poll writing its
 * rows afresh) are a rewrite like any other. What's changed inside an element added in the same batch is part of that
 * addition.
 */
function changedKinds(records: MutationRecord[]): { kinds: Map<Node, Set<string>>; growth: Map<Node, number> } {
  const added = addedElements(records);
  const growth = new Map<Node, number>();
  const kinds = new Map<Node, Set<string>>();
  for (const record of records) {
    if (!pageChanged([record]) || within(record.target, added)) continue;
    if (record.type === 'childList')
      growth.set(record.target, (growth.get(record.target) ?? 0) + elementsGained(record));
    noteKind(kinds, record.target, record.type === 'attributes' ? `@${record.attributeName}` : record.type);
  }
  for (const [target, gained] of growth) if (gained <= 0) growth.delete(target);
  return { kinds, growth };
}

function noteKind(kinds: Map<Node, Set<string>>, target: Node, kind: string): void {
  const seen = kinds.get(target);
  if (seen) seen.add(kind);
  else kinds.set(target, new Set([kind]));
}

function addedElements(records: MutationRecord[]): Set<Node> {
  const added = new Set<Node>();
  for (const record of records) {
    for (const node of record.addedNodes) if (node.nodeType === Node.ELEMENT_NODE) added.add(node);
  }
  return added;
}

/** Whether `node` is one of `added` or inside one. */
function within(node: Node, added: Set<Node>): boolean {
  for (let at: Node | null = node; at; at = at.parentNode) if (added.has(at)) return true;
  return false;
}

const elementCount = (nodes: NodeList) => {
  let count = 0;
  for (const node of nodes) if (node.nodeType === Node.ELEMENT_NODE) count++;
  return count;
};

const elementsGained = (record: MutationRecord) => elementCount(record.addedNodes) - elementCount(record.removedNodes);
