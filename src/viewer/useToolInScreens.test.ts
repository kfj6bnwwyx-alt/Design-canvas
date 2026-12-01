// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';
import type { ShellMessage } from '../shared/protocol.ts';
import { renderHook } from '../shell/testRender.ts';
import { useToolInScreens } from './useToolInScreens.ts';
import type { ViewerTool } from './viewerState.ts';

describe('useToolInScreens', () => {
  it('tells every linked screen a new tool, and nothing more as other screens link', () => {
    const send = vi.fn<(screen: string, msg: ShellMessage) => void>();
    let links: Record<string, string> = { f_draft: 'https://x.test/' };
    const linkedNow = () => links;
    let tool: ViewerTool = 'inspect';
    const view = renderHook(() => useToolInScreens(tool, send, linkedNow));
    expect(send.mock.calls).toEqual([
      ['f_draft', { type: 'set-mode', mode: 'inspect' }],
      ['f_draft', { type: 'deselect' }],
    ]);

    // Something is picked in the draft, then a live page links: the draft keeps its pick.
    send.mockClear();
    links = { ...links, f_live: 'https://y.test/' };
    view.rerender();
    expect(send).not.toHaveBeenCalled();

    tool = 'look';
    view.rerender();
    expect(send.mock.calls.map(([screen, msg]) => [screen, msg.type])).toEqual([
      ['f_draft', 'set-mode'],
      ['f_draft', 'deselect'],
      ['f_live', 'set-mode'],
      ['f_live', 'deselect'],
    ]);
    view.unmount();
  });
});
