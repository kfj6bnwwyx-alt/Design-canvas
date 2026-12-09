// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { tabStops, tabTarget } from './focusTrap.ts';

const stops = () => {
  document.body.innerHTML =
    '<button id="out">Out</button><div><button id="a">A</button><p contenteditable="true" id="b"><em id="in">x</em></p><button id="c">C</button></div>';
  const get = (id: string) => document.getElementById(id) as HTMLElement;
  return {
    out: get('out'),
    a: get('a'),
    b: get('b'),
    inner: get('in'),
    c: get('c'),
    all: [get('a'), get('b'), get('c')],
  };
};

describe('tabTarget', () => {
  it('goes round from the last stop to the first, and back with Shift', () => {
    const s = stops();
    expect(tabTarget(s.all, s.c, false)).toBe(s.a);
    expect(tabTarget(s.all, s.a, true)).toBe(s.c);
  });

  it('leaves the browser to move between stops', () => {
    const s = stops();
    expect(tabTarget(s.all, s.a, false)).toBeNull();
    expect(tabTarget(s.all, s.inner, false)).toBeNull();
    expect(tabTarget(s.all, s.c, true)).toBeNull();
  });

  it('brings the focus in from outside, or from the dialog itself', () => {
    const s = stops();
    expect(tabTarget(s.all, s.out, false)).toBe(s.a);
    expect(tabTarget(s.all, document.body, true)).toBe(s.c);
  });

  it('has nowhere to go with no stops', () => {
    expect(tabTarget([], document.body, false)).toBeNull();
  });
});

describe('tabStops', () => {
  it('takes text being edited as one stop, whatever links and buttons are in it', () => {
    document.body.innerHTML =
      '<div id="d"><button id="a">A</button><div contenteditable="true" id="ed"><a href="https://x.test">x</a><button>Show image</button></div></div>';
    const root = document.getElementById('d') as HTMLElement;
    for (const el of root.querySelectorAll<HTMLElement>('*')) el.getClientRects = () => [{}] as unknown as DOMRectList;
    const stops = tabStops(root);
    expect(stops.map((s) => s.id)).toEqual(['a', 'ed']);
    // From the link in the text, the last stop is the editor: Tab goes round to the first.
    expect(tabTarget(stops, root.querySelector('a'), false)).toBe(stops[0]);
  });
});
