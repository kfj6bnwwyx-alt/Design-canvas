// @vitest-environment happy-dom
import { createElement, Fragment } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PanelFocus } from './PanelFocus.tsx';
import { render } from './testRender.ts';

interface Shown {
  claude: boolean;
  right: boolean;
  /** The interface is out of sight: no right panel and no corner buttons. */
  hidden?: boolean;
}

/** The panels and corner buttons as App draws them. */
function app({ claude, right, hidden }: Shown) {
  const h = createElement;
  return h(
    'div',
    { className: 'app' },
    h('aside', { className: 'claude-side', hidden: !claude }),
    !hidden && !claude && h('button', { type: 'button', className: 'panel-open is-claude' }),
    !hidden && !right && h('button', { type: 'button', className: 'panel-open panel-comments' }),
    !hidden && !right && h('button', { type: 'button', className: 'panel-open is-right' }),
    !hidden && h('aside', { className: 'panel', hidden: !right }, h('button', { type: 'button' }), h('input')),
    h(PanelFocus, { claude, right }),
  );
}

let view: ReturnType<typeof render>;
afterEach(() => view.unmount());

const find = (selector: string) => view.host.querySelector<HTMLElement>(selector) as HTMLElement;

/** Draws `before`, focuses, draws `after`, and says which of `keys` reach the board from where the focus is. */
function turn(before: Shown, focus: string, after: Shown) {
  view = render(createElement(Fragment, null, app(before)));
  find(focus).focus();
  view.rerender(createElement(Fragment, null, app(after)));
  const got = vi.fn();
  window.addEventListener('keydown', got);
  const at = document.activeElement as Element;
  for (const key of ['h', ' ', 'Backspace']) at.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
  window.removeEventListener('keydown', got);
  return { at, heard: got.mock.calls.map(([e]) => (e as KeyboardEvent).key) };
}

const open = { claude: true, right: true };
const hidden = { claude: false, right: false, hidden: true };

describe('the focus as the interface is hidden', () => {
  it('keeps only what deletes after a button or a tab', () => {
    const { at, heard } = turn(open, '.panel button', hidden);
    expect(at.className).toBe('focus-rest');
    expect(heard).toEqual(['h', ' ']);
  });

  it('keeps what is typed after a text field', () => {
    const { at, heard } = turn(open, 'input', hidden);
    expect(at.className).toBe('focus-rest');
    expect(heard).toEqual([]);
  });

  it('keeps what deletes after a corner button', () => {
    for (const focus of ['.panel-comments', '.panel-open.is-right']) {
      const { at, heard } = turn({ claude: true, right: false }, focus, hidden);
      expect(at.className).toBe('focus-rest');
      expect(heard).toEqual(['h', ' ']);
      view.unmount();
    }
    view = render(null);
  });
});

describe('a focused corner button that goes', () => {
  it('leaves the focus on the panel it opens, keeping what deletes', () => {
    for (const side of ['claude', 'right'] as const) {
      const { at, heard } = turn({ ...open, [side]: false }, `.panel-open.is-${side}`, open);
      expect(at.matches(side === 'claude' ? '.claude-side' : '.panel')).toBe(true);
      expect(heard).toEqual(['h', ' ']);
      view.unmount();
    }
    view = render(null);
  });

  it('hands on from the comments button, which goes as its panel opens', () => {
    const { at, heard } = turn({ claude: true, right: false }, '.panel-comments', open);
    expect(at.matches('.panel')).toBe(true);
    expect(heard).toEqual(['h', ' ']);
  });

  it('is left alone while it stays', () => {
    const { at } = turn({ claude: true, right: false }, '.panel-comments', { claude: false, right: false });
    expect(at.matches('.panel-comments')).toBe(true);
  });
});
