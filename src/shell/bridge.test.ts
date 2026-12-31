// @vitest-environment happy-dom
import { act } from 'react';
import { describe, expect, it, vi } from 'vitest';
import type { InspectorMessage } from '../shared/protocol.ts';
import { useInspectors } from './bridge.ts';
import { LeaveOutStore } from './leaveOutStore.ts';
import { SNAPSHOT_FROM } from './snapshotMessages.ts';
import { SnapshotWindows } from './snapshotWindows.ts';
import { renderHook } from './testRender.ts';

const origins = { app: 'http://localhost:4420', draft: 'http://localhost:4430' };
const pan = { channel: 'canvas', type: 'pan-by', dx: 1, dy: 2 };

const deliver = (origin: string, source: unknown, data: unknown = pan) =>
  act(() => {
    window.dispatchEvent(new MessageEvent('message', { origin, source: source as Window | null, data }));
  });

/** One screen registered, with a window to match messages against and to answer through. */
function setUp() {
  const onMessage = vi.fn<(id: string, msg: InspectorMessage, from: string) => void>();
  const view = renderHook(() => useInspectors(origins, onMessage));
  const source = { postMessage: vi.fn() };
  const iframe = { contentWindow: source, src: `${origins.app}/` } as unknown as HTMLIFrameElement;
  view.result.current.register('f1', iframe);
  return { source, onMessage, unmount: view.unmount };
}

describe('useInspectors', () => {
  it("hands on a screen's message, with the origin it came from", () => {
    const { source, onMessage, unmount } = setUp();
    deliver(origins.app, source);
    deliver(origins.draft, source);
    expect(onMessage.mock.calls.map(([id, , from]) => [id, from])).toEqual([
      ['f1', origins.app],
      ['f1', origins.draft],
    ]);
    unmount();
  });

  it("drops a message from any other origin, even out of a screen's own window", () => {
    const { source, onMessage, unmount } = setUp();
    deliver('http://evil.example', source);
    deliver('null', source);
    expect(onMessage).not.toHaveBeenCalled();
    unmount();
  });

  it("drops a message from the right origin that isn't from a screen", () => {
    const { onMessage, unmount } = setUp();
    deliver(origins.app, window);
    deliver(origins.app, null);
    expect(onMessage).not.toHaveBeenCalled();
    unmount();
  });

  it('answers a hello only on the origin it came from', () => {
    const { source, onMessage, unmount } = setUp();
    deliver('http://evil.example', source, { channel: 'canvas', type: 'hello' });
    expect(source.postMessage).not.toHaveBeenCalled();
    deliver(origins.draft, source, { channel: 'canvas', type: 'hello' });
    expect(source.postMessage).toHaveBeenCalledExactlyOnceWith({ channel: 'canvas', type: 'welcome' }, origins.draft);
    expect(onMessage).not.toHaveBeenCalled();
    unmount();
  });

  it("sends nothing to a screen that hasn't said hello, which may not have reached its page yet", () => {
    // A new screen's window is still the blank one, in the canvas's own origin, and the browser says so in the console.
    const { source, unmount } = setUp();
    const view = renderHook(() => useInspectors(origins, vi.fn()));
    view.result.current.register('f2', {
      contentWindow: source,
      src: `${origins.draft}/x`,
    } as unknown as HTMLIFrameElement);
    view.result.current.send('f2', { type: 'fit-height' });
    expect(source.postMessage).not.toHaveBeenCalled();
    // Asked to welcome it once it has loaded, it goes to where the screen was sent.
    view.result.current.welcome('f2');
    expect(source.postMessage).toHaveBeenCalledExactlyOnceWith({ channel: 'canvas', type: 'welcome' }, origins.draft);
    // After its hello it hears the rest, on the origin it came from.
    source.postMessage.mockClear();
    deliver(origins.draft, source, { channel: 'canvas', type: 'hello' });
    source.postMessage.mockClear();
    view.result.current.send('f2', { type: 'fit-height' });
    expect(source.postMessage).toHaveBeenCalledExactlyOnceWith(
      { channel: 'canvas', type: 'fit-height' },
      origins.draft,
    );
    view.unmount();
    unmount();
  });

  it('hears nothing from the page a screen was sent away from, until the new page says hello', () => {
    // A page that moves its own address every moment would otherwise undo the shell's sending it elsewhere.
    const { source, unmount } = setUp();
    const onMessage = vi.fn();
    const view = renderHook(() => useInspectors(origins, onMessage));
    view.result.current.register('f1', {
      contentWindow: source,
      src: `${origins.app}/`,
    } as unknown as HTMLIFrameElement);
    const navigated = { channel: 'canvas', type: 'navigated', url: `${origins.app}/ticker?n=3`, title: '' };
    view.result.current.leaving('f1');
    deliver(origins.app, source, navigated);
    expect(onMessage).not.toHaveBeenCalled();
    deliver(origins.app, source, { channel: 'canvas', type: 'hello' });
    deliver(origins.app, source, navigated);
    expect(onMessage).toHaveBeenCalledTimes(1);
    view.unmount();
    unmount();
  });
});

describe('useInspectors with a snapshot shown', () => {
  /** A screen with a live page and a snapshot over it, each with a window of its own. */
  function withSnapshot() {
    const onMessage = vi.fn<(id: string, msg: InspectorMessage, from: string) => void>();
    const snapshots = new SnapshotWindows();
    const view = renderHook(() => useInspectors(origins, onMessage, snapshots));
    const live = { postMessage: vi.fn() };
    const shot = { postMessage: vi.fn() };
    view.result.current.register('f1', { contentWindow: live, src: `${origins.app}/` } as unknown as HTMLIFrameElement);
    const snapshotFrame = { contentWindow: shot } as unknown as HTMLIFrameElement;
    snapshots.register('f1', snapshotFrame);
    const hello = { channel: 'canvas', type: 'hello' };
    return { view, snapshots, live, shot, onMessage, snapshotFrame, hello };
  }
  const ready = { channel: 'canvas', type: 'ready', url: 'http://localhost:4430/__canvas-snapshot/x', title: '' };

  it('answers the snapshot’s hello to the sandbox’s origin, which can’t be named, and then hears it by its window', () => {
    const { view, shot, onMessage, hello } = withSnapshot();
    deliver('null', shot, { channel: 'canvas', type: 'pan-key', down: true });
    expect(onMessage).not.toHaveBeenCalled();
    deliver('null', shot, hello);
    expect(shot.postMessage).toHaveBeenCalledExactlyOnceWith({ type: 'welcome', channel: 'canvas' }, '*');
    deliver('null', shot, { channel: 'canvas', type: 'pan-key', down: true });
    expect(onMessage).toHaveBeenCalledExactlyOnceWith(
      'f1',
      { channel: 'canvas', type: 'pan-key', down: true },
      SNAPSHOT_FROM,
    );
    view.unmount();
  });

  it('hears nothing from a window that isn’t a snapshot’s frame, whatever origin it says', () => {
    const { view, onMessage, hello } = withSnapshot();
    deliver('null', {}, hello);
    deliver('null', window, hello);
    expect(onMessage).not.toHaveBeenCalled();
    view.unmount();
  });

  it('hears a snapshot only from the sandbox’s origin: one that came from a real origin is not the snapshot', () => {
    const { view, shot, onMessage, hello } = withSnapshot();
    deliver(origins.draft, shot, hello);
    expect(shot.postMessage).not.toHaveBeenCalled();
    expect(onMessage).not.toHaveBeenCalled();
    view.unmount();
  });

  it('takes from a snapshot what picks and comments, and its ready, but not what a page says of its own load', () => {
    const { view, shot, onMessage, hello } = withSnapshot();
    deliver('null', shot, hello);
    deliver('null', shot, ready);
    deliver('null', shot, { channel: 'canvas', type: 'navigated', url: 'http://localhost:4430/x', title: 't' });
    deliver('null', shot, { channel: 'canvas', type: 'page-height', height: 900, viewport: 800 });
    deliver('null', shot, { channel: 'canvas', type: 'deselected' });
    expect(onMessage.mock.calls.map(([, msg]) => msg.type)).toEqual(['ready', 'deselected']);
    view.unmount();
  });

  it('sends a snapshot only what reads, and only once it has been answered', () => {
    const { view, shot, hello } = withSnapshot();
    const { send } = view.result.current;
    send('f1', { type: 'set-mode', mode: 'comment' });
    expect(shot.postMessage).not.toHaveBeenCalled();
    deliver('null', shot, hello);
    shot.postMessage.mockClear();
    send('f1', { type: 'set-mode', mode: 'comment' });
    send('f1', { type: 'reset' });
    expect(shot.postMessage).toHaveBeenCalledExactlyOnceWith(
      { type: 'set-mode', mode: 'comment', channel: 'canvas' },
      '*',
    );
    view.unmount();
  });

  it('puts the snapshot’s frame in the live page’s place while it can be inspected, and not before', () => {
    const { view, snapshots, snapshotFrame, shot, hello } = withSnapshot();
    const { iframe } = view.result.current;
    expect(iframe('f1')).not.toBe(snapshotFrame);
    deliver('null', shot, hello);
    snapshots.ready('f1');
    expect(iframe('f1')).toBe(snapshotFrame);
    view.unmount();
  });

  it('leaves picking to the snapshot while it can be inspected, and still hears the live page’s own news', () => {
    const { view, snapshots, live, shot, onMessage, hello } = withSnapshot();
    const picked = { channel: 'canvas', type: 'deselected' };
    deliver(origins.app, live, picked);
    expect(onMessage).toHaveBeenCalledTimes(1);
    deliver('null', shot, hello);
    snapshots.ready('f1');
    deliver(origins.app, live, picked);
    deliver(origins.app, live, { channel: 'canvas', type: 'navigated', url: `${origins.app}/x`, title: '' });
    expect(onMessage.mock.calls.map(([, msg]) => msg.type)).toEqual(['deselected', 'navigated']);
    view.unmount();
  });
});

describe('a screen sent elsewhere, then taken off the board', () => {
  it('is heard at once when it comes back', () => {
    const { source, onMessage, unmount } = setUp();
    unmount();
    const view = renderHook(() => useInspectors(origins, onMessage));
    view.result.current.register('f1', { contentWindow: source } as unknown as HTMLIFrameElement);
    view.result.current.leaving('f1');
    deliver(origins.app, source);
    expect(onMessage).not.toHaveBeenCalled();
    view.result.current.forget('f1');
    deliver(origins.app, source);
    expect(onMessage).toHaveBeenCalledOnce();
    view.unmount();
  });
});

describe('what the project leaves out, told to every inspector', () => {
  const hello = { channel: 'canvas', type: 'hello' };
  const leaveOut = (selectors: string[]) => ({ channel: 'canvas', type: 'leave-out', selectors });

  function withSetting() {
    const store = new LeaveOutStore();
    store.take({ selectors: ['[data-pii]'], problem: null });
    const snapshots = new SnapshotWindows();
    const view = renderHook(() => useInspectors(origins, vi.fn(), snapshots, undefined, store));
    const live = { postMessage: vi.fn() };
    const shot = { postMessage: vi.fn() };
    view.result.current.register('f1', { contentWindow: live, src: `${origins.app}/` } as unknown as HTMLIFrameElement);
    snapshots.register('f1', { contentWindow: shot } as unknown as HTMLIFrameElement);
    return { store, view, live, shot };
  }
  const said = (w: { postMessage: ReturnType<typeof vi.fn> }) => w.postMessage.mock.calls.map(([msg]) => msg);

  it.each([origins.app, origins.draft])('before it is welcomed, whichever page it is: %s', (origin) => {
    const { view, live } = withSetting();
    deliver(origin, live, hello);
    expect(said(live)).toEqual([leaveOut(['[data-pii]']), { channel: 'canvas', type: 'welcome' }]);
    view.unmount();
  });

  it('a last-seen page’s too', () => {
    const { view, shot } = withSetting();
    deliver('null', shot, hello);
    expect(said(shot)).toEqual([leaveOut(['[data-pii]']), { channel: 'canvas', type: 'welcome' }]);
    view.unmount();
  });

  it('again when it changes, and when it is taken away', () => {
    const { store, view, live, shot } = withSetting();
    deliver(origins.app, live, hello);
    deliver('null', shot, hello);
    act(() => store.take({ selectors: ['.b'], problem: null }));
    act(() => store.take(undefined));
    for (const w of [live, shot]) expect(said(w).slice(2)).toEqual([leaveOut(['.b']), leaveOut([])]);
    view.unmount();
  });

  it('with the welcome a loaded page is sent before it asks', () => {
    const { view, live } = withSetting();
    view.result.current.welcome('f1');
    expect(said(live).map((m) => m.type)).toEqual(['leave-out', 'welcome']);
    view.unmount();
  });
});
