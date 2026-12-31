// What asking the live page has taught the canvas about a project, kept for the session: each question is asked once, and
// what came of it stays until the canvas is closed (the project's files are the source of truth, so nothing is saved).
// Asking goes through `classAnswers.ts`, which checks what the page says; this decides what to ask and what to keep.

import { parseColor } from '../model/colors.ts';
import type { ProbeAsk } from '../shared/classProbe.ts';
import type { BootstrapUnread } from '../shared/project.ts';
import { classAnswers, type Heard } from './classAnswers.ts';
import { bootstrapAsks, inBatches, learned, type ProbedBootstrap } from './classProbes.ts';

export interface ProbeSession {
  /** Bootstrap's values were asked of a page and it answered every question. */
  bootstrapDone: boolean;
  probed: ProbedBootstrap;
  found: string[];
  missed: string[];
  /** Every value was asked for, since no source says what was changed (`BootstrapUnread.whole`). */
  whole?: boolean;
  /** For each `bg-*` or `text-*` class asked: whether the page says it sets a colour. */
  colors: Map<string, boolean>;
}

const sessions = new Map<string, ProbeSession>();

/** The session of a project, started empty. */
export function sessionOf(key: string): ProbeSession {
  let session = sessions.get(key);
  if (!session) {
    session = { bootstrapDone: false, probed: {}, found: [], missed: [], colors: new Map() };
    sessions.set(key, session);
  }
  return session;
}

/** How a question reaches a screen: its id, the request and what is asked. */
export type SendProbe = (frameId: string, requestId: string, asks: ProbeAsk[]) => void;

/** Ask a screen, a batch at a time (never more than the cap in one question). Null when any batch goes unanswered. */
async function askAll(frameId: string, asks: ProbeAsk[], send: SendProbe): Promise<Heard[] | null> {
  const heard: Heard[] = [];
  for (const batch of inBatches(asks)) {
    const answer = await classAnswers.ask(frameId, batch, (requestId, a) => send(frameId, requestId, a));
    if (!answer) return null;
    heard.push(answer);
  }
  return heard;
}

/** Join what several answers said into one: the first window width, every value and every nothing. */
function together(list: Heard[]): Heard {
  return {
    viewport: Math.max(0, ...list.map((h) => h.viewport)),
    values: new Map(list.flatMap((h) => [...h.values])),
    nothing: list.flatMap((h) => h.nothing),
  };
}

/** Ask a screen for the Bootstrap values the Sass couldn't be read for, once. True when it was asked and answered. */
export async function askBootstrap(
  session: ProbeSession,
  unread: BootstrapUnread,
  frameId: string,
  send: SendProbe,
): Promise<boolean> {
  if (session.bootstrapDone) return false;
  const asks = bootstrapAsks(unread);
  if (!asks.length) return false;
  const answers = await askAll(frameId, asks, send);
  if (!answers || session.bootstrapDone) return false;
  const { probed, found, missed } = learned(unread, together(answers));
  Object.assign(session, { bootstrapDone: true, probed, found, missed, whole: unread.whole === true });
  return true;
}

/** Whether a colour came of a class: the page gave it a value, and the value is not clear. */
const setsColor = (value: string | undefined): boolean => value !== undefined && (parseColor(value)?.a ?? 0) > 0;

/** Ask a screen whether each of these classes sets a colour, those not asked already. True when anything new was learned. */
export async function askColors(
  session: ProbeSession,
  asks: ProbeAsk[],
  frameId: string,
  send: SendProbe,
): Promise<boolean> {
  const fresh = asks.filter((a) => !session.colors.has(a.cls));
  if (!fresh.length) return false;
  const answers = await askAll(frameId, fresh, send);
  if (!answers) return false;
  const { values } = together(answers);
  for (const { cls } of fresh) session.colors.set(cls, setsColor(values.get(cls)));
  return true;
}

/** What there is to ask just now: the Bootstrap values and the screen to ask them of, and the Tailwind names and theirs. */
export interface ToAsk {
  unread: BootstrapUnread | undefined;
  screen: string | undefined;
  guesses: ProbeAsk[];
  selectedFrame: string | undefined;
}

/** Ask what there is to ask, the Bootstrap values first. True when anything new was learned. */
export async function learn(session: ProbeSession, now: ToAsk, send: SendProbe): Promise<boolean> {
  const asked = now.unread && now.screen ? await askBootstrap(session, now.unread, now.screen, send) : false;
  const colored =
    now.guesses.length && now.selectedFrame ? await askColors(session, now.guesses, now.selectedFrame, send) : false;
  return asked || colored;
}
