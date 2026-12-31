// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';
import type { Board, FrameModel } from '../model/board.ts';
import { FULL_BOARD, NO_ROOM } from '../model/duplicates.ts';
import { LABEL_SPACE } from '../model/viewport.ts';
import { MAX_SCREENS } from '../shared/proposal.ts';
import {
  boardEntries,
  docEntries,
  type MenuEntry,
  menuFits,
  menuKey,
  menuTarget,
  noteEntries,
  pagePointInWindow,
  placeMenu,
  placeSubmenu,
  pointedRow,
  type ScreenMenuActions,
  screenEntries,
  selectionMenuAt,
  startRow,
  stepTo,
  withElement,
} from './contextMenu.ts';
import { parseInspectorMessage } from './inspectorParse.ts';

const frame = (id: string, more: Partial<FrameModel> = {}): FrameModel => ({
  id,
  path: '/',
  device: 'Laptop',
  x: 0,
  y: 0,
  ...more,
});

const actions = (
  whyNot: ScreenMenuActions['whyNot'] = { duplicate: null, paste: null, sizes: () => null },
): ScreenMenuActions => ({
  whyNot,
  duplicate: vi.fn(),
  copy: vi.fn(),
  paste: vi.fn(),
  duplicateAsVariant: vi.fn(),
  addSizes: vi.fn(),
  resize: vi.fn(),
  reload: vi.fn(),
  fitHeight: vi.fn(),
  setReady: vi.fn(),
  detach: vi.fn(),
  copyName: vi.fn(),
  askClaude: vi.fn(),
  remove: vi.fn(),
});

const labels = (entries: MenuEntry[]) => entries.map((e) => (e.kind === 'separator' ? '—' : e.label));
const find = (entries: MenuEntry[], label: string) => {
  const entry = entries.find((e) => e.kind !== 'separator' && e.label === label);
  if (!entry || entry.kind === 'separator') throw new Error(`no ${label}`);
  return entry;
};
const choose = (entries: MenuEntry[], label: string) => {
  const entry = find(entries, label);
  if (entry.kind !== 'item') throw new Error(`${label} is a submenu`);
  entry.run();
};
const sub = (entries: MenuEntry[], label: string) => {
  const entry = find(entries, label);
  if (entry.kind !== 'submenu') throw new Error(`${label} isn't a submenu`);
  return entry;
};

const nowhere = { run: () => {}, why: null };

describe("a screen's menu", () => {
  it('offers the panel’s actions for the screen, each doing the board’s own', () => {
    const a = actions();
    const frames = [frame('a', { ready: true }), frame('b')];
    const entries = screenEntries(frames[0], frames, a);
    expect(labels(entries)).toEqual([
      'Duplicate',
      'Copy',
      'Paste',
      'Duplicate as variant',
      'Show at other sizes',
      '—',
      'Screen size',
      'Reload',
      'Fit height',
      'Ready for dev',
      '—',
      'Copy name',
      'Ask Claude',
      '—',
      'Delete',
    ]);
    choose(entries, 'Duplicate');
    expect(a.duplicate).toHaveBeenCalled();
    choose(entries, 'Ready for dev');
    expect(a.setReady).toHaveBeenCalledWith(false);
    expect(find(entries, 'Ready for dev')).toMatchObject({ checked: true });
    choose(entries, 'Delete');
    expect(a.remove).toHaveBeenCalled();
  });

  it('ticks the sizes its page is shown at, adds one or all of the rest', () => {
    const a = actions();
    const frames = [
      frame('a'),
      frame('m', { device: 'Mobile' }),
      frame('v', { device: 'Tablet', variant: { name: 'V', of: 'a' } }),
    ];
    const sizes = sub(screenEntries(frames[0], frames, a), 'Show at other sizes');
    // A variant isn't the page shown at that size.
    expect(
      sizes.entries.filter((e) => e.kind === 'item' && e.checked).map((e) => e.kind !== 'separator' && e.label),
    ).toEqual(['Laptop', 'Mobile']);
    expect(find(sizes.entries, 'Mobile')).toMatchObject({ disabled: true });
    choose(sizes.entries, 'Tablet');
    expect(a.addSizes).toHaveBeenLastCalledWith(['Tablet']);
    choose(sizes.entries, 'All sizes');
    expect(a.addSizes).toHaveBeenLastCalledWith(['Desktop', 'Tablet']);
  });

  it('has nothing to add when every size is shown', () => {
    const frames = ['Desktop', 'Laptop', 'Tablet', 'Mobile'].map((device) => frame(device, { device }));
    const sizes = sub(screenEntries(frames[0], frames, actions()), 'Show at other sizes');
    expect(find(sizes.entries, 'All sizes')).toMatchObject({ disabled: true });
  });

  it('picks its size from a list with its own ticked', () => {
    const a = actions();
    const sizes = sub(screenEntries(frame('a'), [frame('a')], a), 'Screen size');
    expect(sizes.entries.find((e) => e.kind === 'item' && e.checked)).toMatchObject({ label: 'Laptop', radio: true });
    choose(sizes.entries, 'Mobile');
    expect(a.resize).toHaveBeenCalledWith('Mobile');
  });

  it('can be detached from a set of sizes, and a variant has none to show', () => {
    const frames = [frame('a', { sizeSet: 's' }), frame('b', { sizeSet: 's', device: 'Mobile' })];
    const a = actions();
    const entries = screenEntries(frames[0], frames, a);
    choose(entries, 'Detach from its sizes');
    expect(a.detach).toHaveBeenCalled();
    const variant = frame('v', { variant: { name: 'V', of: 'a' } });
    const own = screenEntries(variant, [frames[0], variant], a);
    expect(sub(own, 'Show at other sizes').disabled).toBe(true);
    expect(labels(own)).toContain('Discard variant');
  });

  it('greys out adding when the board is full or has no room, and says why', () => {
    const frames = Array.from({ length: MAX_SCREENS }, (_, i) => frame(`f${i}`));
    const full = { duplicate: FULL_BOARD, paste: FULL_BOARD, sizes: () => FULL_BOARD };
    const entries = screenEntries(frames[0], frames, actions(full));
    expect(find(entries, 'Duplicate')).toMatchObject({ disabled: true, hint: expect.stringContaining('50') });
    expect(find(entries, 'Duplicate as variant')).toMatchObject({ disabled: true });
    const sizes = sub(entries, 'Show at other sizes');
    expect(sizes).toMatchObject({ disabled: true, hint: expect.stringContaining('50') });
    // Room for one size only: all of them can't go, one can.
    const one = { duplicate: null, paste: null, sizes: (devices: string[]) => (devices.length > 1 ? NO_ROOM : null) };
    const some = sub(screenEntries(frame('a'), [frame('a')], actions(one)), 'Show at other sizes');
    expect(find(some.entries, 'All sizes')).toMatchObject({ disabled: true, hint: NO_ROOM });
    expect(find(some.entries, 'Mobile')).toMatchObject({ disabled: false });
    // At the board's edge nothing goes to its right.
    const edge = { duplicate: NO_ROOM, paste: NO_ROOM, sizes: () => NO_ROOM };
    const atEdge = screenEntries(frame('a'), [frame('a')], actions(edge));
    expect(find(atEdge, 'Duplicate')).toMatchObject({ disabled: true, hint: NO_ROOM });
    expect(sub(atEdge, 'Show at other sizes')).toMatchObject({ disabled: true, hint: NO_ROOM });
    const note = noteEntries({
      open: vi.fn(),
      duplicate: undefined,
      whyNotDuplicated: NO_ROOM,
      hiddenFromAI: false,
      setHiddenFromAI: vi.fn(),
      remove: vi.fn(),
    });
    expect(find(note, 'Duplicate')).toMatchObject({ disabled: true, hint: NO_ROOM });
  });

  it("keeps the last screen, and greys out what can't be done now", () => {
    const entries = screenEntries(frame('a'), [frame('a')], { ...actions(), askClaude: undefined });
    expect(find(entries, 'Delete')).toMatchObject({ disabled: true });
    expect(find(entries, 'Copy name')).not.toMatchObject({ disabled: true });
    expect(find(entries, 'Ask Claude')).toMatchObject({ disabled: true });
  });
});

describe('the other menus', () => {
  it('a note’s and a document’s, with Hide from AI as a setting', () => {
    const set = vi.fn();
    const note = noteEntries({
      open: vi.fn(),
      duplicate: vi.fn(),
      hiddenFromAI: true,
      setHiddenFromAI: set,
      remove: vi.fn(),
    });
    expect(labels(note)).toEqual(['Edit text', 'Duplicate', 'Copy', 'Paste', 'Hide from AI', '—', 'Delete']);
    choose(note, 'Hide from AI');
    expect(set).toHaveBeenCalledWith(false);
    const copyDoc = vi.fn();
    const doc = docEntries({
      open: vi.fn(),
      edit: vi.fn(),
      hiddenFromAI: false,
      setHiddenFromAI: set,
      duplicate: copyDoc,
      remove: vi.fn(),
    });
    expect(labels(doc)).toEqual(['Open', 'Edit', 'Duplicate', 'Hide from AI', '—', 'Remove card']);
    choose(doc, 'Duplicate');
    expect(copyDoc).toHaveBeenCalled();
  });

  it('puts an element’s name and two rows above its screen’s own, told apart in their names', () => {
    const act = { copyName: vi.fn(), askClaude: vi.fn() };
    const buy = { id: 'e1', tag: 'button', selector: '#buy', classes: 'btn big', text: '', html: '<button>' };
    const own: MenuEntry[] = [{ kind: 'item', label: 'Copy name', run: vi.fn() }];
    const entries = withElement(buy, act, own);
    expect(entries.slice(0, 5)).toEqual([
      { kind: 'heading', label: 'Element · button.btn' },
      { kind: 'separator' },
      expect.objectContaining({ label: 'Copy name', about: 'button.btn' }),
      expect.objectContaining({ label: 'Ask Claude', about: 'button.btn', disabled: false }),
      { kind: 'separator' },
    ]);
    expect(entries.slice(5)).toEqual(own);
    choose(entries, 'Copy name');
    choose(entries, 'Ask Claude');
    expect([act.copyName.mock.calls.length, act.askClaude.mock.calls.length]).toEqual([1, 1]);
    const unasked = withElement(buy, { copyName: vi.fn() }, own)[3];
    expect(unasked.kind === 'item' && unasked.disabled).toBe(true);
  });

  it('offers to make a component of the element, where the canvas can', () => {
    const makeComponent = vi.fn();
    const buy = { id: 'e1', tag: 'button', selector: '#buy', classes: 'btn', text: '', html: '<button>' };
    const own: MenuEntry[] = [{ kind: 'item', label: 'Copy name', run: vi.fn() }];
    const entries = withElement(buy, { copyName: vi.fn(), askClaude: vi.fn(), makeComponent }, own);
    expect(labels(entries).slice(2, 6)).toEqual(['Copy name', 'Ask Claude', 'Make a component…', '—']);
    choose(entries, 'Make a component…');
    expect(makeComponent).toHaveBeenCalledTimes(1);
    expect(labels(withElement(buy, { copyName: vi.fn(), askClaude: vi.fn() }, own))).not.toContain('Make a component…');
  });

  it("the board's adds things and fits the view", () => {
    const run = vi.fn();
    const entries = boardEntries(run, { run: vi.fn(), why: null }, nowhere);
    choose(entries, 'Add note');
    choose(entries, 'Zoom to fit');
    expect(run.mock.calls).toEqual([['add-note'], ['zoom-fit']]);
  });

  it('pastes from the board’s menu, greyed out with the reason when nothing can be', () => {
    const paste = vi.fn();
    choose(boardEntries(vi.fn(), { run: paste, why: null }, nowhere), 'Paste');
    expect(paste).toHaveBeenCalled();
    const none = find(boardEntries(vi.fn(), { run: paste, why: 'Nothing is copied' }, nowhere), 'Paste');
    expect(none).toMatchObject({ disabled: true, hint: 'Nothing is copied' });
  });

  it('draws a screen where the board was right-clicked, greyed out with the reason on a full board', () => {
    const draw = vi.fn();
    const paste = { run: vi.fn(), why: null };
    choose(boardEntries(vi.fn(), paste, { run: draw, why: null }), 'Draw a screen here');
    expect(draw).toHaveBeenCalledOnce();
    const full = find(boardEntries(vi.fn(), paste, { run: draw, why: FULL_BOARD }), 'Draw a screen here');
    expect(full).toMatchObject({ disabled: true, hint: FULL_BOARD });
  });

  it('a note copies and pastes, and says why it cannot paste', () => {
    const copy = vi.fn();
    const paste = vi.fn();
    const base = { open: vi.fn(), hiddenFromAI: false, setHiddenFromAI: vi.fn(), remove: vi.fn(), copy, paste };
    const can = noteEntries({ ...base, duplicate: vi.fn() });
    choose(can, 'Copy');
    choose(can, 'Paste');
    expect([copy.mock.calls.length, paste.mock.calls.length]).toEqual([1, 1]);
    const cannot = noteEntries({ ...base, whyNotPasted: 'Nothing is copied' });
    expect(find(cannot, 'Paste')).toMatchObject({ disabled: true, hint: 'Nothing is copied' });
  });
});

describe('keys in a menu', () => {
  const entries: MenuEntry[] = [
    { kind: 'item', label: 'A', run: () => {} },
    { kind: 'separator' },
    { kind: 'item', label: 'B', disabled: true, run: () => {} },
    { kind: 'submenu', label: 'C', entries: [] },
  ];

  it('moves past separators and what is greyed out, wrapping round', () => {
    expect(stepTo(entries, -1, 1)).toBe(0);
    expect(menuKey('ArrowDown', entries, 0, false)).toEqual({ kind: 'move', to: 3 });
    expect(menuKey('ArrowDown', entries, 3, false)).toEqual({ kind: 'move', to: 0 });
    expect(menuKey('ArrowUp', entries, 0, false)).toEqual({ kind: 'move', to: 3 });
    expect(menuKey('Home', entries, 3, false)).toEqual({ kind: 'move', to: 0 });
    expect(menuKey('End', entries, 0, false)).toEqual({ kind: 'move', to: 3 });
    expect(stepTo([{ kind: 'separator' }], -1, 1)).toBe(-1);
  });

  it('chooses with Enter or Space, opens a submenu with → and closes it with ← or Esc', () => {
    expect(menuKey('Enter', entries, 0, false)).toEqual({ kind: 'choose' });
    expect(menuKey(' ', entries, 3, false)).toEqual({ kind: 'open-sub' });
    expect(menuKey('ArrowRight', entries, 3, false)).toEqual({ kind: 'open-sub' });
    expect(menuKey('ArrowRight', entries, 0, false)).toBeNull();
    expect(menuKey('ArrowLeft', entries, 0, true)).toEqual({ kind: 'close', all: false });
    expect(menuKey('ArrowLeft', entries, 0, false)).toBeNull();
    expect(menuKey('Escape', entries, 0, true)).toEqual({ kind: 'close', all: false });
    expect(menuKey('Escape', entries, 0, false)).toEqual({ kind: 'close', all: true });
    expect(menuKey('Tab', entries, 0, true)).toEqual({ kind: 'close', all: true });
    expect(menuKey('x', entries, 0, false)).toBeNull();
  });
});

describe('where a menu goes', () => {
  const room = { width: 1000, height: 800 };
  const size = { width: 200, height: 300 };

  it('opens at the pointer, or moves in to stay inside the window', () => {
    expect(placeMenu({ x: 100, y: 100 }, size, room)).toEqual({ left: 100, top: 100 });
    expect(placeMenu({ x: 900, y: 700 }, size, room)).toEqual({ left: 700, top: 492 });
    // Bigger than the window: from its edge.
    expect(placeMenu({ x: 100, y: 100 }, { width: 200, height: 2000 }, room).top).toBe(8);
    // Wherever it's asked for, it's inside the window: a forged point can't hide it.
    expect(placeMenu({ x: -5000, y: -5000 }, size, room)).toEqual({ left: 8, top: 8 });
    expect(placeMenu({ x: 1e9, y: 1e9 }, size, room)).toEqual({ left: 792, top: 492 });
  });

  it('puts a submenu to the right of its row, or the left when the right has no room', () => {
    expect(placeSubmenu({ left: 100, right: 300, top: 50 }, size, room)).toEqual({ left: 300, top: 50 });
    expect(placeSubmenu({ left: 700, right: 900, top: 700 }, size, room)).toEqual({ left: 500, top: 492 });
  });

  it('opens from the keyboard at what is selected, or in the middle of the board', () => {
    const board: Board = { frames: [frame('a', { x: 100, y: 50 })], notes: [], connectors: [] };
    const stage = { left: 10, top: 20, width: 800, height: 600 };
    const view = { x: 5, y: 7, z: 0.5 };
    expect(selectionMenuAt({ kind: 'frame', id: 'a' }, board, {}, view, stage)).toEqual({
      item: { kind: 'frame', id: 'a' },
      byKey: true,
      x: 10 + 5 + 100 * 0.5,
      y: 20 + 7 + (50 - LABEL_SPACE) * 0.5,
    });
    expect(selectionMenuAt(null, board, {}, view, stage)).toEqual({ item: null, byKey: true, x: 410, y: 320 });
  });

  it('takes a point in a page to the window, through the zoom, and keeps it on the screen', () => {
    const box = { left: 100, top: 200, width: 400, height: 300 };
    expect(pagePointInWindow(box, 40, 60, 0.5)).toEqual({ x: 120, y: 230 });
    expect(pagePointInWindow(box, -5000, 1e9, 0.5)).toEqual({ x: 100, y: 500 });
  });
});

describe('what a right-click was on', () => {
  const stage = () => {
    document.body.innerHTML = `
      <main class="stage">
        <div class="world">
          <div class="device" data-canvas-item="frame:f_a"><div class="device-label"><span>Home</span></div><input></div>
          <div class="device-edge" data-canvas-edge="frame:f_a"><div class="device-height"></div></div>
          <div class="note" data-canvas-item="note:n_a"><p>hi</p></div>
          <div class="heading" data-canvas-item="heading:h_a"><span class="heading-text">Main site</span></div>
          <svg><g data-connector="c_a"><path class="connector-hit"></path></g><g data-connector=""><path id="draft"></path></g></svg>
        </div>
        <div class="pin"></div>
      </main>`;
    return document.querySelector('main') as HTMLElement;
  };

  it('finds the thing, the board itself, or leaves the browser’s menu', () => {
    const s = stage();
    const q = (sel: string) => s.querySelector(sel);
    expect(menuTarget(q('.device-label span'), s)).toEqual({ kind: 'frame', id: 'f_a' });
    expect(menuTarget(q('.device-height'), s)).toEqual({ kind: 'frame', id: 'f_a' });
    expect(menuTarget(q('.note p'), s)).toEqual({ kind: 'note', id: 'n_a' });
    expect(menuTarget(q('.heading-text'), s)).toEqual({ kind: 'heading', id: 'h_a' });
    expect(menuTarget(q('.connector-hit'), s)).toEqual({ kind: 'connector', id: 'c_a' });
    expect(menuTarget(s, s)).toBeNull();
    expect(menuTarget(q('.world'), s)).toBeNull();
    // A field being typed in keeps its own menu, and so does anything else drawn over the board.
    expect(menuTarget(q('input'), s)).toBeUndefined();
    expect(menuTarget(q('.pin'), s)).toBeUndefined();
    expect(menuTarget(q('#draft'), s)).toBeUndefined();
  });
});

describe('a right-click reported by a screen', () => {
  it('is read with its point, and nothing else', () => {
    expect(parseInspectorMessage({ type: 'context-menu', x: 1, y: 2 })).toEqual({ type: 'context-menu', x: 1, y: 2 });
    expect(parseInspectorMessage({ type: 'context-menu', x: '1', y: 2 })).toBeNull();
    expect(parseInspectorMessage({ type: 'shortcut', action: 'duplicate' })).not.toBeNull();
    expect(parseInspectorMessage({ type: 'shortcut', action: 'context-menu' })).not.toBeNull();
  });
});

describe('the current row', () => {
  const entries: MenuEntry[] = [
    { kind: 'item', label: 'Off', disabled: true, run: () => {} },
    { kind: 'item', label: 'Duplicate', run: () => {} },
    { kind: 'item', label: 'Delete', run: () => {} },
  ];

  it('is the first that can be chosen in a menu opened from the keyboard', () => {
    expect(startRow(entries, true)).toBe(1);
  });

  it('is none in one a pointer opened, so Enter or Space straight away chooses nothing', () => {
    expect(startRow(entries, false)).toBe(-1);
    expect(menuKey('Enter', entries, startRow(entries, false), false)).toBeNull();
    expect(menuKey(' ', entries, startRow(entries, false), false)).toBeNull();
    expect(menuKey('ArrowDown', entries, -1, false)).toEqual({ kind: 'move', to: 1 });
  });

  it("follows the pointer, except while the menu doesn't take it yet", () => {
    expect(pointedRow(-1, 2, true)).toBe(2);
    expect(pointedRow(-1, 2, false)).toBe(-1);
    expect(pointedRow(1, 2, false)).toBe(1);
  });
});

describe('menuFits', () => {
  const frame = { kind: 'frame' as const, id: 'a' };
  const note = { kind: 'note' as const, id: 'n' };
  it('fits a menu for what is selected, or for the board', () => {
    expect(menuFits({ item: frame, x: 0, y: 0 }, frame)).toBe(true);
    expect(menuFits({ item: null, x: 0, y: 0 }, null)).toBe(true);
    expect(menuFits({ item: frame, x: 0, y: 0 }, note)).toBe(false);
  });
  it("keeps a screen's menu open over the selection it found, until that selection changes", () => {
    const fromPage = { item: frame, x: 0, y: 0, fromScreen: true, before: note };
    expect(menuFits(fromPage, note)).toBe(true);
    expect(menuFits(fromPage, frame)).toBe(true);
    expect(menuFits(fromPage, null)).toBe(false);
    expect(menuFits({ ...fromPage, before: null }, null)).toBe(true);
  });
});
