import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ElementSnapshot, InspectorMessage } from '../shared/protocol.ts';
import { handleInspectorMessage, type MessageContext } from './inspectorMessages.ts';

const origins = { app: 'http://localhost:4420', draft: 'http://localhost:4430' };
const frame = { id: 'f1', path: '/__canvas-draft/plan', device: 'Laptop', x: 0, y: 0 };

function fakeContext() {
  return {
    boards: { board: { frames: [frame] }, pageLoaded: vi.fn(), updateFrame: vi.fn() },
    commentFlow: { pageLoaded: vi.fn(), closeFloating: vi.fn() },
    edits: { replay: vi.fn() },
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
    setPointerOver: vi.fn(),
    working: { pageLoaded: vi.fn() },
    run: vi.fn(),
    setPanelView: vi.fn(),
  };
}

let ctx: ReturnType<typeof fakeContext>;
const handle = (msg: InspectorMessage, from: string) =>
  handleInspectorMessage('f1', msg, from, ctx as unknown as MessageContext);

beforeEach(() => {
  ctx = fakeContext();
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
});

describe('navigated', () => {
  const navigated = (url: string) => ({ type: 'navigated', url, title: 'T' }) as const;

  it('moves the screen when the address is on the origin that said so', () => {
    handle(navigated(`${origins.app}/orders?a=1#b`), origins.app);
    expect(ctx.boards.updateFrame).toHaveBeenCalledExactlyOnceWith('f1', { path: '/orders?a=1#b' });
    expect(ctx.status.setTitle).toHaveBeenCalledExactlyOnceWith('f1', 'T');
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
    expect(ctx.setPanelView).toHaveBeenCalledExactlyOnceWith('design');
  });

  // A page that resizes after Claude has answered a question about the element mustn't take the answer away.
  it('updates the selection measured again, and leaves the panel where it was', () => {
    ctx.selection.elementSel = { frameId: 'f1' };
    handle({ type: 'selected', element: el, again: true }, origins.app);
    expect(ctx.selection.setSelection).toHaveBeenCalledExactlyOnceWith({ kind: 'element', frameId: 'f1', el });
    expect(ctx.setPanelView).not.toHaveBeenCalled();
    expect(ctx.commentFlow.closeFloating).not.toHaveBeenCalled();
  });

  it('ignores a selection measured again in a screen the canvas has since moved on from', () => {
    ctx.selection.elementSel = { frameId: 'f2' };
    handle({ type: 'selected', element: el, again: true }, origins.app);
    expect(ctx.selection.setSelection).not.toHaveBeenCalled();
    expect(ctx.inspectors.send).not.toHaveBeenCalled();
  });
});
