// What the board knows of the instances of the component whose page is open: what is asked of the screens, what each has
// said, and which are still to be woken for it. View state only: never saved. One for the page, like `similarCounts`.

import type { InstancesAsk } from '../shared/instances.ts';
import type { InspectorMessage } from '../shared/protocol.ts';
import { GIVE_UP, type Standing } from './similarCounts.ts';

type Found = Extract<InspectorMessage, { type: 'instances-found' }>;
export type InstancesOf = Pick<InstancesAsk, 'file' | 'from' | 'to' | 'users'>;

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
  /** No page that answered has source marks. */
  unmarked: boolean;
  /** The first screen with one, in the board's order. */
  first: string | null;
}

type ScreenState = { answer: Found | null; state: 'counted' | 'counting' | 'unknown' };

export class InstanceCounts {
  private asked: InstancesAsk | null = null;
  private keyed: string | null = null;
  private askedAt = 0;
  private readonly answers = new Map<string, Found>();
  private readonly wokenAt = new Map<string, number>();
  private readonly listeners = new Set<() => void>();
  private n = 0;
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

  start(key: string, of: InstancesOf, now = Date.now()): void {
    this.clear();
    this.keyed = key;
    this.asked = { ...of, requestId: `i${++this.n}`, outline: false };
    this.askedAt = now;
    this.publish();
  }

  setOutline(outline: boolean): void {
    if (!this.asked) return;
    this.asked = { ...this.asked, outline };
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
    this.publish();
  }

  woke(frameId: string, now = Date.now()): void {
    this.wokenAt.set(frameId, now);
  }

  wants(frameId: string): boolean {
    return this.asked !== null && !this.answers.get(frameId)?.settled && !this.wokenAt.has(frameId);
  }

  holds(frameId: string, now = Date.now()): boolean {
    const at = this.wokenAt.get(frameId);
    return at !== undefined && !this.answers.get(frameId)?.settled && now - at < GIVE_UP;
  }

  private screen(frameId: string, { now, appUp, isResting }: Standing): ScreenState {
    const answer = this.answers.get(frameId) ?? null;
    if (answer?.settled) return { answer, state: 'counted' };
    const wokenAt = this.wokenAt.get(frameId);
    const asleep = appUp && wokenAt === undefined && isResting(frameId);
    const coming = asleep || now - (wokenAt ?? this.askedAt) < (appUp ? GIVE_UP : GIVE_UP / 4);
    if (coming) return { answer, state: 'counting' };
    return { answer, state: answer ? 'counted' : 'unknown' };
  }

  summary(frames: readonly { id: string }[], standing: Standing): OnBoard {
    const screens = frames.map((f) => ({ id: f.id, ...this.screen(f.id, standing) }));
    const answered = screens.filter((s) => s.answer);
    const with1 = answered.filter((s) => (s.answer as Found).count > 0);
    const waiting = screens.filter((s) => s.state === 'counting').length;
    return {
      count: with1.reduce((sum, s) => sum + (s.answer as Found).count, 0),
      screens: with1.length,
      waiting,
      atLeast: screens.some((s) => s.state === 'unknown' || s.answer?.capped),
      unsure: answered.some((s) => s.answer?.unsure),
      unmarked: waiting === 0 || answered.length === screens.length ? allUnmarked(answered) : false,
      first: with1[0]?.id ?? null,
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
