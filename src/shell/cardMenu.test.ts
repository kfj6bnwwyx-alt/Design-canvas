// @vitest-environment happy-dom
// A note that can't be drawn is still a note on the board: it can be right-clicked and deleted.
import { act, createElement, createRef } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Board, CanvasItem } from '../model/board.ts';
import { BoardMenu } from './BoardMenu.tsx';
import { BoardStage, type BoardStageProps } from './BoardStage.tsx';
import type { ClaudeDomain } from './domains.ts';
import { PinRectStore } from './pins.ts';
import { render } from './testRender.ts';
import { ViewStore } from './viewStore.ts';

vi.mock('./NoteCard.tsx', () => ({
  NoteCard: () => {
    throw new Error('no note');
  },
}));

const items: Board = {
  frames: [],
  notes: [{ id: 'n1', x: 40, y: 50, runs: [{ text: 'bad', bold: false }] }],
  connectors: [],
};
const nothing = () => {};
const store = new ViewStore({ x: 0, y: 0, z: 1 });

describe('a card that failed', () => {
  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => vi.restoreAllMocks());

  it('can still be right-clicked and deleted', () => {
    const openMenu = vi.fn();
    const stage = render(
      createElement(BoardStage, {
        ready: { board: items, drawn: items, active: { id: '' }, origins: {} },
        view: { viewport: createRef(), store, setView: nothing, tool: 'inspect', panels: {}, openMenu },
        board: { sizes: {}, layered: {}, working: {}, connected: {}, docs: { bySlug: {}, loaded: true } },
        selection: { canvasSel: null, selected: null },
        comments: { pinRects: new PinRectStore(), threads: [] },
        claude: { status: null, sayings: [], runs: { turns: [] as ClaudeDomain['runs']['turns'] } },
        inert: false,
      } as unknown as BoardStageProps),
    );
    act(() => {
      stage.host
        .querySelector('.part-card')
        ?.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
    });
    const item: CanvasItem = { kind: 'note', id: 'n1' };
    expect(openMenu).toHaveBeenCalledWith(expect.objectContaining({ item }));

    const deleteItem = vi.fn();
    const menu = render(
      createElement(BoardMenu, {
        ready: { board: items },
        view: { menu: { item, x: 0, y: 0 }, store, closeMenu: nothing, takeUpMenu: nothing, run: nothing },
        board: { deleteItem, sizes: {}, docs: { bySlug: {} }, newScreen: {} },
        selection: { canvasSel: item },
        claude: { runs: {} },
      } as unknown as Parameters<typeof BoardMenu>[0]),
    );
    const rows = [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')];
    act(() => rows.find((row) => row.textContent?.startsWith('Delete'))?.click());
    expect(deleteItem).toHaveBeenCalledWith(item);
    menu.unmount();
    stage.unmount();
  });
});
