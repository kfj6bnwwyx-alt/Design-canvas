// What the board knows of the instances of the component whose page is open: what is asked of the screens, what each has
// said, and which are still to be woken for it. View state only: never saved. One for the page, like `similarCounts`.

import type { Countable } from '../shared/components.ts';
import type { InstancesAsk } from '../shared/instances.ts';
import type { InspectorMessage } from '../shared/protocol.ts';
import { GIVE_UP, type Standing } from './similarCounts.ts';

type Found = Extract<InspectorMessage, { type: 'instances-found' }>;
export type InstancesOf = Pick<InstancesAsk, 'file' | 'name' | 'from' | 'to' | 'users'>;

export interface OnBoard {
  count: number;
  /** Screens with at least one. */
  screens: number;
  /** Screens still to say. */
  waiting: number;
  /** A cap was met, or a screen couldn't be counted: there may be more. */
  atLeast: boolean;
  /** Some were told apart only by where they sit. */
  unsure: boolean;
  /** No page that answered has source marks, or none of this component's could be told by them. */
  unmarked: boolean;
  /** The first screen with one, in the board's order. */
  first: string | null;
  /** Every page that answered was told of this component by its own build, whatever its elements can tell. */
  told: boolean;
  /** Some page's build answers such questions. */
  tells: boolean;
}

const NOT_COUNTED: OnBoard = {
  count: 0,
  screens: 0,
  waiting: 0,
  atLeast: true,
  unsure: false,
  unmarked: false,
  first: null,
  told: false,
  tells: false,
};

type ScreenState = { answer: Found | null; state: 'counted' | 'counting' | 'unknown' };

export class InstanceCounts {
  private asked: InstancesAsk | null = null;
  private keyed: string | null = null;
  private askedAt = 0;
  private readonly answers = new Map<string, Found>();
  private readonly wokenAt = new Map<string, number>();
  private readonly listeners = new Set<() => void>();
  private n = 0;
  private quiet = false;
  /** Known for as long as the tab is open: a project's build doesn't change between components. */
  private tells = false;
  private changes = 0;

  /** What it was started for, or null while nothing is counted. */
  key(): string | null {
    return this.keyed;
  }

  ask(): InstancesAsk | null {
    return this.asked;
  }

  outlined(): boolean {
    return !!this.asked?.outline;
  }

  /** `quiet`: its own elements can't tell it, so screens are only woken where a page's build can. */
  start(key: string, of: InstancesOf, now = Date.now(), quiet = false): void {
    this.clear();
    this.quiet = quiet;
    this.keyed = key;
    this.asked = { ...of, requestId: `i${++this.n}`, outline: false };
    this.askedAt = now;
    this.publish();
  }

  setOutline(outline: boolean): void {
    if (!this.asked) return;
    this.asked = { ...this.asked, outline };
    // Those that were woken and have said their count may be at rest again, and are to be woken for this.
    for (const id of [...this.wokenAt.keys()]) if (this.answers.get(id)?.settled) this.wokenAt.delete(id);
    this.publish();
  }

  stop(): void {
    if (!this.asked) return;
    this.clear();
    this.publish();
  }

  answered(frameId: string, msg: Found): void {
    if (msg.requestId !== this.asked?.requestId) return;
    this.answers.set(frameId, msg);
    this.tells ||= msg.told !== undefined;
    this.publish();
  }

  woke(frameId: string, now = Date.now()): void {
    this.wokenAt.set(frameId, now);
  }

  /** The screen left the board: what it said is of a page that's gone. */
  forget(frameId: string): void {
    const waited = this.wokenAt.delete(frameId);
    if (this.answers.delete(frameId) || waited) this.publish();
  }

  /** Whether waking a screen may bring a count; where only a page's build could tell, one is tried first. */
  private mayWake(): boolean {
    return !this.quiet || this.tells || (this.answers.size === 0 && this.wokenAt.size === 0);
  }

  /** Whether a screen at rest is to be woken: to say its count, or, once, to have its outlines drawn. */
  wants(frameId: string): boolean {
    if (this.asked === null || this.wokenAt.has(frameId) || !this.mayWake()) return false;
    return !this.answers.get(frameId)?.settled || this.keeps(frameId);
  }

  /** Whether a screen woken to say its count is still to say it. */
  holds(frameId: string, now = Date.now()): boolean {
    const at = this.wokenAt.get(frameId);
    return at !== undefined && !this.answers.get(frameId)?.settled && now - at < GIVE_UP;
  }

  /** Whether instances are outlined in a screen, so that once live it stays so: a snapshot has no outlines. */
  keeps(frameId: string): boolean {
    return this.outlined() && (this.answers.get(frameId)?.count ?? 0) > 0;
  }

  private screen(frameId: string, { now, appUp, isResting }: Standing): ScreenState {
    const answer = this.answers.get(frameId) ?? null;
    if (answer?.settled) return { answer, state: 'counted' };
    const wokenAt = this.wokenAt.get(frameId);
    const asleep = appUp && wokenAt === undefined && isResting(frameId) && this.mayWake();
    const coming = asleep || now - (wokenAt ?? this.askedAt) < (appUp ? GIVE_UP : GIVE_UP / 4);
    if (coming) return { answer, state: 'counting' };
    return { answer, state: answer ? 'counted' : 'unknown' };
  }

  summary(frames: readonly { id: string }[], standing: Standing): OnBoard {
    if (!this.asked) return NOT_COUNTED;
    const screens = frames.map((f) => ({ id: f.id, ...this.screen(f.id, standing) }));
    const answered = screens.filter((s) => s.answer);
    const with1 = answered.filter((s) => (s.answer as Found).count > 0);
    const waiting = screens.filter((s) => s.state === 'counting').length;
    return {
      count: with1.reduce((sum, s) => sum + (s.answer as Found).count, 0),
      screens: with1.length,
      waiting,
      atLeast: screens.some((s) => s.state === 'unknown' || s.answer?.capped || s.answer?.marked === false),
      unsure: answered.some((s) => s.answer?.unsure),
      unmarked: waiting === 0 || answered.length === screens.length ? allUnmarked(answered) : false,
      first: with1[0]?.id ?? null,
      told: answered.length > 0 && answered.every((s) => s.answer?.told),
      tells: this.tells,
    };
  }

  version = (): number => this.changes;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  private clear(): void {
    this.asked = null;
    this.keyed = null;
    this.answers.clear();
    this.wokenAt.clear();
  }

  private publish(): void {
    this.changes++;
    for (const l of [...this.listeners]) l();
  }
}

const allUnmarked = (answered: { answer: Found | null }[]): boolean =>
  answered.length > 0 && answered.every((s) => s.answer && !s.answer.marked);

/**
 * What was found, by whether all of a component's instances can be told by the marks of its own elements
 * (server/components/countable.ts). Where every page's build told of it, that doesn't matter.
 */
export function ofCountable(on: OnBoard, countable: Countable): OnBoard {
  if (on.told || countable === 'yes') return on;
  if (countable === 'no' && !on.tells) return { ...on, unmarked: true, first: null };
  return { ...on, atLeast: true };
}

/** What the component's page says of the board. */
export function onBoardText({ count, screens, waiting, atLeast, unsure, unmarked }: OnBoard): string {
  if (unmarked) return 'The canvas can’t count these here';
  if (count === 0) {
    if (waiting > 0) return 'Counting…';
    return atLeast ? 'None found so far' : 'None on the board';
  }
  const hedge = atLeast ? 'At least ' : unsure ? 'About ' : '';
  const on = `${screens} ${screens === 1 ? 'screen' : 'screens'}`;
  return `${hedge}${count} on ${on}${waiting > 0 ? ' so far' : ''}`;
}

/** The shell's own. */
export const instanceCounts = new InstanceCounts();
