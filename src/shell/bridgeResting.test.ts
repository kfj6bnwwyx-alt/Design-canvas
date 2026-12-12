// @vitest-environment happy-dom
import { act } from 'react';
import { describe, expect, it, vi } from 'vitest';
import type { InspectorMessage } from '../shared/protocol.ts';
import { useInspectors } from './bridge.ts';
import { RestingScreens } from './restingScreens.ts';
import { SnapshotWindows } from './snapshotWindows.ts';
import { renderHook } from './testRender.ts';

const origins = { app: 'http://localhost:4420', draft: 'http://localhost:4430' };

const deliver = (origin: string, source: unknown, data: unknown) =>
  act(() => {
    window.dispatchEvent(new MessageEvent('message', { origin, source: source as Window | null, data }));
  });

/** A screen with no live page, since it's resting: nothing is registered for it. */
function atRest() {
  const resting = new RestingScreens();
  const onMessage = vi.fn<(id: string, msg: InspectorMessage, from: string) => void>();
  const view = renderHook(() => useInspectors(origins, onMessage, new SnapshotWindows(), resting));
  resting.rest(['f1']);
  return { view, resting, onMessage };
}

describe('useInspectors with a screen at rest', () => {
  it('wakes a resting screen for what reads or changes its page, and keeps the message for when the page is there', () => {
    const { view, resting } = atRest();
    view.result.current.send('f1', { type: 'reset' });
    view.result.current.send('f1', { type: 'select', id: 'el_1' });
    expect(resting.state('f1')).toBe('waking');
    expect(resting.take('f1')).toEqual([{ type: 'reset' }, { type: 'select', id: 'el_1' }]);
    view.unmount();
  });

  it('leaves a resting screen be for what its page is told again when it loads', () => {
    const { view, resting } = atRest();
    view.result.current.send('f1', { type: 'set-mode', mode: 'inspect' });
    view.result.current.send('f1', { type: 'fit-height' });
    view.result.current.send('f1', { type: 'set-focus', focused: true });
    expect(resting.isResting('f1')).toBe(true);
    expect(resting.take('f1')).toEqual([]);
    view.unmount();
  });

  it('says what was kept to the page once it has loaded, after its own news is dealt with', () => {
    const { view, resting, onMessage } = atRest();
    view.result.current.send('f1', { type: 'reset' });
    // Its live page arrives: an iframe is registered, says hello, and then is ready.
    const page = { postMessage: vi.fn() };
    view.result.current.register('f1', { contentWindow: page, src: `${origins.app}/` } as unknown as HTMLIFrameElement);
    deliver(origins.app, page, { channel: 'canvas', type: 'hello' });
    page.postMessage.mockClear();
    deliver(origins.app, page, { channel: 'canvas', type: 'ready', url: `${origins.app}/`, title: '' });
    expect(onMessage.mock.calls.map(([, msg]) => msg.type)).toEqual(['ready']);
    expect(page.postMessage).toHaveBeenCalledExactlyOnceWith({ channel: 'canvas', type: 'reset' }, origins.app);
    expect(resting.take('f1')).toEqual([]);
    view.unmount();
  });

  it('says nothing for a screen that is not at rest', () => {
    const { view, resting } = atRest();
    view.result.current.send('f2', { type: 'reset' });
    expect(resting.state('f2')).toBeUndefined();
    expect(resting.take('f2')).toEqual([]);
    view.unmount();
  });
});
