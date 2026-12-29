import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ElementSnapshot, InspectorMessage } from '../shared/protocol.ts';
import { frameGate } from './frameShortcuts.ts';
import { handleInspectorMessage, type MessageContext } from './inspectorMessages.ts';
import { parseInspectorMessage } from './inspectorParse.ts';
import { selectionRects } from './selectionRect.ts';
import { similarCounts } from './similarCounts.ts';
import { SNAPSHOT_FROM } from './snapshotMessages.ts';
import { snapshotWindows } from './snapshotWindows.ts';
import { textHolds } from './textHolds.ts';

const origins = { app: 'http://localhost:4420', draft: 'http://localhost:4430' };
const frame = { id: 'f1', path: '/__canvas-draft/plan', device: 'Laptop', x: 0, y: 0 };

function fakeContext() {
  return {
    boards: { board: { frames: [frame] }, pageLoaded: vi.fn(), updateFrame: vi.fn() },
    commentFlow: { pageLoaded: vi.fn(), followAgain: vi.fn(), closeFloating: vi.fn(), startComment: vi.fn() },
    edits: { replay: vi.fn(), followPage: vi.fn() },
    selection: {
      elementGone: vi.fn(),
      elementSel: null as { frameId: string } | null,
      setSelection: vi.fn(),
      setActiveId: vi.fn(),
    },
    status: { pageLoaded: vi.fn(), setTitle: vi.fn() },
    inspectors: { send: vi.fn() },
    origins,
    inSource: () => false,
    sendSettings: vi.fn(),
    draftText: vi.fn(),
    reloadScreen: vi.fn(),
    setPointerOver: vi.fn(),
    working: { pageLoaded: vi.fn() },
    run: vi.fn(),
    pickedInPage: vi.fn(),
    pageMoved: vi.fn(),
  };
}

let ctx: ReturnType<typeof fakeContext>;
const handle = (msg: InspectorMessage, from: string) =>
  handleInspectorMessage('f1', msg, from, ctx as unknown as MessageContext);

beforeEach(() => {
  ctx = fakeContext();
});

describe('a page that went to another address by itself', () => {
  const to = (url: string) => handle({ type: 'navigated', url: `${origins.app}${url}`, title: 'T' }, origins.app);

  it("has the edits of the address a page went to by itself put on it: it loads nothing, so 'ready' never comes", () => {
    to('/orders/2');
    expect(ctx.edits.followPage).toHaveBeenCalledExactlyOnceWith('f1', '/orders/2', ctx.inSource);
    expect(ctx.edits.replay).not.toHaveBeenCalled();
  });

  it('does nothing for a spot on the page it was on', () => {
    ctx.boards.board.frames = [{ ...frame, path: '/orders/2' }];
    to('/orders/2#total');
    expect(ctx.edits.followPage).not.toHaveBeenCalled();
  });
});

describe('draft-text', () => {
  const change: InspectorMessage = { type: 'draft-text', path: [0], text: 'a', html: 'a' };

  it("is taken from the drafts' origin", () => {
    handle(change, origins.draft);
    expect(ctx.draftText).toHaveBeenCalledExactlyOnceWith('f1', frame.path, change);
  });

  it("isn't taken from the app's origin, where a page's scripts run", () => {
    handle(change, origins.app);
    expect(ctx.draftText).not.toHaveBeenCalled();
  });
});

describe('text-editing', () => {
  const begin: InspectorMessage = { type: 'text-editing', active: true };
  const end: InspectorMessage = { type: 'text-editing', active: false };
  afterEach(() => textHolds.forget('f1'));

  it('holds the screen while text is typed, and loads it when typing ends if a load was asked for', async () => {
    handle(begin, origins.draft);
    expect(textHolds.holds('f1')).toBe(true);
    handle(end, origins.draft);
    await vi.waitFor(() => expect(ctx.reloadScreen).toHaveBeenCalledExactlyOnceWith('f1'));
  });

  it('loads nothing when no load was asked for while text was typed', async () => {
    handle(begin, origins.draft);
    handle(end, origins.draft);
    await Promise.resolve();
    await Promise.resolve();
    expect(ctx.reloadScreen).not.toHaveBeenCalled();
  });

  it('waits for what was typed to be saved before it loads the page', async () => {
    let saved = () => {};
    ctx.draftText.mockReturnValue(new Promise<void>((done) => (saved = done)));
    handle(begin, origins.draft);
    handle({ type: 'draft-text', path: [0], text: 'a', html: 'b' }, origins.draft);
    textHolds.holds('f1');
    handle(end, origins.draft);
    await Promise.resolve();
    expect(ctx.reloadScreen).not.toHaveBeenCalled();
    saved();
    await vi.waitFor(() => expect(ctx.reloadScreen).toHaveBeenCalledOnce());
  });

  it("isn't taken from the app's origin, where a page's scripts run", () => {
    handle(begin, origins.app);
    expect(textHolds.holds('f1')).toBe(false);
  });
});

describe('shortcut', () => {
  afterEach(() => vi.unstubAllGlobals());

  const actedJustNow = (isActive: boolean) => vi.stubGlobal('navigator', { userActivation: { isActive } });

  it('runs one that saves something when a key was just pressed', () => {
    actedJustNow(true);
    handle({ type: 'shortcut', action: 'delete' }, origins.app);
    expect(ctx.run).toHaveBeenCalledExactlyOnceWith('delete');
  });

  it("doesn't when only a script could have sent it", () => {
    actedJustNow(false);
    handle({ type: 'shortcut', action: 'delete' }, origins.app);
    expect(ctx.run).not.toHaveBeenCalled();
  });

  it('runs one that only changes the view either way', () => {
    actedJustNow(false);
    handle({ type: 'shortcut', action: 'zoom-in' }, origins.app);
    expect(ctx.run).toHaveBeenCalledExactlyOnceWith('zoom-in');
  });

  // A key really pressed in a page leaves the focus in its frame.
  it('starts stepping only while a screen has the focus, never for a page that only says so', () => {
    const c = ctx as unknown as MessageContext;
    c.focused = () => ({ tagName: 'TEXTAREA' }) as Element;
    handle({ type: 'shortcut', action: 'step-through' }, origins.app);
    c.focused = () => null;
    handle({ type: 'shortcut', action: 'step-through' }, origins.app);
    expect(ctx.run).not.toHaveBeenCalled();
    c.focused = () => ({ tagName: 'IFRAME' }) as Element;
    handle({ type: 'shortcut', action: 'step-through' }, origins.app);
    expect(ctx.run).toHaveBeenCalledExactlyOnceWith('step-through');
  });

  // In Interact a plain key is the page's and is never sent on, however much the focus is in its frame.
  it('never starts stepping for a page being used', () => {
    const c = ctx as unknown as MessageContext;
    c.focused = () => ({ tagName: 'IFRAME' }) as Element;
    c.interacting = true;
    handle({ type: 'shortcut', action: 'step-through' }, origins.app);
    expect(ctx.run).not.toHaveBeenCalled();
  });
});

describe('navigated', () => {
  const navigated = (url: string) => ({ type: 'navigated', url, title: 'T' }) as const;

  it('moves the screen when the address is on the origin that said so', () => {
    handle(navigated(`${origins.app}/orders?a=1#b`), origins.app);
    expect(ctx.boards.updateFrame).toHaveBeenCalledExactlyOnceWith('f1', { path: '/orders?a=1#b' });
    expect(ctx.status.setTitle).toHaveBeenCalledExactlyOnceWith('f1', 'T');
  });

  it("says the page moved itself, from where the screen was, so undo doesn't take it for a step", () => {
    handle(navigated(`${origins.app}/orders`), origins.app);
    expect(ctx.pageMoved).toHaveBeenCalledExactlyOnceWith('f1', frame.path, '/orders');
  });

  it("says nothing when the address didn't change", () => {
    handle(navigated(`${origins.draft}${frame.path}`), origins.draft);
    expect(ctx.pageMoved).not.toHaveBeenCalled();
  });

  it.each([
    ['an address with no origin', 'foo:@evil.example/'],
    ['another site', 'http://evil.example/'],
    ['the other canvas origin', `${origins.draft}/__canvas-draft/plan`],
    ['a path too long to keep', `${origins.app}/${'a'.repeat(2048)}`],
  ])("doesn't move it for %s", (_, url) => {
    handle(navigated(url), origins.app);
    expect(ctx.boards.updateFrame).not.toHaveBeenCalled();
    expect(ctx.status.setTitle).not.toHaveBeenCalled();
  });
});

describe('ready', () => {
  const ready = (url: string) => ({ type: 'ready', url, title: 'T' }) as const;

  it('takes the page it says it loaded, and replays its edits', () => {
    handle(ready(`${origins.app}/orders`), origins.app);
    expect(ctx.boards.updateFrame).toHaveBeenCalledExactlyOnceWith('f1', { path: '/orders' });
    expect(ctx.edits.replay).toHaveBeenCalledExactlyOnceWith('f1', '/orders', ctx.inSource);
  });

  it('says the page moved itself when the load ended at another address', () => {
    handle(ready(`${origins.app}/orders`), origins.app);
    expect(ctx.pageMoved).toHaveBeenCalledExactlyOnceWith('f1', frame.path, '/orders');
  });

  it('counts as a load, but leaves the path, when the address is not its own', () => {
    handle(ready('foo:@evil.example/'), origins.app);
    expect(ctx.status.pageLoaded).toHaveBeenCalledExactlyOnceWith('f1', 'T');
    expect(ctx.boards.updateFrame).not.toHaveBeenCalled();
    expect(ctx.edits.replay).not.toHaveBeenCalled();
  });
});

describe('selected', () => {
  const el = { id: 'e1', selector: 'div.card-header' } as ElementSnapshot;

  it('shows a picked element’s properties', () => {
    handle({ type: 'selected', element: el }, origins.app);
    expect(ctx.selection.setSelection).toHaveBeenCalledExactlyOnceWith({ kind: 'element', frameId: 'f1', el });
    expect(ctx.pickedInPage).toHaveBeenCalledOnce();
  });

  // A page that resizes after Claude has answered a question about the element mustn't take the answer away.
  it('updates the selection measured again, and leaves the panel where it was', () => {
    ctx.selection.elementSel = { frameId: 'f1' };
    handle({ type: 'selected', element: el, again: true }, origins.app);
    expect(ctx.selection.setSelection).toHaveBeenCalledExactlyOnceWith({ kind: 'element', frameId: 'f1', el });
    expect(ctx.pickedInPage).not.toHaveBeenCalled();
    expect(ctx.commentFlow.closeFloating).not.toHaveBeenCalled();
  });

  it('takes a click made in the mode the board is in, and drops one made as the mode changed', () => {
    (ctx as unknown as Record<string, unknown>).mode = 'comment';
    handle({ type: 'selected', element: el, under: 'comment' }, origins.app);
    expect(ctx.selection.setSelection).toHaveBeenCalledOnce();
    vi.mocked(ctx.selection.setSelection).mockClear();

    // The screen hadn't heard of Comment yet, so it picked: that click is not a selection, and the screen lets go.
    handle({ type: 'selected', element: el, under: 'inspect' }, origins.app);
    expect(ctx.selection.setSelection).not.toHaveBeenCalled();
    expect(ctx.inspectors.send).toHaveBeenCalledWith('f1', { type: 'deselect' });
    expect(ctx.commentFlow.startComment).not.toHaveBeenCalled();

    // With where it was, the click is the pin the person meant; on the body it's a pin on the page.
    const button = { ...el, tag: 'button' };
    handle({ type: 'selected', element: button, under: 'inspect', at: { x: 3, y: 4 } }, origins.app);
    expect(ctx.commentFlow.startComment).toHaveBeenCalledWith('f1', 3, 4, button);
    handle({ type: 'selected', element: { ...el, tag: 'BODY' }, under: 'inspect', at: { x: 5, y: 6 } }, origins.app);
    expect(ctx.commentFlow.startComment).toHaveBeenLastCalledWith('f1', 5, 6, null);
  });

  it('drops a comment click made after the board left Comment', () => {
    (ctx as unknown as Record<string, unknown>).mode = 'inspect';
    handle({ type: 'comment-at', x: 1, y: 2, element: null }, origins.app);
    expect(ctx.commentFlow.startComment).not.toHaveBeenCalled();
  });

  it('ignores a selection measured again in a screen the canvas has since moved on from', () => {
    ctx.selection.elementSel = { frameId: 'f2' };
    handle({ type: 'selected', element: el, again: true }, origins.app);
    expect(ctx.selection.setSelection).not.toHaveBeenCalled();
    expect(ctx.inspectors.send).not.toHaveBeenCalled();
  });
});

describe('a screen’s snapshot', () => {
  const el = { id: 'e1', selector: 'h1', text: 'Hi', html: '<h1>Hi</h1>' } as ElementSnapshot;
  const frameEl = { contentWindow: {} } as unknown as HTMLIFrameElement;

  beforeEach(() => snapshotWindows.register('f1', frameEl));
  afterEach(() => snapshotWindows.register('f1', null));

  it('can be inspected once its page is ready: pins followed afresh and the mode given, but no load of the page’s own', () => {
    snapshotWindows.welcomed('f1');
    handle({ type: 'ready', url: 'http://localhost:4430/__canvas-snapshot/s1', title: 'T' }, SNAPSHOT_FROM);
    expect(snapshotWindows.isReading('f1')).toBe(true);
    expect(ctx.commentFlow.followAgain).toHaveBeenCalledExactlyOnceWith('f1');
    expect(ctx.commentFlow.pageLoaded).not.toHaveBeenCalled();
    expect(ctx.sendSettings).toHaveBeenCalledExactlyOnceWith('f1');
    expect(ctx.status.pageLoaded).not.toHaveBeenCalled();
    expect(ctx.boards.pageLoaded).not.toHaveBeenCalled();
    expect(ctx.boards.updateFrame).not.toHaveBeenCalled();
    expect(ctx.edits.replay).not.toHaveBeenCalled();
  });

  it('is read when an element is picked on it: the selection says so, so nothing can edit it', () => {
    handle({ type: 'selected', element: el }, SNAPSHOT_FROM);
    expect(ctx.selection.setSelection).toHaveBeenCalledExactlyOnceWith({
      kind: 'element',
      frameId: 'f1',
      el,
      snapshot: true,
    });
  });

  it('keeps saying so when the picked element is measured again', () => {
    ctx.selection.elementSel = { frameId: 'f1' };
    handle({ type: 'selected', element: el, again: true }, SNAPSHOT_FROM);
    expect(ctx.selection.setSelection).toHaveBeenCalledExactlyOnceWith({
      kind: 'element',
      frameId: 'f1',
      el,
      snapshot: true,
    });
  });

  it('is replaced by the live page, which is asked to select what was picked, and heard while it does', () => {
    const picked = { frameId: 'f1', kind: 'element', el, snapshot: true };
    ctx.selection.elementSel = picked as unknown as { frameId: string };
    handle({ type: 'ready', url: `${origins.app}/`, title: 'T' }, origins.app);
    expect(ctx.inspectors.send).toHaveBeenCalledWith('f1', {
      type: 'select-anchored',
      selector: 'h1',
      text: 'Hi',
      html: '<h1>Hi</h1>',
    });
    expect(snapshotWindows.isHandingOver('f1')).toBe(true);
  });

  it('asks the live page for nothing when what was picked was on a live page', () => {
    ctx.selection.elementSel = { frameId: 'f1', kind: 'element', el } as unknown as { frameId: string };
    handle({ type: 'ready', url: `${origins.app}/`, title: 'T' }, origins.app);
    expect(ctx.inspectors.send).not.toHaveBeenCalledWith('f1', expect.objectContaining({ type: 'select-anchored' }));
    expect(snapshotWindows.isHandingOver('f1')).toBe(false);
  });
});

describe('context-menu', () => {
  afterEach(() => vi.unstubAllGlobals());

  /** A screen whose page is 800×600 at half size, in a window where `focused` has focus and the pointer is `over` it or not. */
  const withScreen = (focused: { tagName: string; isContentEditable?: boolean } | null = null, over = true) => {
    const menu = vi.fn();
    const c = ctx as unknown as Record<string, unknown>;
    const iframe = { getBoundingClientRect: () => ({ left: 100, top: 200, width: 400, height: 300 }) };
    c.openMenu = menu;
    c.camera = { getView: () => ({ x: 0, y: 0, z: 0.5 }) };
    c.inspectors = { send: vi.fn(), iframe: () => iframe };
    c.focused = () => focused;
    const gate = frameGate(() => navigator.userActivation?.isActive === true);
    c.gate = gate;
    c.pointer = { isOver: (el: unknown) => over && el === iframe };
    c.menuGate = { mayOpen: (el: unknown) => el === null || (el as { tagName: string }).tagName === 'BODY' };
    return { menu, gate };
  };
  const acted = (isActive: boolean) => vi.stubGlobal('navigator', { userActivation: { isActive } });

  it("opens the screen's menu where the page was right-clicked, in window px, kept on the screen", () => {
    acted(true);
    const { menu } = withScreen();
    handle({ type: 'context-menu', x: 40, y: 60 }, origins.app);
    expect(menu).toHaveBeenLastCalledWith({ item: { kind: 'frame', id: 'f1' }, x: 120, y: 230, fromScreen: true });
  });

  it('carries the element it was on, held to what an element is told as', () => {
    acted(true);
    const { menu } = withScreen();
    const element = { id: 'e1', tag: 'a', selector: '#a', classes: '', text: 'Go', html: '<a>' };
    handle({ type: 'context-menu', x: 40, y: 60, element }, origins.app);
    expect(menu).toHaveBeenLastCalledWith(expect.objectContaining({ element }));
    expect(parseInspectorMessage({ type: 'context-menu', x: 1, y: 2, element })).not.toBeNull();
    for (const bad of ['a', null, { ...element, text: 4 }, { id: 'e1' }])
      expect(parseInspectorMessage({ type: 'context-menu', x: 1, y: 2, element: bad })).toBeNull();
  });

  it('keeps a forged point on the screen', () => {
    acted(true);
    const { menu } = withScreen();
    handle({ type: 'context-menu', x: -5000, y: 1e9 }, origins.app);
    expect(menu).toHaveBeenLastCalledWith({ item: { kind: 'frame', id: 'f1' }, x: 100, y: 500, fromScreen: true });
  });

  it("takes a right-click while the shell sees the pointer on the screen, straight after the shell's own input", () => {
    acted(false);
    const { menu, gate } = withScreen();
    gate.ownInput();
    handle({ type: 'context-menu', x: 40, y: 60 }, origins.app);
    expect(menu).toHaveBeenCalledTimes(1);
  });

  it("doesn't take a right-click while the pointer is elsewhere, whatever the page says", () => {
    acted(true);
    const { menu } = withScreen(null, false);
    handle({ type: 'pointer-over', page: true, selection: false }, origins.app);
    handle({ type: 'context-menu', x: 40, y: 60 }, origins.app);
    expect(menu).not.toHaveBeenCalled();
  });

  it('only takes the menu key from a screen just after a real press', () => {
    acted(false);
    const { menu } = withScreen();
    handle({ type: 'shortcut', action: 'context-menu' }, origins.app);
    expect(menu).not.toHaveBeenCalled();
    expect(ctx.run).not.toHaveBeenCalled();
  });

  it('opens from the menu key pressed in the page, at the screen, as one a screen opened from the keyboard', () => {
    acted(true);
    const { menu } = withScreen();
    handle({ type: 'shortcut', action: 'context-menu' }, origins.app);
    expect(menu).toHaveBeenLastCalledWith({
      item: { kind: 'frame', id: 'f1' },
      x: 100,
      y: 200,
      fromScreen: true,
      byKey: true,
    });
    expect(ctx.run).not.toHaveBeenCalled();
  });

  it("doesn't take a right-click in Interact, where the page keeps its own menu, whatever the inspector says", () => {
    acted(true);
    const { menu } = withScreen();
    (ctx as unknown as Record<string, unknown>).interacting = true;
    handle({ type: 'context-menu', x: 40, y: 60 }, origins.app);
    (ctx as unknown as Record<string, unknown>).interacting = false;
    expect(menu).not.toHaveBeenCalled();
  });

  it('never opens over a field the person is typing in, in the shell', () => {
    acted(true);
    const { menu } = withScreen({ tagName: 'TEXTAREA' });
    handle({ type: 'context-menu', x: 40, y: 60 }, origins.app);
    expect(menu).not.toHaveBeenCalled();
  });
});

describe('motion-held', () => {
  it('marks the screen whose page says something is held, and a new page clears it', () => {
    const held = { set: vi.fn() };
    const withHeld = { ...ctx, held } as unknown as MessageContext;
    handleInspectorMessage('f1', { type: 'motion-held', held: true }, origins.app, withHeld);
    expect(held.set).toHaveBeenLastCalledWith('f1', true);
    handleInspectorMessage('f1', { type: 'ready', url: `${origins.app}/`, title: 't' }, origins.app, withHeld);
    expect(held.set).toHaveBeenLastCalledWith('f1', false);
  });
});

describe('the element tree', () => {
  it("passes on a screen's tree, and which screen's tree changed", () => {
    const hooks = { onTreeRead: vi.fn(), onTreeChanged: vi.fn() };
    const c = { ...ctx, ...hooks } as unknown as MessageContext;
    const read: InspectorMessage = { type: 'tree-read', requestId: 't1', answer: { rows: [], omitted: 0 } };
    handleInspectorMessage('f1', read, origins.app, c);
    handleInspectorMessage('f1', { type: 'tree-changed' }, origins.app, c);
    expect(hooks.onTreeRead).toHaveBeenCalledExactlyOnceWith('f1', read);
    expect(hooks.onTreeChanged).toHaveBeenCalledExactlyOnceWith('f1');
  });
});

describe('a row of the tree picked while Show similar looks for its element again', () => {
  afterEach(() => similarCounts.stop());

  const element = (id: string) =>
    ({ id, tag: 'div', selector: id, text: '', html: '<div>' }) as unknown as ElementSnapshot;

  /** Show similar lost its element to a page load, and the page now says `b` is selected. */
  const selectedAfterLoad = (fromTree: boolean) => {
    similarCounts.start({ kind: 'element', frameId: 'f1', el: { ...element('a'), likeness: {} } } as never);
    similarCounts.follow('f1');
    const context = { ...ctx, onElementSelected: vi.fn(() => fromTree) };
    handleInspectorMessage(
      'f1',
      { type: 'selected', element: element('b') },
      origins.app,
      context as unknown as MessageContext,
    );
  };

  it('is a pick someone made: the panel shows it', () => {
    selectedAfterLoad(true);
    expect(ctx.pickedInPage).toHaveBeenCalledOnce();
  });

  it('is otherwise the element found again, and the panel is left where it was', () => {
    selectedAfterLoad(false);
    expect(ctx.selection.setSelection).toHaveBeenCalledOnce();
    expect(ctx.pickedInPage).not.toHaveBeenCalled();
  });
});

describe('the box kept of the picked element', () => {
  const rect = { x: 1, y: 2, width: 3, height: 4 };
  const element = (id: string) => ({ id, tag: 'h1', rect }) as ElementSnapshot;
  const report = (id: string, more: object) =>
    handle({ type: 'selected', element: element(id), ...more } as InspectorMessage, origins.app);
  const measured = () => vi.spyOn(selectionRects, 'measured');
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('is of the element a pick selects', () => {
    const spy = measured();
    report('e1', {});
    expect(spy).toHaveBeenCalledExactlyOnceWith('f1', 'e1', rect);
  });

  it('is of the selected screen’s element as it is measured again', () => {
    ctx.selection.elementSel = { frameId: 'f1' };
    const spy = measured();
    report('e1', { again: true });
    expect(spy).toHaveBeenCalledExactlyOnceWith('f1', 'e1', rect);
  });

  it('is left alone by a report that selects nothing', () => {
    const spy = measured();
    ctx.selection.elementSel = { frameId: 'f2' };
    report('e1', { again: true });
    Object.assign(ctx, { mode: 'comment' });
    report('e1', { under: 'inspect' });
    expect(spy).not.toHaveBeenCalled();
  });
});
