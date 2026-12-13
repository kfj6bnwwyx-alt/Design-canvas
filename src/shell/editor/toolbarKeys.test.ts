// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';
import { rovingTarget, rovingToolbar } from './toolbarKeys.ts';

describe('rovingTarget', () => {
  it('moves along the buttons and wraps round', () => {
    expect(rovingTarget('ArrowRight', 3, 0)).toBe(1);
    expect(rovingTarget('ArrowRight', 3, 2)).toBe(0);
    expect(rovingTarget('ArrowLeft', 3, 0)).toBe(2);
    expect(rovingTarget('Home', 3, 2)).toBe(0);
    expect(rovingTarget('End', 3, 0)).toBe(2);
  });
  it('leaves other keys and an empty toolbar alone', () => {
    expect(rovingTarget('a', 3, 0)).toBeNull();
    expect(rovingTarget('Tab', 3, 0)).toBeNull();
    expect(rovingTarget('ArrowRight', 0, 0)).toBeNull();
  });
});

describe('rovingToolbar', () => {
  let undo: (() => void) | undefined;
  afterEach(() => {
    undo?.();
    document.body.replaceChildren();
  });

  const build = (labels: string[]) => {
    const toolbar = document.createElement('div');
    for (const label of labels) {
      const b = document.createElement('button');
      b.textContent = label;
      // happy-dom has no layout: a button counts as shown.
      b.getClientRects = () => [{}] as unknown as DOMRectList;
      toolbar.append(b);
    }
    document.body.append(toolbar);
    return toolbar;
  };
  const stops = (toolbar: HTMLElement) => [...toolbar.querySelectorAll('button')].map((b) => b.tabIndex);

  it('makes the toolbar one Tab stop, on the button last used', () => {
    const toolbar = build(['B', 'I', 'H']);
    undo = rovingToolbar(toolbar);
    expect(stops(toolbar)).toEqual([0, -1, -1]);
    const [, italic] = toolbar.querySelectorAll('button');
    italic.focus();
    expect(stops(toolbar)).toEqual([-1, 0, -1]);
  });

  it('moves focus with the arrow keys', () => {
    const toolbar = build(['B', 'I', 'H']);
    undo = rovingToolbar(toolbar);
    const [bold, italic, heading] = toolbar.querySelectorAll('button');
    bold.focus();
    bold.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
    expect(document.activeElement).toBe(italic);
    italic.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true, cancelable: true }));
    expect(document.activeElement).toBe(heading);
    // A chord with a modifier is the page's own.
    heading.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', metaKey: true, bubbles: true }));
    expect(document.activeElement).toBe(heading);
  });
});
