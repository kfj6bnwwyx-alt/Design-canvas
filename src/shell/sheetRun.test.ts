import { describe, expect, it, vi } from 'vitest';
import type { SheetCan, SheetPlan } from '../shared/componentSheet.ts';
import { MAX_SCREENS } from '../shared/proposal.ts';
import type { Story } from '../shared/stories.ts';
import type { FrameModel } from './board.ts';
import { finishSheet, isRunOver, type SheetDoors, startSheet, storiesOf } from './sheetRun.ts';

const story = (id: string, title: string, name: string, component?: string): Story => ({ id, title, name, component });
const BUTTON = { id: 'src/ui/Button.tsx#Button', name: 'Button', file: 'src/ui/Button.tsx' };
const stories = [
  story('forms-button--default', 'Forms/Button', 'Default', './src/ui/Button.tsx'),
  story('forms-button--busy', 'Forms/Button', 'Busy', './src/ui/Button.tsx'),
  story('input--default', 'Input', 'Default'),
];
const frame = (path: string, more: Partial<FrameModel> = {}) =>
  ({ id: path, path, device: 'Mobile', x: 0, y: 0, ...more }) as FrameModel;
const plan: SheetPlan = {
  title: 'Button sheet',
  path: '/canvas-sheet.html?show=Button',
  cells: 9,
  left: 0,
  missing: 9,
  why: null,
};

function doors(
  more: { can?: SheetCan | null; plan?: SheetPlan | null; frames?: FrameModel[]; noClaude?: string } = {},
) {
  const given = { can: { way: 'page', why: null } as SheetCan, plan, frames: [] as FrameModel[], ...more };
  return {
    way: vi.fn(async () => given.can),
    plan: vi.fn(async () => given.plan),
    stories: vi.fn(async () => stories),
    frames: () => given.frames,
    addStories: vi.fn(),
    addScreen: vi.fn(),
    reveal: vi.fn(),
    ask: vi.fn(async () => true),
    noClaude: () => given.noClaude ?? null,
  } satisfies SheetDoors;
}
const always = () => true;

describe('the stories of a sheet', () => {
  it('are those of the component’s own file, or of its name where a story names no file', () => {
    expect(storiesOf(stories, BUTTON).map((s) => s.name)).toEqual(['Default', 'Busy']);
    expect(storiesOf(stories, { id: 'x', name: 'Input', file: 'src/Input.tsx' })).toHaveLength(1);
    // Another file's Button.
    expect(storiesOf(stories, { ...BUTTON, file: 'src/old/Button.tsx' })).toEqual([]);
    const two = [story('a', 'Old/Input', 'A'), story('b', 'New/Input', 'B')];
    expect(storiesOf(two, { id: 'x', name: 'Input', file: 'src/Input.tsx' })).toEqual([]);
  });

  it('are the first of each for them all', () => {
    expect(storiesOf(stories, null).map((s) => s.id)).toEqual(['forms-button--default', 'input--default']);
  });
});

describe('startSheet', () => {
  it('places a component’s stories as Component states… does, and asks Claude nothing', async () => {
    const on = doors({ can: { way: 'stories', why: null } });
    expect(await startSheet(BUTTON, 'k', on, always)).toEqual({});
    expect(on.addStories).toHaveBeenCalledWith([
      expect.objectContaining({ name: 'Button / Default', title: 'Forms/Button', device: 'Mobile' }),
      expect.objectContaining({ name: 'Button / Busy' }),
    ]);
    expect(on.ask).not.toHaveBeenCalled();
    const none = await startSheet({ id: 'x', name: 'Card', file: 'src/Card.tsx' }, 'k', on, always);
    expect(none).toEqual({ said: 'Storybook has no story of Card.' });
  });

  it('asks Claude for a page that isn’t there, by what was pressed', async () => {
    const on = doors();
    expect(await startSheet(BUTTON, 'k', on, always)).toEqual({ asked: 'Button sheet' });
    expect(on.ask).toHaveBeenCalledWith({
      prompt: 'Make the Button sheet',
      mode: 'change',
      sheet: { key: 'k', component: BUTTON.id, title: '', cells: [], exists: false },
    });
    expect(on.addScreen).not.toHaveBeenCalled();
  });

  it('adds the screen without Claude where the page has it all, or shows the one that is there', async () => {
    const on = doors({ plan: { ...plan, missing: 0 }, noClaude: 'No.' });
    expect(await startSheet(BUTTON, 'k', on, always)).toEqual({});
    expect(on.addScreen).toHaveBeenCalledWith('/canvas-sheet.html?show=Button', 'Button sheet');
    const there = frame('/canvas-sheet.html?show=Button');
    const again = doors({ plan: { ...plan, missing: 0 }, frames: [frame('/canvas-sheet.html'), there] });
    await startSheet(BUTTON, 'k', again, always);
    expect(again.reveal).toHaveBeenCalledWith(there);
    expect(again.addScreen).not.toHaveBeenCalled();
    expect([on.ask, again.ask].flatMap((ask) => ask.mock.calls)).toEqual([]);
  });

  it('asks nothing once it is no longer wanted, wherever it was waiting', async () => {
    for (const at of [1, 2]) {
      let looks = 0;
      const on = doors();
      expect(await startSheet(BUTTON, 'k', on, () => ++looks < at)).toEqual({});
      expect(on.ask).not.toHaveBeenCalled();
      expect(on.addScreen).not.toHaveBeenCalled();
    }
  });

  it('says why it can’t', async () => {
    const said = async (more: Parameters<typeof doors>[0]) => (await startSheet(BUTTON, 'k', doors(more), always)).said;
    expect(await said({ can: null })).toBe('The canvas couldn’t read the project.');
    expect(await said({ can: { way: 'none', why: 'It ships.' } })).toBe('It ships.');
    expect(await said({ can: { way: 'none', why: null } })).toBe('A sheet needs Storybook in this project.');
    expect(await said({ plan: null })).toBe('Button is no longer in the project’s code, or couldn’t be read.');
    expect(await said({ noClaude: 'Claude Code isn’t here.' })).toBe(
      'Claude writes the sheet’s page, and can’t be asked: Claude Code isn’t here.',
    );
    const full = Array.from({ length: MAX_SCREENS }, (_, i) => frame(`/${i}`));
    expect(await said({ plan: { ...plan, missing: 0 }, frames: full })).toContain('no room for another screen');
  });
});

describe('finishSheet, once Claude’s run is over', () => {
  it('adds the screen, and says what the page is still without', async () => {
    const on = doors({ plan: { ...plan, missing: 0 } });
    expect(await finishSheet(BUTTON.id, 'Button sheet', 'done', on)).toBeNull();
    expect(on.addScreen).toHaveBeenCalledOnce();
    const some = doors({ plan: { ...plan, missing: 2 } });
    expect(await finishSheet(BUTTON.id, 'Button sheet', 'done', some)).toBe(
      'The Button sheet’s page has 7 of its 9 examples.',
    );
    expect(some.addScreen).toHaveBeenCalledOnce();
  });

  it('adds nothing where Claude wrote none of it, and says so', async () => {
    const none = doors();
    expect(await finishSheet(BUTTON.id, 'Button sheet', 'done', none)).toBe(
      'Claude wrote none of the Button sheet. What it said is in its panel.',
    );
    expect(await finishSheet(BUTTON.id, 'Button sheet', 'stopped', none)).toBe(
      'Claude was stopped before it wrote any of the Button sheet.',
    );
    const unread = doors({ plan: null });
    expect(await finishSheet(BUTTON.id, 'Button sheet', 'done', unread)).toContain('couldn’t look');
    expect([none, unread].flatMap((on) => on.addScreen.mock.calls)).toEqual([]);
  });
});

describe('isRunOver', () => {
  it('waits for a turn the server may not have told of yet, and for one that is open', () => {
    expect(isRunOver(undefined, 100)).toBe(false);
    expect(isRunOver(undefined, 60_000)).toBe(true);
    expect(isRunOver({ status: 'queued' }, 60_000)).toBe(false);
    expect(isRunOver({ status: 'running' }, 60_000)).toBe(false);
    expect(isRunOver({ status: 'failed' }, 0)).toBe(true);
  });
});
