import { expect, it, vi } from 'vitest';
import { MatchReader } from './matchReader.ts';
import type { MatchesRead } from './matchReads.ts';

const settle = async () => {
  for (let i = 0; i < 20; i++) await Promise.resolve();
};

function setup(silent: string[] = []) {
  const answers: (() => void)[] = [];
  const read = vi.fn(
    (id: string) =>
      new Promise<MatchesRead | null>((r) => {
        answers.push(() => r(silent.includes(id) ? null : ({ requestId: id } as MatchesRead)));
      }),
  );
  const told = vi.fn();
  const reader = new MatchReader(read, told);
  const answer = async () => {
    answers.shift()?.();
    await settle();
  };
  return { reader, read, told, answer, asked: () => read.mock.calls.map(([id]) => id) };
}
const at = (id: string, key = '1') => ({ id, key });

it('asks two screens at a time, each once for as long as what it said stands', async () => {
  const t = setup();
  t.reader.want([at('a'), at('b'), at('c')]);
  expect(t.asked()).toEqual(['a', 'b']);
  // One more answers while the first are read: they aren't asked again.
  t.reader.want([at('a'), at('b'), at('c'), at('d')]);
  expect(t.asked()).toEqual(['a', 'b']);
  for (let i = 0; i < 4; i++) await t.answer();
  expect(t.asked()).toEqual(['a', 'b', 'c', 'd']);
  expect(t.told).toHaveBeenCalledTimes(4);
  t.reader.want([at('a'), at('b', '2'), at('c'), at('d')]);
  expect(t.asked().slice(4)).toEqual(['b']);
});

it('takes the later answer of a screen whose page changed while it was read', async () => {
  const t = setup();
  t.reader.want([at('a')]);
  t.reader.want([at('a', '2')]);
  await t.answer();
  expect(t.told).not.toHaveBeenCalled();
  await t.answer();
  expect(t.told).toHaveBeenCalledTimes(1);
});

it('asks one that is silent three times, then says so', async () => {
  const t = setup(['a']);
  t.reader.want([at('a')]);
  for (let i = 0; i < 5; i++) await t.answer();
  expect(t.asked()).toEqual(['a', 'a', 'a']);
  expect(t.told).toHaveBeenCalledExactlyOnceWith('a', null);
});

it('tells nothing of a screen no longer wanted, nor once it is stopped', async () => {
  const t = setup();
  t.reader.want([at('a'), at('b')]);
  t.reader.want([at('b')]);
  await t.answer();
  expect(t.told).not.toHaveBeenCalled();
  t.reader.stop();
  await t.answer();
  expect(t.told).not.toHaveBeenCalled();
});
