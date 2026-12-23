import { expect, it } from 'vitest';
import { type TraceEvent, threadCosts } from './boardTrace.ts';

const named = (name: string, tid: number, value: string): TraceEvent => ({
  name,
  ph: 'M',
  pid: 7,
  tid,
  args: { name: value },
});
const work = (name: string, tid: number, ts: number, dur: number, tdur = dur): TraceEvent => ({
  name,
  ph: 'X',
  pid: 7,
  tid,
  ts,
  dur,
  tdur,
});

it('says what each thread used a second, each kind of work without what ran inside it', () => {
  const events = [
    named('process_name', 0, 'Renderer'),
    named('thread_name', 1, 'Main'),
    named('thread_name', 2, 'Compositor'),
    work('Task', 1, 0, 10_000),
    // Inside the task, waiting for half its time; then one inside that.
    work('Layout', 1, 1000, 6000, 3000),
    work('Style', 1, 2000, 1000),
    // After the first task has ended.
    work('Task', 1, 20_000, 4000),
    work('Draw', 2, 0, 20_000),
    // Too little to be worth a line.
    work('Idle', 3, 0, 100),
  ];
  expect(threadCosts(events, 2)).toEqual([
    { thread: 'Renderer 7 Compositor', msPerSecond: 10, work: { Draw: 10 } },
    { thread: 'Renderer 7 Main', msPerSecond: 7, work: { Task: 5.5, Layout: 1, Style: 0.5 } },
  ]);
});
