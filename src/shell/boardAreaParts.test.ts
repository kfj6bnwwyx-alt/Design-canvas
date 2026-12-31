// @vitest-environment happy-dom
// Where the board's column mounts its boundaries: what floats over or beside the board fails by itself.
import { act, createElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BoardArea } from './BoardArea.tsx';
import { broken, failures } from './testParts.ts';
import { render } from './testRender.ts';

vi.mock('./BoardStage.tsx', async () => ({ BoardStage: (await import('./testParts.ts')).standIn('stage') }));
vi.mock('./BoardOverlays.tsx', () => ({ BoardOverlays: () => null }));
vi.mock('./PanelButtons.tsx', async () => ({ PanelButtons: (await import('./testParts.ts')).standIn('buttons') }));
vi.mock('./SafeMode.tsx', async () => ({ SafeMode: (await import('./testParts.ts')).standIn('safe') }));
vi.mock('./BoardToolbar.tsx', async () => ({ BoardToolbar: (await import('./testParts.ts')).standIn('toolbar') }));
vi.mock('./BoardMenu.tsx', async () => ({ BoardMenu: (await import('./testParts.ts')).standIn('menu') }));
vi.mock('./DocReader.tsx', async () => ({ DocReader: (await import('./testParts.ts')).standIn('doc') }));
vi.mock('./StepThrough.tsx', async () => ({ StepThroughAt: (await import('./testParts.ts')).standIn('steps') }));

const closed = { steps: vi.fn(), menu: vi.fn(), doc: vi.fn() };
const area = () =>
  createElement(BoardArea, {
    ready: { board: {}, active: { path: '/' } },
    config: { target: 'unknown', project: { notes: [] }, context: null, safe: { allow: [] }, blocked: [] },
    view: { menu: null, closeMenu: closed.menu, panels: {}, uiHidden: false, store: null },
    board: { openDoc: { id: 'd' }, setOpenDoc: closed.doc, docs: {} },
    selection: {},
    edits: {},
    step: { open: true, close: closed.steps },
    comments: { threads: [] },
    claude: { runs: { approvals: [] } },
    components: {},
  } as unknown as Parameters<typeof BoardArea>[0]);

const PARTS = [
  ['steps', 'Step through stopped working.'],
  ['buttons', 'The buttons over the board stopped working.'],
  ['safe', 'The safe mode notice stopped working.'],
  ['toolbar', 'The toolbar stopped working.'],
  ['menu', 'The menu stopped working.'],
  ['doc', 'The document stopped working.'],
] as const;

describe('a part of the board’s column failing', () => {
  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    broken.clear();
  });
  afterEach(() => vi.restoreAllMocks());

  it.each(PARTS)('%s: says so, and leaves the board and the rest', (part, words) => {
    broken.add(part);
    const { host, unmount } = render(area());
    expect(failures(host)).toEqual([words]);
    const rest = ['stage', ...PARTS.map(([name]) => name).filter((name) => name !== part)];
    for (const name of rest) expect(host.querySelector(`[data-part="${name}"]`)).not.toBeNull();
    unmount();
  });

  it.each([
    ['steps', closed.steps],
    ['menu', closed.menu],
    ['doc', closed.doc],
  ])('%s: a dialog that failed keeps the board’s keys off, and can be closed', (part, close) => {
    broken.add(part);
    const { host, unmount } = render(area());
    expect(host.querySelector('.part-dialog')?.hasAttribute('data-over-board')).toBe(true);
    act(() => [...host.querySelectorAll('button')].find((b) => b.textContent === 'Close')?.click());
    expect(close).toHaveBeenCalledOnce();
    unmount();
  });

  it('puts what floats beside the board from the top, clear of what floats on it', () => {
    broken.add('toolbar');
    const { host, unmount } = render(area());
    expect(host.querySelector('.part-float')?.classList.contains('is-top')).toBe(true);
    unmount();
  });
});
