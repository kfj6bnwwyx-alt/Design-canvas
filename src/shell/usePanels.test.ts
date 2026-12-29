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
});
