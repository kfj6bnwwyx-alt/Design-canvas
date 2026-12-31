import { describe, expect, it, vi } from 'vitest';
import type { FrameModel } from '../model/board.ts';
import type { AskRequest, AskTarget } from '../shared/claude.ts';
import { DEFAULT_WISH } from '../shared/componentOptions.ts';
import type { SheetCan, SheetPlan } from '../shared/componentSheet.ts';
import type { Owner } from '../shared/components.ts';
import { MAX_SCREENS } from '../shared/proposal.ts';
import { type ExploreDoors, exploreOptions } from './exploreRun.ts';

const BUTTON = { id: 'src/ui/Button.tsx#Button', name: 'Button', file: 'src/ui/Button.tsx' };
const PATH = '/.canvas-sheet/Button.html';
const frame = (path: string, more: Partial<FrameModel> = {}) =>
  ({ id: path, path, device: 'Mobile', x: 0, y: 0, ...more }) as FrameModel;
const PLAN: SheetPlan = {
  title: 'Button sheet',
  path: PATH,
  cells: 1,
  names: ['Button/default'],
  left: 0,
  missing: 0,
  out: 0,
  broken: null,
  paged: true,
  newFolder: false,
  why: null,
};
const element = { selector: '.btn', text: 'Save', html: '<button class="btn">' };
const used: AskTarget = { page: '/orders', device: 'Laptop', name: 'Orders', element };
const owner = (id: string) =>
  ({ kind: 'component', id, name: 'Button', file: 'f', line: 1, declaredAt: 1, uses: 3 }) as Owner;

interface Given {
  can: SheetCan | null;
  plan: SheetPlan | null;
  frames: FrameModel[];
  noClaude: string | null;
  selected: ReturnType<ExploreDoors['selected']>;
}

function doors(more: Partial<Given> = {}) {
  const given: Given = {
    can: { way: 'page', why: null },
    plan: PLAN,
    frames: [frame(PATH, { device: 'Tablet' })],
    noClaude: null,
    selected: null,
    ...more,
  };
  const ask = vi.fn(async (_: AskRequest) => true);
  const o = {
    way: async () => given.can,
    plan: async () => given.plan,
    frames: () => given.frames,
    addScreen: vi.fn((path: string) => void given.frames.push(frame(path))),
    reveal: vi.fn(),
    ask,
    noClaude: () => given.noClaude,
    selected: () => given.selected,
    drawn: vi.fn(async () => {}),
  } satisfies ExploreDoors;
  const go = (what = '', count = 3) => exploreOptions(BUTTON, { what, count }, 'options-1', o);
  return { ...o, go };
}

describe('exploring options of a component', () => {
  it('asks for them of its sheet, by the component’s id alone', async () => {
    const { go, ask, reveal } = doors();
    expect(await go('  Softer ', 4)).toEqual({});
    expect(ask).toHaveBeenCalledWith({
      prompt: 'Softer',
      mode: 'explore',
      count: 4,
      target: { page: PATH, device: 'Tablet', name: 'Button sheet' },
      component: { key: 'options-1', id: BUTTON.id, name: '', file: '', cells: [] },
    });
    expect(reveal).toHaveBeenCalled();
  });

  it('asks for clearly different ones where nothing was written', async () => {
    const { go, ask } = doors();
    await go('  ');
    expect(ask.mock.calls[0][0].prompt).toBe(DEFAULT_WISH);
  });

  it('puts the sheet on the board first, and lets it draw itself', async () => {
    const { go, ask, addScreen, drawn } = doors({ frames: [] });
    await go();
    expect(addScreen).toHaveBeenCalledWith(PATH, 'Button sheet');
    expect(drawn).toHaveBeenCalledWith(PATH);
    expect(ask).toHaveBeenCalledTimes(1);
  });

  it('needs the sheet made or mended first where it isn’t whole', async () => {
    for (const plan of [
      { ...PLAN, paged: false },
      { ...PLAN, missing: 1 },
      { ...PLAN, broken: 'x' },
    ]) {
      const { go, ask } = doors({ plan });
      expect(await go()).toEqual({ sheetFirst: true });
      expect(ask).not.toHaveBeenCalled();
    }
  });

  it('draws none where the board has no room for them all, and says so', async () => {
    const full = (n: number) => [frame(PATH), ...Array.from({ length: n - 1 }, (_, i) => frame(`/${i}`))];
    const none = doors({ frames: full(MAX_SCREENS) });
    expect(await none.go()).toEqual({ said: 'The board has no room for another screen.' });
    const some = doors({ frames: full(MAX_SCREENS - 2) });
    expect(await some.go()).toEqual({
      said: 'The board has room for 2 more screens, and this needs 3. Take some off the board first.',
    });
    expect([none.ask, some.ask].some((ask) => ask.mock.calls.length)).toBe(false);
    // Its sheet takes a place too.
    const one = doors({
      frames: full(MAX_SCREENS - 3)
        .slice(1)
        .concat(frame('/x')),
    });
    expect((await one.go()).said).toContain('this needs 4');
    const fits = doors({ frames: full(MAX_SCREENS - 3) });
    expect(await fits.go()).toEqual({});
  });

  it('uses the selected one where there can be no sheet', async () => {
    for (const more of [
      { can: { way: 'stories', why: null } as SheetCan },
      { can: { way: 'none', why: 'No sheet.' } as SheetCan },
      { plan: { ...PLAN, why: 'No sheet.' } },
    ]) {
      const { go, ask } = doors({ ...more, selected: { target: used, owner: owner(BUTTON.id) } });
      expect(await go()).toEqual({});
      expect(ask.mock.calls[0][0].target).toEqual(used);
    }
  });

  it('says why, and what to do, where there can be no sheet and none of it is selected', async () => {
    const can: SheetCan = { way: 'none', why: 'The build may take the page.' };
    const other = doors({ can, selected: { target: used, owner: owner('src/Card.tsx#Card') } });
    expect(await other.go()).toEqual({
      said: 'The build may take the page. Select a Button in a screen to draw options of that one.',
    });
    const stories = doors({ can: { way: 'stories', why: null } });
    expect((await stories.go()).said).toBe(
      'Options are drawn of a sheet’s page, which there is none of with Storybook. Select a Button in a screen to draw options of that one.',
    );
    expect(other.ask).not.toHaveBeenCalled();
  });

  it('says why Claude can’t be asked, or the project couldn’t be read', async () => {
    expect((await doors({ noClaude: 'Not signed in.' }).go()).said).toBe(
      'Claude draws the options, and can’t be asked: Not signed in.',
    );
    expect((await doors({ can: null }).go()).said).toBe('The canvas couldn’t read the project.');
    expect((await doors({ plan: null }).go()).said).toContain('Button is no longer in the project’s code');
  });
});
