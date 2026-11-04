import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { InspectorMessage } from '../shared/protocol.ts';
import { handleInspectorMessage, type MessageContext } from './inspectorMessages.ts';

const origins = { app: 'http://localhost:4420', draft: 'http://localhost:4430' };
const frame = { id: 'f1', path: '/__canvas-draft/plan', device: 'Laptop', x: 0, y: 0 };

function fakeContext() {
  return {
    boards: { board: { frames: [frame] }, pageLoaded: vi.fn(), updateFrame: vi.fn() },
    commentFlow: { pageLoaded: vi.fn() },
    edits: { replay: vi.fn() },
    selection: { elementGone: vi.fn() },
    status: { pageLoaded: vi.fn(), setTitle: vi.fn() },
    inspectors: { send: vi.fn() },
    origins,
    inSource: () => false,
    sendSettings: vi.fn(),
    draftText: vi.fn(),
    setPointerOver: vi.fn(),
    working: { pageLoaded: vi.fn() },
    run: vi.fn(),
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
