// Asking the screen for its element tree while the Layers tab shows, and what is kept between readings (treeState.ts
// decides what becomes of it). One question counts at a time: the newest. It is all view state, never saved.

import type { Box } from '../model/viewport.ts';
import { MAX_TREE_OPEN, MAX_TREE_QUERY, type TreeAnswer, type TreeAsk, type TreeRow } from '../shared/elementTree.ts';
import type { ShellMessage } from '../shared/protocol.ts';
import { ReadPacer } from './readPacer.ts';
import type { RestingScreens } from './restingScreens.ts';
import { openToSend, sameRows, settledAnswer, type TreeView } from './treeState.ts';

/** A screen that doesn't answer in this long is said not to be answering. */
const SILENT_AFTER = 2000;
/** A pick with no `selected` back in this long was of an element that has gone. */
const PICK_AFTER = 500;

export interface TreeSelected {
  id: string;
  /** Where it is on the board. */
  box: Box;
}

export interface TreeSnapshot {
  /** The screen the rows are of. */
  frameId: string | null;
  state: 'reading' | 'silent' | 'ready';
  rows: TreeRow[];
  omitted: number;
  stopped: boolean;
  cursor: string | null;
  query: string;
}

interface Deps {
  send: (frameId: string, msg: ShellMessage) => void;
  resting: Pick<RestingScreens, 'showsSnapshot' | 'whenLive'>;
  /** Bring what was picked in the tree into sight. */
  show: (box: Box) => void;
  /** Let go of the element selected in this screen, and keep the screen selected. */
  letGo: (frameId: string) => void;
}

/** A question sent and not answered. */
interface Question {
  requestId: string;
  filtered: boolean;
  reveal?: string;
}

const UNREAD: Pick<TreeSnapshot, 'state' | 'rows' | 'omitted' | 'stopped' | 'cursor'> = {
  state: 'reading',
  rows: [],
  omitted: 0,
  stopped: false,
  cursor: null,
};

export class TreeReader {
  private current: TreeSnapshot = { frameId: null, query: '', ...UNREAD };
  private open: ReadonlySet<string> = new Set();
  /** Whether the tab is showing the screen. */
  private on = false;
  private selected: string | null = null;
  /** A new selection the page hasn't yet answered a question to open the way to. */
  private reveal: string | null = null;
  /** Counts the questions, so what was waiting for an older one gives up. */
  private turn = 0;
  private busy = false;
  private waiting: Question | null = null;
  /** The page changed while a question was out. */
  private dirty = false;
  /** Whether the rows shown are a filter's matches. */
  private matches = false;
  private silence: ReturnType<typeof setTimeout> | undefined;
  /** The row picked, until the page says it's selected, and then until the board has it. */
  private picking: string | null = null;
  private arrived: string | null = null;
  /** Rows picked and then picked over, whose `selected` may still be on its way. */
  private readonly overtaken = new Set<string>();
  private pickTimer: ReturnType<typeof setTimeout> | undefined;
  private readonly pacer = new ReadPacer(() => void this.ask());
  private readonly listeners = new Set<() => void>();

  constructor(private readonly deps: Deps) {}

  snapshot = (): TreeSnapshot => this.current;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  /** The screen the tab shows now, or null when it shows none, and what is selected in it. */
  look(frameId: string | null, selected: TreeSelected | null): void {
    const turned = this.turnTo(frameId);
    const picked = this.note(selected);
    if (turned || picked) void this.ask();
  }

  setQuery(query: string): void {
    this.publish({ query: query.slice(0, MAX_TREE_QUERY) });
    void this.ask();
  }

  toggle(id: string, open: boolean): void {
    const next = new Set(this.open);
    next.delete(id);
    if (open) next.add(id);
    this.open = next;
    void this.ask();
  }

  moveTo(id: string): void {
    if (id !== this.current.cursor) this.publish({ cursor: id });
  }

  /** Outlines a row's element on the page. A resting screen is left to rest. */
  point(id: string | null): void {
    const { frameId } = this.current;
    if (!this.on || !frameId || this.deps.resting.showsSnapshot(frameId)) return;
    this.deps.send(frameId, id === null ? { type: 'point-away' } : { type: 'point-to', id });
  }

  pick(id: string): void {
    const { frameId } = this.current;
    if (!this.on || !frameId) return;
    this.moveTo(id);
    clearTimeout(this.pickTimer);
    if (this.picking) this.overtaken.add(this.picking);
    this.overtaken.delete(id);
    this.picking = id;
    this.pickTimer = setTimeout(() => {
      this.dropPick();
      this.deps.letGo(frameId);
      void this.ask();
    }, PICK_AFTER);
    this.deps.send(frameId, { type: 'select', id });
  }

  /**
   * The page says an element is selected: the one picked here is brought into sight once the board has it, and it's
   * true that this was that pick.
   */
  landed(frameId: string, id: string): boolean {
    if (frameId !== this.current.frameId || id !== this.picking) return false;
    this.dropPick();
    this.arrived = id;
    return true;
  }

  /** A question is settled as the tab turns to another screen, so the one asked is the one shown. */
  answered(frameId: string, msg: { requestId: string; answer: TreeAnswer }): void {
    const question = this.waiting;
    if (frameId !== this.current.frameId || !question || msg.requestId !== question.requestId) return;
    this.settleQuestion();
    if (question.reveal === this.reveal) this.reveal = null;
    this.take(msg.answer, question.filtered);
    if (this.dirty) this.pacer.poke();
  }

  changed(frameId: string): void {
    if (!this.on || frameId !== this.current.frameId) return;
    // Asking over a question still out would drop its answer, and a page that never stops changing would show nothing.
    if (this.busy) this.dirty = true;
    else this.pacer.poke();
  }

  /** A page loaded in the screen: element ids belong to one load, so it all starts again. */
  ready(frameId: string): void {
    if (frameId !== this.current.frameId) return;
    this.forget();
    if (!this.on) return;
    this.deps.send(frameId, { type: 'follow-tree', on: true });
    void this.ask();
  }

  /** Turns to a screen, or away from it. True when there is one to read that wasn't being shown. */
  private turnTo(frameId: string | null): boolean {
    const other = frameId !== null && frameId !== this.current.frameId;
    if (this.on === (frameId !== null) && !other) return false;
    this.stop();
    if (frameId === null) return false;
    if (other) {
      this.forget();
      this.selected = null;
      this.publish({ frameId });
    } else if (this.current.state === 'silent') this.publish({ state: 'reading' });
    this.on = true;
    this.deps.send(frameId, { type: 'follow-tree', on: true });
    return true;
  }

  /** Takes note of the selection. True when it is one the tree has to open the way to. */
  private note(selected: TreeSelected | null): boolean {
    if (selected && selected.id === this.arrived) {
      this.arrived = null;
      this.deps.show(selected.box);
    }
    const id = selected?.id ?? null;
    if (id === this.selected) return false;
    // Another element than the one picked: that pick is over, and mustn't move the board or let go of this one.
    this.arrived = null;
    // A pick this one replaced arriving late doesn't end the wait for the newer one.
    if (id !== this.picking && !(id && this.overtaken.has(id))) this.dropPick();
    this.selected = id;
    this.reveal = id;
    return id !== null;
  }

  private stop(): void {
    const { frameId } = this.current;
    if (!this.on || !frameId) return;
    this.on = false;
    this.turn++;
    this.settleQuestion();
    this.dropPick();
    this.arrived = null;
    this.dirty = false;
    this.pacer.cancel();
    this.deps.send(frameId, { type: 'follow-tree', on: false });
    this.deps.send(frameId, { type: 'point-away' });
  }

  /** Drops what was read of a page, and what was open in it. */
  private forget(): void {
    this.turn++;
    this.settleQuestion();
    this.dropPick();
    this.arrived = null;
    this.reveal = null;
    this.matches = false;
    this.open = new Set();
    this.publish(UNREAD);
  }

  private settleQuestion(): void {
    clearTimeout(this.silence);
    this.waiting = null;
    this.busy = false;
  }

  private dropPick(): void {
    clearTimeout(this.pickTimer);
    this.picking = null;
    this.overtaken.clear();
  }

  private async ask(): Promise<void> {
    const { frameId } = this.current;
    if (!this.on || !frameId) return;
    const turn = ++this.turn;
    this.settleQuestion();
    this.pacer.cancel();
    this.busy = true;
    this.dirty = false;
    // A resting screen has no page to ask: it's woken, and the question waits for it (restingScreens.ts).
    if (this.deps.resting.showsSnapshot(frameId)) {
      await this.deps.resting.whenLive(frameId);
      if (turn !== this.turn) return;
    }
    this.send(frameId, `tree${turn}`);
  }

  private send(frameId: string, requestId: string): void {
    const ask = this.question();
    this.waiting = { requestId, filtered: ask.query !== undefined, reveal: ask.reveal };
    this.silence = setTimeout(() => this.silent(), SILENT_AFTER);
    this.deps.send(frameId, { type: 'read-tree', requestId, ask });
  }

  /** What to ask now. A filter opens nothing, so a selection is only revealed without one. */
  private question(): TreeAsk {
    const { query } = this.current;
    const open = openToSend(this.open, this.current.rows, MAX_TREE_OPEN);
    const filtered = query.trim() !== '';
    const reveal = filtered ? null : this.reveal;
    return {
      open,
      ...(reveal && { reveal }),
      ...(!reveal && this.selected && { keep: this.selected }),
      ...(filtered && { query }),
    };
  }

  private silent(): void {
    this.settleQuestion();
    this.publish({ state: 'silent' });
    if (this.dirty) this.pacer.poke();
  }

  private take({ rows, omitted, ...answer }: TreeAnswer, filtered: boolean): void {
    const stopped = answer.stopped === true;
    const before = this.current;
    const was: TreeView = { open: this.open, cursor: before.cursor };
    const view = settledAnswer(was, before.rows, rows, filtered, this.matches);
    this.open = view.open;
    this.matches = filtered;
    const unchanged =
      before.state === 'ready' &&
      before.omitted === omitted &&
      before.stopped === stopped &&
      sameRows(before.rows, rows);
    if (!unchanged) this.publish({ state: 'ready', rows, omitted, stopped, cursor: view.cursor });
  }

  private publish(change: Partial<TreeSnapshot>): void {
    this.current = { ...this.current, ...change };
    for (const listener of [...this.listeners]) listener();
  }
}
