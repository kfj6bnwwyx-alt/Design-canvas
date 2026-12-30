// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { renderHook } from './testRender.ts';
import { usePanels } from './usePanels.ts';

const resize = (width: number) =>
  act(() => {
    window.innerWidth = width;
    window.dispatchEvent(new Event('resize'));
  });

describe('usePanels', () => {
  afterEach(() => localStorage.clear());

  it('waits for Claude, then opens as the window allows, and saves a choice', () => {
    resize(1600);
    let runs: boolean | null = null;
    const hook = renderHook(() => usePanels(runs));
    expect(hook.result.current.shown).toEqual({ claude: false, right: true });
    runs = true;
    hook.rerender();
    expect(hook.result.current.shown).toEqual({ claude: true, right: true });
    expect(localStorage.getItem('canvas:panels')).toBeNull();

    const { closeRight, openClaude } = hook.result.current;
    act(() => closeRight());
    expect(JSON.parse(localStorage.getItem('canvas:panels') ?? '')).toEqual({ right: false });
    expect(hook.result.current.closeRight).toBe(closeRight);
    expect(hook.result.current.openClaude).toBe(openClaude);
    hook.unmount();
  });

  it('brings Claude up without saving it as chosen', () => {
    resize(1200);
    const hook = renderHook(() => usePanels(true));
    act(() => hook.result.current.summonClaude());
    expect(hook.result.current.shown.claude).toBe(true);
    expect(localStorage.getItem('canvas:panels')).toBeNull();
    hook.unmount();
  });

  it('follows the window, and reads what was saved', () => {
    localStorage.setItem('canvas:panels', '{"claude":true,"right":true}');
    resize(900);
    const hook = renderHook(() => usePanels(true));
    expect(hook.result.current.shown).toEqual({ claude: false, right: true });
    act(() => hook.result.current.openClaude());
    expect(hook.result.current.shown).toEqual({ claude: true, right: false });
    resize(1600);
    expect(hook.result.current.shown).toEqual({ claude: true, right: true });
    act(() => hook.result.current.toggleList());
    expect(hook.result.current.view).toBe('board');
    hook.unmount();
  });

  it('turns the view without opening or saving while the interface is hidden', () => {
    localStorage.setItem('canvas:panels', '{"right":false}');
    resize(1600);
    let hidden = true;
    const hook = renderHook(() => usePanels(true, hidden));
    const { showRight } = hook.result.current;
    act(() => showRight('comments'));
    expect(hook.result.current.view).toBe('comments');
    expect(hook.result.current.shown.right).toBe(false);
    expect(JSON.parse(localStorage.getItem('canvas:panels') ?? '')).toEqual({ right: false });
    hidden = false;
    hook.rerender();
    // The same function, or a tool's effect would ask again as the interface comes back.
    expect(hook.result.current.showRight).toBe(showRight);
    act(() => showRight('comments'));
    expect(hook.result.current.shown.right).toBe(true);
    hook.unmount();
  });

  it('turns to the threads for the Comment tool unseen while the interface is hidden, and back', () => {
    localStorage.setItem('canvas:panels', '{"right":false}');
    resize(1600);
    let hidden = true;
    const hook = renderHook(() => usePanels(true, hidden));
    const { commentToolOn, commentToolOff } = hook.result.current;
    act(() => commentToolOn());
    expect(hook.result.current.view).toBe('comments');
    expect(hook.result.current.shown.right).toBe(false);
    expect(JSON.parse(localStorage.getItem('canvas:panels') ?? '')).toEqual({ right: false });
    act(() => commentToolOff(false));
    expect(hook.result.current.view).toBe('controls');
    hidden = false;
    hook.rerender();
    // The same functions, or the tool's effect would ask again as the interface comes back.
    expect(hook.result.current.commentToolOn).toBe(commentToolOn);
    expect(hook.result.current.commentToolOff).toBe(commentToolOff);
    act(() => commentToolOn());
    expect(hook.result.current.shown.right).toBe(true);
    hook.unmount();
  });

  it('draws again only as both panels come to fit, or stop', () => {
    resize(1600);
    let drawn = 0;
    const hook = renderHook(() => {
      drawn++;
      return usePanels(true);
    });
    const at = drawn;
    resize(1500);
    resize(1200);
    expect(drawn).toBe(at);
    resize(900);
    const crossed = drawn;
    expect(crossed).toBeGreaterThan(at);
    resize(800);
    expect(drawn).toBe(crossed);
    hook.unmount();
  });
});
