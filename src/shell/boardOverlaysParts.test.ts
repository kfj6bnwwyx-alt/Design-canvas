// @vitest-environment happy-dom
// Where the overlays mount their boundaries, and what draws each one again: only a change to what it shows.
import { createElement, createRef } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BoardOverlays } from './BoardOverlays.tsx';
import { broken, failures } from './testParts.ts';
import { render } from './testRender.ts';
import { ViewStore } from './viewStore.ts';

vi.mock('./AgentPresence.tsx', async () => ({ AgentStatusLine: (await import('./testParts.ts')).standIn('status') }));
vi.mock('./AskBar.tsx', async () => ({ AskBar: (await import('./testParts.ts')).standIn('ask') }));
vi.mock('./AppDownNotice.tsx', async () => ({ AppDownNotice: (await import('./testParts.ts')).standIn('notices') }));
vi.mock('./CommentPins.tsx', async () => ({ CommentPins: (await import('./testParts.ts')).standIn('pins') }));
vi.mock('./DrawnChooser.tsx', () => ({ DrawnChooser: () => null }));

const store = new ViewStore({ x: 0, y: 0, z: 1 });
const viewport = createRef<HTMLElement>();
const board = { frames: [], notes: [], connectors: [] };
const threads: never[] = [];

/** As useShell makes them on every render: new objects round the same values. */
const overlays = (over: { trouble?: string; selected?: string; picked?: object[]; sheet?: string } = {}) =>
  createElement(BoardOverlays, {
    ready: { board },
    config: { target: 'http://localhost:1', notices: [], codexNote: null },
    view: { store, viewport, layers: { comments: true, docs: true }, tool: 'inspect', uiHidden: false },
    board: { sizes: {}, trouble: { text: over.trouble ?? null, dismiss: () => {} }, newScreen: {} },
    selection: { selected: { kind: 'note', id: over.selected ?? 'n1' }, pointerOver: null },
    edits: {},
    comments: { threads },
    claude: {
      status: null,
      sayings: [],
      runs: { turns: [], agent: 'claude' },
      target: null,
      moved: { notices: [] },
      picked: { notices: over.picked ?? [] },
    },
    sheet: { notice: over.sheet ?? null },
    options: { notice: null },
  } as unknown as Parameters<typeof BoardOverlays>[0]);

const PARTS = [
  ['status', 'The status line stopped working.'],
  ['ask', 'The box for asking stopped working.'],
  ['notices', 'The notices stopped working.'],
  ['pins', 'Comment pins stopped working.'],
] as const;

describe('an overlay failing', () => {
  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    broken.clear();
  });
  afterEach(() => vi.restoreAllMocks());

  it.each(PARTS)(
    '%s: says so and leaves the others, and isn’t drawn again while nothing has changed',
    (part, words) => {
      broken.add(part);
      const { host, rerender, unmount } = render(overlays());
      expect(failures(host)).toEqual([words]);
      for (const [name] of PARTS) if (name !== part) expect(host.querySelector(`[data-part="${name}"]`)).not.toBeNull();
      broken.clear();
      rerender(overlays());
      rerender(overlays());
      expect(failures(host)).toEqual([words]);
      unmount();
    },
  );

  it('draws the notices again for a new notice', () => {
    broken.add('notices');
    const { host, rerender, unmount } = render(overlays());
    broken.clear();
    rerender(overlays({ trouble: 'That didn’t save.' }));
    expect(failures(host)).toEqual([]);
    unmount();
  });

  it.each([
    ['a sheet', { sheet: 'The sheet can’t open.' }],
    ['a picked option', { picked: [{ key: 'k1', name: 'Button', ended: null, found: null }] }],
  ])('draws the notices again for one of %s', (_of, over) => {
    broken.add('notices');
    const { host, rerender, unmount } = render(overlays());
    broken.clear();
    rerender(overlays(over));
    expect(failures(host)).toEqual([]);
    unmount();
  });

  it('draws the box for asking again when something else is selected', () => {
    broken.add('ask');
    const { host, rerender, unmount } = render(overlays());
    broken.clear();
    rerender(overlays({ selected: 'n2' }));
    expect(failures(host)).toEqual([]);
    unmount();
  });
});
