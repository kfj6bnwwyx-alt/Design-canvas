import type { Frame, Page } from 'playwright-core';
import { beforeEach, expect, it, vi } from 'vitest';
import { coveredShot, NotCovered } from './privateCover.ts';

vi.mock('./publish/built.ts', () => ({ builtFiles: async () => ({ capture: import.meta.filename }) }));

/** A frame that has loaded something else by the time the picture is there: `after` is what is marked in that. */
function frame(marked: boolean, after?: boolean | 'never still') {
  let shot = false;
  const gone = () => shot && after !== undefined;
  const cover = {
    evaluate: async (read: (c: unknown) => unknown) => {
      if (gone()) throw new Error('Execution context was destroyed');
      return read({ count: marked ? 1 : 0, fields: 0, any: marked, found: [], holds: () => true, off: () => {} });
    },
  };
  const f = {
    evaluateHandle: vi.fn(async () => cover),
    evaluate: vi.fn(async () => {
      if (after === 'never still') throw new Error('Execution context was destroyed');
      return after;
    }),
    isDetached: () => false,
  };
  return { f: f as unknown as Frame, taken: () => (shot = true), again: () => (shot = false) };
}

const WHAT = { selectors: [], find: [] };
let shots = 0;
beforeEach(() => {
  shots = 0;
});
const pageOf = (main: ReturnType<typeof frame>, ...inner: ReturnType<typeof frame>[]) => {
  const all = [main, ...inner];
  const page = { frames: () => all.map((x) => x.f), mainFrame: () => main.f } as unknown as Page;
  const shoot = async () => {
    shots++;
    for (const x of all) x.taken();
    return Buffer.from('png');
  };
  return { page, shoot };
};

it('takes the picture of a page with a frame that keeps loading, when nothing in it is marked', async () => {
  const { page, shoot } = pageOf(frame(false), frame(false, false));
  await expect(coveredShot(page, WHAT, shoot)).resolves.toMatchObject({ covered: 0 });
  expect(shots).toBe(1);
});

it('takes none where what the frame loaded has a mark, or can’t be asked', async () => {
  for (const after of [true, 'never still'] as const) {
    const { page, shoot } = pageOf(frame(false), frame(false, after));
    await expect(coveredShot(page, WHAT, shoot)).rejects.toThrow(NotCovered);
  }
});

it('takes none of a page that itself went elsewhere meanwhile', async () => {
  const { page, shoot } = pageOf(frame(false, false));
  await expect(coveredShot(page, WHAT, shoot)).rejects.toThrow(NotCovered);
});
