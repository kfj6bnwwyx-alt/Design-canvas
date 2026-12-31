// @vitest-environment happy-dom
import { act } from 'react';
import { describe, expect, it, vi } from 'vitest';
import type { PublishedBoard } from '../model/publishedBoard.ts';
import { renderHook } from '../shell/testRender.ts';
import { ScreenRegistry } from './registry.ts';
import { snapshot } from './testSnapshot.ts';
import { useInspecting } from './useInspecting.ts';
import { useViewerState } from './useViewerState.ts';

const published = {
  board: {
    frames: [{ id: 'f_draft', path: '/__canvas-draft/home', device: 'Mobile', x: 0, y: 0 }],
    notes: [],
    connectors: [],
  },
  sources: { f_draft: { kind: 'draft', file: 'drafts/home.html' } },
  threads: [],
} as unknown as PublishedBoard;

/** A draft's page, sandboxed, so its messages come from an opaque origin. */
function setUp() {
  const page = { postMessage: vi.fn() };
  const registry = new ScreenRegistry();
  registry.register('f_draft', { contentWindow: page } as unknown as HTMLIFrameElement);
  const view = renderHook(() => {
    const state = useViewerState();
    const inspecting = useInspecting({
      published,
      state,
      registry,
      viewport: { current: null },
      setView: vi.fn(),
      runKey: vi.fn(),
      setSpaceHeld: vi.fn(),
      onInspected: vi.fn(),
    });
    return { state, inspecting };
  });
  // Its inspector sends back the ticket the board welcomed it with (draftTickets.ts).
  const ticket = () => page.postMessage.mock.calls.map(([m]) => m.ticket).find(Boolean) ?? held;
  let held: string | undefined;
  const say = (data: Record<string, unknown>) => {
    held = ticket();
    window.dispatchEvent(
      new MessageEvent('message', {
        data: { channel: 'canvas', ticket: held, ...data },
        origin: 'null',
        source: page as never,
      }),
    );
  };
  const hear = (...messages: Record<string, unknown>[]) =>
    act(() => {
      for (const m of messages) say(m);
    });
  hear({ type: 'hello' }, { type: 'ready', url: 'http://pages.test/board/drafts/home.html', title: 'Home' });
  act(() => view.result.current.state.setTool('inspect'));
  page.postMessage.mockClear();
  return { page, view, hear, current: () => view.result.current };
}

const buy = snapshot({ selector: 'button.buy' });
const sent = (page: { postMessage: ReturnType<typeof vi.fn> }) => page.postMessage.mock.calls.map(([m]) => m.type);

describe('useInspecting', () => {
  it('hears nothing from a draft’s frame that comes without the ticket its inspector holds', () => {
    const { hear, current, view } = setUp();
    hear({ type: 'selected', element: buy, ticket: undefined });
    expect(current().state.element).toBeNull();
    view.unmount();
  });

  it('walks from the element picked in a screen', () => {
    const { page, hear, current, view } = setUp();
    hear({ type: 'selected', element: buy });
    expect(current().state.element?.element.selector).toBe('button.buy');
    act(() => current().inspecting.walk('select-parent'));
    expect(sent(page)).toEqual(['select-parent']);
    view.unmount();
  });

  // The page picked, then let go as the board's deselect reached it, both before the board drew the pick.
  it('shows nothing when the page lets go of a pick before the board has drawn it', () => {
    const { hear, current, view } = setUp();
    hear({ type: 'selected', element: buy }, { type: 'deselected' });
    expect(current().state.element).toBeNull();
    view.unmount();
  });

  it('shows nothing picked in a screen it can no longer talk to', () => {
    const { hear, current, view } = setUp();
    hear({ type: 'selected', element: buy });
    // A new page in the frame said hello and nothing more yet.
    hear({ type: 'hello' });
    expect(current().state.element).toBeNull();
    view.unmount();
  });
});
