import { expect, it, vi } from 'vitest';
import {
  attempt,
  bounded,
  goThrough,
  notingUnread,
  oneAtATime,
  READ_MS,
  ReadBudget,
  spend,
  unreadNote,
} from './readBudget.ts';

it('gives each file a share by its length, and all of them one time', () => {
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

const forever = () => {
  for (;;) spend();
};

it('ends a read that has gone over its text too often, and says no more of it', () => {
  expect(bounded(10, forever)).toEqual({ read: false });
  expect(bounded(10, () => 'read')).toEqual({ read: true, value: 'read' });
  // Outside a read there is nothing to run out of.
  spend(1e12);
});

it('gives a longer text more, up to the clock', () => {
  const steps = (length: number) => {
    let n = 0;
    bounded(length, () => {
      for (;;) {
        spend();
        n++;
      }
    });
    return n;
  };
  expect(steps(0)).toBe(500_000);
  expect(steps(10_000)).toBe(900_000);
  const clock = vi
    .spyOn(performance, 'now')
    .mockReturnValueOnce(0)
    .mockReturnValue(READ_MS + 1);
  expect(steps(1e9)).toBeLessThan(20_001);
  clock.mockRestore();
});

it('has a read inside another go on from that one’s share, and end them both', () => {
  let after = false;
  const outer = bounded(0, () => {
    bounded(1e9, forever);
    after = true;
  });
  expect([outer, after]).toEqual([{ read: false }, false]);
});

it('takes text nested too deep for one that ran out, and lets any other error through', () => {
  const deep = (): number => deep() + 1;
  expect(attempt(deep)).toEqual({ read: false });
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

it('gives all the files of one look a time between them, and no more to those after it', async () => {
  let now = 0;
  const clock = vi.spyOn(performance, 'now').mockImplementation(() => now);
  const read = vi.fn((text: string) => {
    now += 1000;
    return text;
  });
  const look = () =>
    notingUnread(async () => ['a', 'b', 'c', 'd', 'e'].map((f) => goThrough(f, 'whole', f, read, '-')));
  const first = await look();
  expect(first).toEqual({ value: ['a', 'b', 'c', '-', '-'], unread: ['d', 'e'] });
  // The next look begins afresh, and a look inside another doesn't.
  expect(await look()).toEqual(first);
  const within = await notingUnread(async () => [await look(), await look()]);
  expect(within.value.map((v) => v.unread)).toEqual([
    ['d', 'e'],
    ['a', 'b', 'c', 'd', 'e'],
  ]);
  clock.mockRestore();
});
