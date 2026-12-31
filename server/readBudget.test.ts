import { expect, it, vi } from 'vitest';
import {
  attempt,
  bounded,
  goThrough,
  notingUnread,
  oneAtATime,
  READ_MS,
  ReadBudget,
  SPARE,
  spend,
  unreadNote,
  WHOLE,
} from './readBudget.ts';

it('gives each file a share by its length, with one time behind them all', () => {
  let now = 0;
  const budget = new ReadBudget(100, () => now);
  expect(budget.file(1000)).toBe(true);
  expect([budget.spend(50_000), budget.ranOut]).toEqual([true, false]);
  expect([budget.spend(100_000), budget.ranOut]).toEqual([false, true]);
  // It stays out until another file is begun.
  expect(budget.spend(0)).toBe(false);
  expect([budget.file(1000), budget.spend(10)]).toEqual([true, true]);
  now = 101;
  expect([budget.spend(10), budget.file(10), budget.ranOut]).toEqual([false, false, true]);
});

it('gives a list’s files so much between them, and an ordinary one what it needs whatever the others took', () => {
  const budget = new ReadBudget();
  const greedy = () => budget.file(400_000) && budget.spend(8_000_000);
  // Each takes 4.8 million past its own.
  expect(Array.from({ length: 5 }, greedy)).toEqual([true, true, true, true, false]);
  expect(budget.ranOut).toBe(true);
  expect([budget.file(400_000), budget.spend(2_400_000), budget.ranOut]).toEqual([true, true, false]);
});

const forever = () => {
  for (;;) spend(1000);
};

it('ends a read that has gone over its text too often, and says no more of it', () => {
  expect(bounded(10, forever)).toEqual({ read: false, by: 'steps' });
  expect(bounded(10, () => 'read')).toEqual({ read: true, value: 'read' });
  // Outside a read there is nothing to run out of.
  spend(1e12);
});

const steps = (n: number) => () => {
  for (let left = n; left > 0; left -= 1000) spend(Math.min(left, 1000));
  return 'read';
};

/** The thread's CPU time, as told to a read: each look at it is `each` ms after the last. */
function cpuGoes(each: number) {
  let ms = 0;
  return vi.spyOn(process, 'threadCpuUsage').mockImplementation(() => {
    ms += each;
    return { user: ms * 1000, system: 0 };
  });
}

it('gives a longer text more', () => {
  expect(bounded(0, steps(500_000)).read).toBe(true);
  expect(bounded(0, steps(500_001))).toEqual({ read: false, by: 'steps' });
  expect(bounded(10_000, steps(900_000)).read).toBe(true);
  expect(bounded(10_000, steps(900_001)).read).toBe(false);
});

it('goes by steps however slow the machine is, with the processor’s own time only behind them', () => {
  // A machine that did something else for an hour, as the wall clock tells it.
  let wall = 0;
  const clock = vi.spyOn(performance, 'now').mockImplementation(() => (wall += 3_600_000));
  expect(bounded(10_000, steps(900_000)).read).toBe(true);
  clock.mockRestore();
  const cpu = cpuGoes(READ_MS + 1);
  expect(bounded(10_000, steps(900_000))).toEqual({ read: false, by: 'clock' });
  cpu.mockRestore();
});

it('tries a file again that only the clock gave up', async () => {
  const look = () => notingUnread(async () => goThrough('app.css', 'clock', 'text', steps(100_000), 'none'));
  const cpu = cpuGoes(READ_MS + 1);
  expect(await look()).toEqual({ value: 'none', unread: ['app.css'] });
  cpu.mockRestore();
  expect(await look()).toEqual({ value: 'read', unread: [] });
});

it('has a read inside another go on from that one’s share, and end them both', () => {
  let after = false;
  const outer = bounded(0, () => {
    bounded(1e9, forever);
    after = true;
  });
  expect([outer, after]).toEqual([{ read: false, by: 'steps' }, false]);
});

it('takes text nested too deep for one that ran out, and lets any other error through', () => {
  const deep = (): number => deep() + 1;
  expect(attempt(deep)).toEqual({ read: false, by: 'depth' });
  expect(() => attempt(() => JSON.parse('{'))).toThrow(SyntaxError);
});

it('names a file that ran out, and goes through it again only once it has changed', async () => {
  const read = vi.fn((text: string) => (text.startsWith('slow') ? forever() : text));
  const ask = (text: string) => notingUnread(async () => goThrough('app.css', 'test', text, read, 'none'));
  expect(await ask('slow')).toEqual({ value: 'none', unread: ['app.css'] });
  expect(await ask('slow')).toEqual({ value: 'none', unread: ['app.css'] });
  expect(read).toHaveBeenCalledTimes(1);
  expect(await ask('quick')).toEqual({ value: 'quick', unread: [] });
  expect(await ask('slow')).toEqual({ value: 'none', unread: ['app.css'] });
  expect(read).toHaveBeenCalledTimes(3);
});

it('says which files it gave up, a few by name', () => {
  expect(unreadNote([])).toBeNull();
  expect(unreadNote(['a.css'])).toBe(
    "Couldn't read a.css: going through it takes too long, so nothing was taken from it.",
  );
  expect(unreadNote(['a', 'b', 'c', 'd', 'e'])).toContain('a, b, c and 2 more: going through them');
});

it('runs once for however many ask, and again for those who asked while it ran', async () => {
  let runs = 0;
  const waiting: (() => void)[] = [];
  const ask = oneAtATime(async () => {
    const run = ++runs;
    await new Promise<void>((done) => waiting.push(done));
    return run;
  });
  const first = ask();
  const rest = Array.from({ length: 50 }, () => ask());
  waiting.shift()?.();
  expect(await first).toBe(1);
  await vi.waitFor(() => expect(waiting).toHaveLength(1));
  waiting.shift()?.();
  expect(new Set(await Promise.all(rest))).toEqual(new Set([2]));
  expect(runs).toBe(2);
});

it('goes on after a run that failed', async () => {
  let runs = 0;
  const ask = oneAtATime(async () => {
    if (++runs === 1) throw new Error('gone');
    return runs;
  });
  const [first, second] = [ask(), ask()];
  await expect(first).rejects.toThrow('gone');
  expect(await second).toBe(2);
  expect(await ask()).toBe(3);
});

const names = (n: number) => Array.from({ length: n }, (_, i) => `f${i}`);
const reads = (what: string, files: string[], read: () => string) =>
  notingUnread(async () => files.map((f) => goThrough(f, what, f, read, '-')));

it('gives the files of one look so many steps between them, and the same answer at every look', async () => {
  // Each takes less than one may, and together more than a look has.
  const files = names(SPARE / 400_000 + 5);
  const first = await reads('whole', files, steps(400_000));
  expect(first.unread.length).toBeGreaterThan(0);
  expect(first.value[0]).toBe('read');
  expect(await reads('whole', files, steps(400_000))).toEqual(first);
  const within = await notingUnread(async () => [
    await reads('whole', files, steps(400_000)),
    await reads('inside', ['a'], steps(400_000)),
  ]);
  expect(within.value.map((v) => v.unread.length)).toEqual([first.unread.length, 1]);
});

it('has an end to what one look takes in ordinary shares too, far past any real project', async () => {
  const text = 'a'.repeat(1_000_000);
  const takes = Math.floor(WHOLE / 4_000_000);
  const { unread } = await notingUnread(async () => {
    for (const f of names(takes + 5)) goThrough(f, 'total', text, steps(4_000_000), null);
  });
  expect(unread).toEqual(names(takes + 5).slice(takes));
});

it('reads an ordinary file whatever else is in the project', async () => {
  const text = 'a'.repeat(100_000);
  const { unread } = await notingUnread(async () => {
    for (const f of names(60)) goThrough(f, 'greedy', f, forever, null);
    return goThrough('own.css', 'greedy', text, steps(text.length * 4), null);
  });
  expect(unread).toHaveLength(60);
  expect(unread).not.toContain('own.css');
});

it('gives a look no longer for each file that only takes long', async () => {
  const cpu = cpuGoes(READ_MS / 4);
  const { unread } = await reads('slow', names(100), steps(1));
  cpu.mockRestore();
  expect(unread.length).toBeGreaterThan(80);
  expect((await reads('slow', names(100), steps(1))).unread).toEqual([]);
});
