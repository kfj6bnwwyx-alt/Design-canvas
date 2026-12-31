// Asking a screen's page what utility classes do on it (shared/classProbe.ts) and taking its answer as a message from a
// page: only from the screen that was asked, only once, only for the classes asked and with a value that is what the
// property can be. A screen that says nothing in time is taken as having no answer.

import { parseColor } from '../model/colors.ts';
import { MAX_PROBE, type ProbeAnswer, type ProbeAsk, type ProbeProp } from '../shared/classProbe.ts';
import type { InspectorMessage } from '../shared/protocol.ts';

type Probed = Extract<InspectorMessage, { type: 'classes-probed' }>;

/** How long a screen is let take to answer, in ms. */
export const PROBE_TIMEOUT = 1500;

/** What a page told, as far as it is believable: its window width and the classes it answered for, with values that fit. */
export interface Heard {
  viewport: number;
  /** A class and the value its property came to; a class that did nothing is not here. */
  values: Map<string, string>;
  /** The classes asked that did nothing, or whose answer was no value of that property. */
  nothing: string[];
}

const PX = /^-?\d+(\.\d+)?px$/;
/** The widest length that is believable for a spacer, a type size or a corner, in px. */
const MAX_PX = 10_000;

/** Whether a page's answer is a value its property can have. */
export function fitsProp(prop: ProbeProp, value: string): boolean {
  if (prop === 'color' || prop === 'background-color') return parseColor(value) !== null;
  return PX.test(value) && Math.abs(Number.parseFloat(value)) <= MAX_PX;
}

/** An answer taken for what was asked: the same classes, once each, with values that fit; null when it can't be. */
export function heard(asked: readonly ProbeAsk[], msg: Probed): Heard | null {
  if (!Number.isFinite(msg.viewport) || msg.viewport < 0 || msg.answers.length > MAX_PROBE) return null;
  const props = new Map(asked.map((a) => [a.cls, a.prop]));
  const out: Heard = { viewport: msg.viewport, values: new Map(), nothing: [] };
  const seen = new Set<string>();
  for (const a of msg.answers as ProbeAnswer[]) {
    const prop = props.get(a.cls);
    if (!prop || seen.has(a.cls)) continue;
    seen.add(a.cls);
    if (a.value !== null && fitsProp(prop, a.value)) out.values.set(a.cls, a.value);
    else out.nothing.push(a.cls);
  }
  return out;
}

interface Waiting {
  frameId: string;
  asked: ProbeAsk[];
  done: (answer: Heard | null) => void;
}

const waiting = new Map<string, Waiting>();
let seq = 0;

export const classAnswers = {
  /**
   * Ask a screen's page about some classes. Resolves to what it said, or null when it doesn't answer in time or says
   * nothing believable.
   */
  ask: (
    frameId: string,
    asked: ProbeAsk[],
    send: (requestId: string, asks: ProbeAsk[]) => void,
    timeout = PROBE_TIMEOUT,
  ): Promise<Heard | null> =>
    new Promise((resolve) => {
      const requestId = `c${++seq}`;
      const done = (answer: Heard | null) => {
        clearTimeout(timer);
        waiting.delete(requestId);
        resolve(answer);
      };
      const timer = setTimeout(() => done(null), timeout);
      waiting.set(requestId, { frameId, asked, done });
      send(requestId, asked);
    }),
  /** A screen said something with a request id: taken only if that screen was asked. */
  answered: (frameId: string, msg: Probed): void => {
    const w = waiting.get(msg.requestId);
    if (w?.frameId === frameId) w.done(heard(w.asked, msg));
  },
};
