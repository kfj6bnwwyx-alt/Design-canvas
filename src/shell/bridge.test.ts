// @vitest-environment happy-dom
import { act } from 'react';
import { describe, expect, it, vi } from 'vitest';
import type { InspectorMessage } from '../shared/protocol.ts';
import { useInspectors } from './bridge.ts';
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
