// What a Chrome performance trace says the time went on: the CPU each thread of each process used, and the kinds of work
// it was, for `measureBoard.ts --trace`. Reading only; how the trace is taken is `takeTrace`.

import type { Browser } from 'playwright-core';

/** The parts of a trace event read here. Times are in microseconds. */
export interface TraceEvent {
  name: string;
  ph: string;
  pid: number;
  tid: number;
  ts?: number;
  /** How long the event took, and how much of that its thread was running. */
  dur?: number;
  tdur?: number;
  args?: { name?: string };
}

export interface ThreadCost {
  /** `Renderer CrRendererMain`, as Chrome names them, and which process, since a board has several renderers. */
  thread: string;
  /** Milliseconds of CPU for each second traced. */
  msPerSecond: number;
  /** The events that had the most time of their own (what's inside them taken off), in the same unit. */
  work: Record<string, number>;
}

const CATEGORIES = ['toplevel', 'devtools.timeline', 'cc', 'viz', 'gpu', 'blink', '__metadata'];
const WORK_SHOWN = 8;
/** Threads using less than this, in ms a second, aren't worth a line. */
const LEAST = 0.5;

const round = (n: number) => Math.round(n * 100) / 100;

function namesOf(events: readonly TraceEvent[]): (e: TraceEvent) => string {
  const processes = new Map<number, string>();
  const threads = new Map<string, string>();
  for (const e of events) {
    if (e.ph !== 'M' || !e.args?.name) continue;
    if (e.name === 'process_name') processes.set(e.pid, e.args.name);
    if (e.name === 'thread_name') threads.set(`${e.pid}:${e.tid}`, e.args.name);
  }
  return (e) => `${processes.get(e.pid) ?? '?'} ${e.pid} ${threads.get(`${e.pid}:${e.tid}`) ?? e.tid}`;
}

/** Each event's CPU less that of the events inside it, added up by name; events of one thread, whole ones only. */
function ownTime(events: readonly TraceEvent[]): Map<string, number> {
  const own = new Map<string, number>();
  const add = (name: string, us: number) => own.set(name, (own.get(name) ?? 0) + us);
  const open: { end: number; name: string }[] = [];
  const inOrder = [...events].sort((a, b) => (a.ts ?? 0) - (b.ts ?? 0) || (b.dur ?? 0) - (a.dur ?? 0));
  for (const e of inOrder) {
    const at = e.ts ?? 0;
    while (open.length && open[open.length - 1].end <= at) open.pop();
    const cpu = e.tdur ?? 0;
    add(e.name, cpu);
    const outer = open.at(-1);
    if (outer) add(outer.name, -cpu);
    open.push({ end: at + (e.dur ?? 0), name: e.name });
  }
  return own;
}

/** The threads that used the CPU, costliest first, over `seconds` of trace. */
export function threadCosts(events: readonly TraceEvent[], seconds: number): ThreadCost[] {
  const nameOf = namesOf(events);
  const byThread = new Map<string, TraceEvent[]>();
  for (const e of events) {
    if (e.ph !== 'X') continue;
    const list = byThread.get(nameOf(e));
    if (list) list.push(e);
    else byThread.set(nameOf(e), [e]);
  }
  const perSecond = (us: number) => round(us / 1000 / seconds);
  return [...byThread]
    .map(([thread, list]) => {
      const own = [...ownTime(list)].sort((a, b) => b[1] - a[1]);
      return {
        thread,
        msPerSecond: perSecond(own.reduce((sum, [, us]) => sum + us, 0)),
        work: Object.fromEntries(own.slice(0, WORK_SHOWN).map(([name, us]) => [name, perSecond(us)])),
      };
    })
    .filter((t) => t.msPerSecond >= LEAST)
    .sort((a, b) => b.msPerSecond - a.msPerSecond);
}

/** Trace every process of the browser for `seconds`. The tracing itself costs, so take the CPU share without it. */
export async function takeTrace(browser: Browser, seconds: number): Promise<TraceEvent[]> {
  const session = await browser.newBrowserCDPSession();
  const events: TraceEvent[] = [];
  session.on('Tracing.dataCollected', ({ value }) => void events.push(...(value as unknown as TraceEvent[])));
  const done = new Promise<void>((resolve) => session.once('Tracing.tracingComplete', () => resolve()));
  await session.send('Tracing.start', {
    transferMode: 'ReportEvents',
    traceConfig: { includedCategories: CATEGORIES, recordMode: 'recordAsMuchAsPossible' },
  });
  await new Promise((resolve) => setTimeout(resolve, seconds * 1000));
  await session.send('Tracing.end');
  await done;
  await session.detach();
  return events;
}
