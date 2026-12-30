// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ColorFormat } from './colorFormat.ts';
import { renderHook } from './testRender.ts';
import { NOT_A_COLOR, usePickedColor } from './usePickedColor.ts';

type Api = ReturnType<typeof usePickedColor>;

const views: { unmount: () => void }[] = [];
afterEach(() => {
  for (const view of views.splice(0)) view.unmount();
});

function picking(value: string, format: ColorFormat, over: { like?: string; fixed?: boolean } = {}) {
  let like = over.like;
  const onValue = vi.fn();
  let now = { value, format };
  const options = { fixed: over.fixed, readName: (name: string) => (name === 'rebeccapurple' ? '#663399' : null) };
  const view = renderHook(() => usePickedColor(now.value, now.format, like, onValue, options));
  views.push(view);
  const api = view.result;
  return {
    api,
    onValue,
    change: (part: Parameters<Api['change']>[0]) => act(() => api.current.change(part)),
    forget: () => {
      like = undefined;
    },
    page: (next: string) => {
      now = { ...now, value: next };
      view.rerender();
    },
    type: (text: string) => {
      let why: string | null = null;
      act(() => {
        why = api.current.type(text);
      });
      return why as string | null;
    },
  };
}

describe('what is being picked', () => {
  it('keeps the hue while chroma is nothing, though the page reports a grey that has none', () => {
    const view = picking('oklch(0.6 0.15 250)', 'oklch');
    view.change({ c: 0 });
    view.page('rgb(128, 128, 128)');
    view.change({ c: 0.15 });
    expect(view.onValue).toHaveBeenLastCalledWith('oklch(0.6 0.15 250)');
  });

  it('stays at the newest pick while the page’s values of earlier ones arrive', () => {
    const view = picking('#000000', 'hex');
    for (const l of [0.3, 0.4, 0.5]) view.change({ l });
    for (const [css] of view.onValue.mock.calls) {
      view.page(css);
      expect(view.api.current.color.l).toBe(0.5);
    }
  });

  it('knows its own pick in the notation a page reports it in', () => {
    const view = picking('rgb(0, 0, 0)', 'hex');
    view.change({ l: 0.3 });
    view.change({ l: 0.5694, c: 0.2 });
    view.page('rgb(46, 46, 46)');
    expect(view.api.current.color.c).toBe(0.2);
  });

  it('reads a value it never sent afresh, as an undo’s', () => {
    const view = picking('#000000', 'hex');
    view.change({ l: 0.5 });
    view.page('#ffffff');
    expect(view.api.current.color.l).toBeCloseTo(1, 3);
  });

  it('opens on black for what it can’t read, and on nothing at all sends an opaque colour', () => {
    expect(picking('rgb(1, 2, 3) rgb(4, 5, 6)', 'hex').api.current.color).toEqual({ l: 0, c: 0, h: 0, a: 1 });
    const view = picking('rgba(0, 0, 0, 0)', 'hex');
    expect(view.onValue).not.toHaveBeenCalled();
    view.change({ l: 1 });
    expect(view.onValue).toHaveBeenLastCalledWith('#ffffff');
  });

  it('writes in the format chosen, which alone changes nothing', () => {
    const view = picking('#1f6feb', 'hex');
    act(() => view.api.current.setFormat('oklch'));
    expect(view.onValue).not.toHaveBeenCalled();
    view.change({ a: 0.5 });
    expect(view.onValue).toHaveBeenLastCalledWith('oklch(0.5686 0.2023 259.67 / 0.5)');
  });

  it('keeps the chroma asked for while a narrower format shows less of it', () => {
    const view = picking('oklch(0.8 0.36 145)', 'hex');
    view.change({ h: 146 });
    expect(view.api.current.color.c).toBeCloseTo(0.36, 4);
  });

  it('takes a typed colour, and its format with it', () => {
    const view = picking('#000000', 'hex');
    expect(view.type('#f00')).toBeNull();
    expect(view.onValue).toHaveBeenLastCalledWith('#ff0000');
    expect(view.type('hsl(0, 100%, 50%)')).toBeNull();
    expect([view.api.current.format, view.onValue.mock.lastCall?.[0]]).toEqual(['hsl', 'hsl(0, 100%, 50%)']);
    expect(view.type('oklch(70% 0.1 20)')).toBeNull();
    expect(view.onValue).toHaveBeenLastCalledWith('oklch(70% 0.1 20)');
    expect(view.type('rebeccapurple')).toBeNull();
    expect([view.api.current.format, view.onValue.mock.lastCall?.[0]]).toEqual(['hex', '#663399']);
  });

  it('keeps the alpha it had for a colour typed with none, and takes the one a colour says', () => {
    const view = picking('rgba(0, 0, 0, 0.5)', 'hex');
    view.type('#1f6feb');
    expect(view.onValue).toHaveBeenLastCalledWith('#1f6feb80');
    view.type('rgb(31, 111, 235)');
    expect(view.onValue).toHaveBeenLastCalledWith('rgba(31, 111, 235, 0.5)');
    for (const [typed, a] of [
      ['#1f6febff', 1],
      ['rgba(31, 111, 235, 0.2)', 0.2],
      ['oklch(0.7 0.1 20 / 100%)', 1],
      ['hsl(0 100% 50% / 0.25)', 0.25],
    ] as const) {
      view.type(typed);
      expect(view.api.current.color.a).toBeCloseTo(a, 2);
    }
  });

  it('writes transparent with no alpha of the field’s put back on it', () => {
    const view = picking('#1f6feb', 'hex');
    expect(view.type('Transparent')).toBeNull();
    expect(view.onValue).toHaveBeenLastCalledWith('#00000000');
  });

  it('keeps the hue a grey was written with', () => {
    const view = picking('oklch(0.6 0 250)', 'oklch');
    view.change({ l: 0.7 });
    expect(view.onValue).toHaveBeenLastCalledWith('oklch(0.7 0 250)');
  });

  it('starts opaque for a colour typed over nothing at all', () => {
    const view = picking('rgba(0, 0, 0, 0)', 'hex');
    view.type('#1f6feb');
    expect(view.onValue).toHaveBeenLastCalledWith('#1f6feb');
  });

  it('writes as it opened though the text it came from is gone, as a token’s is once replaced', () => {
    const view = picking('oklch(0.72 0.11 75)', 'oklch', { like: 'oklch(72% 0.11 75)' });
    view.change({ h: 76 });
    view.forget();
    view.page('oklch(0.72 0.11 76)');
    view.change({ h: 77 });
    expect(view.onValue).toHaveBeenLastCalledWith('oklch(72% 0.11 77)');
  });

  it('refuses what is no colour', () => {
    const view = picking('#000000', 'hex');
    const nonsense = ['banana', 'var(--x)', 'currentcolor', ''];
    const notNumbers = ['rgb(a b c)', 'oklch(banana 1 2)', 'hsl(red 1% 2%)', 'color(display-p3)', 'color(srgb)'];
    const tooFew = ['rgb()', 'rgb(1 2)', 'oklch(0.5)', 'hsl(120)', 'rgb(1 2 3 4 5)', 'oklch(from #fff l c h)'];
    for (const text of [...nonsense, ...notNumbers, ...tooFew]) expect(view.type(text), text).toBe(NOT_A_COLOR);
    expect(view.onValue).not.toHaveBeenCalled();
  });

  it('keeps a fixed format, and no alpha, whatever is typed', () => {
    const view = picking('oklch(0.62 0.2 29)', 'oklch', { fixed: true });
    view.type('#ff000080');
    expect(view.api.current.format).toBe('oklch');
    expect(view.onValue).toHaveBeenLastCalledWith('oklch(0.628 0.2577 29.23)');
  });
});
