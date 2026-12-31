// @vitest-environment happy-dom
// A part that throws, in the places it's mounted: what a person has half done elsewhere must still be there.
import { act, createElement, createRef, type ReactNode } from 'react';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Board, FrameModel, Note } from '../model/board.ts';
import type { Approval, Turn } from '../shared/claude.ts';
import { BoardStage, type BoardStageProps } from './BoardStage.tsx';
import { ClaudePanel } from './ClaudePanel.tsx';
import { claudeDraft } from './claudeDraft.ts';
import type { ClaudeDomain, OutlineDomain } from './domains.ts';
import { PanelViews } from './PanelViews.tsx';
import { PinRectStore } from './pins.ts';
import { ReadyEdits } from './ReadyEdits.tsx';
import { render } from './testRender.ts';
import type { PanelsApi } from './usePanels.ts';
import { ViewStore } from './viewStore.ts';

beforeAll(() => {
  // The screens' pages aren't under test, and happy-dom logs to the real console that it won't load them.
  vi.spyOn(process.stderr, 'write').mockImplementation(() => true);
});
afterAll(() => {
  vi.restoreAllMocks();
});
beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  claudeDraft.text = '';
});
afterEach(() => vi.mocked(console.error).mockRestore());

const turn = (over: Partial<Turn> = {}): Turn => ({
  id: 't1',
  prompt: 'move it',
  status: 'running',
  parts: [],
  ...over,
});
/** A request React can't draw. */
const badTurn = turn({ id: 'bad', prompt: 'the broken one', parts: [null] as unknown as Turn['parts'] });
const approval: Approval = { id: 'a1', turn: 't1', tool: 'Edit', detail: 'src/a.css' };

const claudePanel = (turns: Turn[], onApprove = () => {}) =>
  createElement(ClaudePanel, {
    unavailable: null,
    turns,
    approvals: [approval],
    error: null,
    agent: 'claude',
    agents: [],
    working: true,
    sayings: [],
    target: null,
    onAsk: async () => true,
    onApprove,
    onAnswer: () => {},
    onStop: () => {},
    onReword: async () => true,
    onUnqueue: () => {},
    onClear: () => {},
  } as unknown as Parameters<typeof ClaudePanel>[0]);

const message = (host: HTMLElement) =>
  host.querySelector('textarea[aria-label="Message Claude"]') as HTMLTextAreaElement;

function typeMessage(host: HTMLElement, text: string) {
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set?.call(message(host), text);
    message(host).dispatchEvent(new Event('input', { bubbles: true }));
  });
}

describe('a request that can’t be drawn, in Claude’s panel', () => {
  it('leaves the others, what’s typed, and a yes that can still be given', () => {
    const onApprove = vi.fn();
    const { host, rerender, unmount } = render(claudePanel([turn()], onApprove));
    typeMessage(host, 'and the footer');
    rerender(claudePanel([turn(), badTurn], onApprove));
    expect(host.textContent).toContain('This request stopped working.');
    expect(host.textContent).toContain('move it');
    expect(message(host).value).toBe('and the footer');
    act(() => (host.querySelector('.claude-approval .claude-allow') as HTMLButtonElement).click());
    expect(onApprove).toHaveBeenCalledWith('a1', true);
    unmount();
  });

  it('keeps what’s typed when the whole panel is drawn afresh', () => {
    const first = render(claudePanel([turn()]));
    typeMessage(first.host, 'half a sentence');
    first.unmount();
    const again = render(claudePanel([turn()]));
    expect(message(again.host).value).toBe('half a sentence');
    again.unmount();
  });
});

const Bomb = ({ broken }: { broken: boolean }): ReactNode => {
  if (broken) throw new Error('broken on purpose');
  return createElement('input', { 'aria-label': 'Width' });
};

const panels = { view: 'controls', shown: { right: true, claude: true } } as unknown as PanelsApi;
const outline = {
  entries: [],
  unplaced: [],
  selectedId: null,
  pick: () => {},
  place: () => {},
  tree: { shows: false },
} as unknown as OutlineDomain;

/** The right panel showing Controls, beside Claude's panel: the two are siblings, as in App. */
const sides = (broken: boolean, resetKey: string) =>
  createElement(
    'div',
    null,
    claudePanel([turn()]),
    createElement(
      PanelViews,
      { panels, outline, components: { on: false }, openThreads: 0, resetKey } as Parameters<typeof PanelViews>[0],
      createElement(Bomb, { broken }),
    ),
  );

describe('an error in Controls', () => {
  it('leaves the tabs and what’s typed to Claude, and is drawn again when something else is selected', () => {
    const { host, rerender, unmount } = render(sides(false, 'screen:a'));
    typeMessage(host, 'keep this');
    rerender(sides(true, 'screen:a'));
    expect(host.querySelector('[role="tabpanel"] [role="alert"]')?.textContent).toContain('Controls stopped working.');
    expect(host.querySelectorAll('[role="tab"]')).toHaveLength(4);
    expect(message(host).value).toBe('keep this');
    rerender(sides(false, 'screen:a'));
    expect(host.textContent).toContain('Controls stopped working.');
    rerender(sides(false, 'screen:b'));
    expect(host.querySelector('input[aria-label="Width"]')).not.toBeNull();
    unmount();
  });
});

const unsent = { elementId: 'e1', edit: { id: 'x1', changes: [] } };
type Edits = Parameters<typeof ReadyEdits>[0]['edits'];

describe('unsent edits, after a panel failed', () => {
  it('are still waiting and can still be sent', () => {
    const send = vi.fn();
    const edits = { list: [unsent], sent: {}, held: new Set<string>(), send } as unknown as Edits;
    const both = (broken: boolean) =>
      createElement('div', null, createElement(ReadyEdits, { edits }), sides(broken, 'screen:a'));
    const { host, rerender, unmount } = render(both(false));
    rerender(both(true));
    expect(host.textContent).toContain('Controls stopped working.');
    expect(host.querySelector('.ready-edits')?.textContent).toContain('1 edit');
    act(() => (host.querySelector('.ready-edits .claude-allow') as HTMLButtonElement).click());
    expect(send).toHaveBeenCalledOnce();
    unmount();
  });
});

const frames: FrameModel[] = [{ id: 'a', path: '/', device: 'Mobile', x: 0, y: 0 }];
const note = (id: string, text: string): Note => ({ id, x: 40, y: 50, runs: [{ text, bold: false }] });
const origins = { app: 'http://localhost:1', draft: 'http://localhost:2' };
const viewport = createRef<HTMLElement>();
const store = new ViewStore({ x: 0, y: 0, z: 1 });
const pinRects = new PinRectStore();
const nothing = () => {};

function stage(notes: Note[]) {
  const items: Board = { frames, notes, connectors: [] };
  return createElement(BoardStage, {
    ready: { board: items, drawn: items, active: frames[0] as FrameModel, origins },
    view: { viewport, store, setView: nothing, tool: 'inspect', spaceHeld: false, panels, openMenu: nothing },
    board: {
      sizes: {},
      layered: {},
      working: {},
      connected: {},
      editingNote: null,
      register: nothing,
      docs: { bySlug: {}, loaded: true },
    },
    selection: { canvasSel: null, selected: null, clearSelection: nothing, selectItem: nothing },
    comments: { pinRects, threads: [] },
    claude: { status: null, sayings: [], runs: { working: false, turns: [] as ClaudeDomain['runs']['turns'] } },
    inert: false,
  } as unknown as BoardStageProps);
}

describe('a note that can’t be drawn', () => {
  it('leaves the other notes and the screen, whose frame is not made again', () => {
    const good = note('n1', 'still here');
    const bad = { ...note('n2', ''), runs: null } as unknown as Note;
    const { host, rerender, unmount } = render(stage([good]));
    const frame = host.querySelector('iframe');
    rerender(stage([good, bad]));
    expect(host.textContent).toContain('Note stopped working.');
    expect(host.textContent).toContain('still here');
    expect(host.querySelector('iframe')).toBe(frame);
    const card = host.querySelector('.part-card') as HTMLElement;
    expect([card.style.left, card.style.top]).toEqual(['40px', '50px']);
    expect(card.dataset.canvasItem).toBe('note:n2');
    rerender(stage([good, note('n2', 'mended')]));
    expect(host.textContent).toContain('mended');
    unmount();
  });
});
