// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { ClickedButton } from './clickedButton.ts';

const page = () => {
  document.body.innerHTML = '<button id="a"><span id="in">A</span></button><button id="b">B</button><p id="p">x</p>';
  const get = (id: string) => document.getElementById(id) as HTMLElement;
  return { a: get('a'), inner: get('in'), b: get('b'), p: get('p') };
};

describe('ClickedButton', () => {
  it('remembers a button pressed with the pointer, by a press anywhere in it, while the focus stays on it', () => {
    const { a, inner } = page();
    const clicked = new ClickedButton();
    clicked.pressed(inner);
    clicked.focused(a);
    expect(clicked.is(a)).toBe(true);
  });

  it('forgets it once the focus goes elsewhere, so coming back with the keyboard is the keyboard’s', () => {
    const { a, b } = page();
    const clicked = new ClickedButton();
    clicked.pressed(a);
    clicked.focused(a);
    clicked.focused(b);
    clicked.focused(a);
    expect(clicked.is(a)).toBe(false);
  });

  it('remembers nothing for a press that is on no button', () => {
    const { a, p } = page();
    const clicked = new ClickedButton();
    clicked.pressed(a);
    clicked.pressed(p);
    expect(clicked.is(a)).toBe(false);
    expect(clicked.is(null)).toBe(false);
  });
});
