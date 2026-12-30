// @vitest-environment happy-dom
// Where App mounts its boundaries: each panel fails by itself.
import { act, createElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from './App.tsx';
import { broken, failures } from './testParts.ts';
import { render } from './testRender.ts';

const shell = vi.hoisted(() => ({ value: {} as unknown }));
vi.mock('./useShell.ts', () => ({ useShell: () => shell.value }));
vi.mock('./ClaudeSide.tsx', async () => ({ ClaudeSide: (await import('./testParts.ts')).standIn('claude') }));
vi.mock('./BoardArea.tsx', async () => ({ BoardArea: (await import('./testParts.ts')).standIn('board') }));
vi.mock('./Panel.tsx', async () => ({ Panel: (await import('./testParts.ts')).standIn('panel') }));
vi.mock('./ShortcutsHelp.tsx', async () => ({ ShortcutsHelp: (await import('./testParts.ts')).standIn('help') }));

const closeHelp = vi.fn();
const value = () => ({
  ready: { board: { frames: [] }, active: { path: '/' } },
  tidying: false,
  seenPages: null,
  help: true,
  closeHelp,
  domains: {
    config: {},
    edits: {},
    view: { panels: { shown: { claude: true, right: true } }, uiHidden: false },
    claude: { runs: { approvals: [], turns: [], agent: 'claude', agents: [] } },
    selection: { selected: null },
    board: {},
  },
});

describe('a panel failing, in App', () => {
  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    shell.value = value();
    broken.clear();
  });
  afterEach(() => vi.restoreAllMocks());

  it.each([
    ['claude', "Claude's panel stopped working.", ['board', 'panel']],
    ['panel', 'The panel stopped working.', ['claude', 'board']],
    ['help', 'The list of shortcuts stopped working.', ['claude', 'board', 'panel']],
  ])('%s: says so, and leaves the others', (part, words, left) => {
    broken.add(part);
    const { host, unmount } = render(createElement(App));
    expect(failures(host)).toEqual([words]);
    for (const other of left) expect(host.querySelector(`[data-part="${other}"]`)).not.toBeNull();
    unmount();
  });

  it('keeps the box of a side panel, so nothing moves', () => {
    broken.add('claude').add('panel');
    const { host, unmount } = render(createElement(App));
    expect(host.querySelector('aside.claude-side .part-crash')).not.toBeNull();
    expect(host.querySelector('aside.panel .part-crash')).not.toBeNull();
    unmount();
  });

  it('can close a list of shortcuts that failed', () => {
    broken.add('help');
    const { host, unmount } = render(createElement(App));
    const close = [...host.querySelectorAll('button')].find((b) => b.textContent === 'Close');
    act(() => close?.click());
    expect(closeHelp).toHaveBeenCalledOnce();
    unmount();
  });
});
