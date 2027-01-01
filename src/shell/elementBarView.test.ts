// @vitest-environment happy-dom
import { act, createElement } from 'react';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { type ElementSnapshot, STYLE_PROPS, type StyleProp } from '../shared/protocol.ts';
import { ElementBar } from './ElementBar.tsx';
import { letGoOfButton } from './fieldFocus.ts';
import { rawCss } from './scaleCore.ts';
import type { ElementSelection } from './selection.ts';
import { render, type } from './testRender.ts';

const styles = Object.fromEntries(STYLE_PROPS.map((p) => [p, p === 'display' ? 'block' : '16px'])) as Record<
  StyleProp,
  string
>;
const el: ElementSnapshot = {
  id: 'e1',
  tag: 'h1',
  selector: 'h1',
  classes: 'title',
  text: 'Hello',
  html: '<h1>Hello</h1>',
  page: '/',
  styles: { ...styles, 'font-weight': '700', color: 'rgb(0, 0, 0)' },
  display: 'block',
  rect: { x: 100, y: 200, width: 100, height: 40 },
  ancestors: ['body'],
  overridden: [],
  similar: 1,
};
const sel: ElementSelection = { kind: 'element', frameId: 'f', el };

function bar(ask = true, screen = { x: 0, y: 0, width: 800, height: 700 }, stays = () => true) {
  const rest = document.createElement('div');
  rest.className = 'focus-rest';
  rest.tabIndex = -1;
  const stage = document.createElement('div');
  Object.defineProperties(stage, { clientWidth: { value: 1000 }, clientHeight: { value: 800 } });
  document.body.replaceChildren(rest, stage);
  const change = vi.fn();
  const showRight = vi.fn();
  const open = vi.fn();
  const none = () => new Set<string>();
  const edits = {
    scale: rawCss,
    scope: null,
    changedProps: none,
    offScaleProps: none,
    replacedProps: () => new Map<string, string>(),
    overriddenProps: () => new Map<string, string>(),
    change,
    changing: () => {},
    tokens: { rows: [], declaredOn: () => true, readAgain: () => {} },
  };
  const at = (y: number, scrolls = 0, of: ElementSelection = sel, height = 40) =>
    createElement(ElementBar, {
      // As the board keys it: another element is another bar.
      key: of.el.id,
      sel: of,
      stays,
      box: { x: 100, y, width: 100, height },
      view: { x: 0, y: 0, z: 1 },
      stage,
      screen,
      scrolls,
      edits: edits as never,
      panels: { showRight },
      ask: ask ? { open, button: { current: null } } : null,
    });
  const view = render(at(200));
  // A bar left up sets a timer of its own, which would go off with the window gone.
  onTestFinished(view.unmount);
  const find = (selector: string) => view.host.querySelector<HTMLElement>(selector);
  const button = (name: string) =>
    [...view.host.querySelectorAll('button')].find(
      (b) => b.getAttribute('aria-label') === name || b.textContent?.startsWith(name),
    ) as HTMLButtonElement;
  const draft = (label: string, value: string) => {
    const input = find(`input[aria-label="${label}"]`) as HTMLInputElement;
    act(() => input.focus());
    type(input, value);
  };
  return { view, at, find, button, change, open, rest, draft };
}

const press = (target: Element, key: string) =>
  act(() => {
    target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
  });

describe('the bar at an element', () => {
  it('is a group of the element’s fields, which takes no focus', () => {
    const { find, view } = bar();
    expect(find('[role="group"][aria-label="Quick controls"]')?.className).toBe('element-bar');
    expect([...view.host.querySelectorAll('.field')].map((f) => f.getAttribute('title')?.split(',')[0])).toEqual([
      'Size',
      'Weight',
      'Colour',
    ]);
    expect(document.activeElement).toBe(document.body);
  });

  it('changes the element through the edits', () => {
    const { find, change } = bar();
    press(find('input[aria-label="Font size"]') as Element, 'ArrowUp');
    expect(change).toHaveBeenCalledWith(sel, 'font-size', '17px', null);
  });

  it('asks where Claude can run, and has no Ask where it can’t', () => {
    const { button, open } = bar();
    act(() => button('Ask').click());
    expect(open).toHaveBeenCalled();
    expect(bar(false).button('Ask')).toBeUndefined();
  });

  it('keeps ⌫ on its buttons from the board', () => {
    const { button } = bar();
    const heard = vi.fn();
    window.addEventListener('keydown', heard);
    press(button('All controls'), 'Backspace');
    press(button('All controls'), 'h');
    window.removeEventListener('keydown', heard);
    expect(heard.mock.calls.map(([e]) => (e as KeyboardEvent).key)).toEqual(['h']);
  });

  it('keeps its presses from the board', () => {
    const { button } = bar();
    const heard = vi.fn();
    document.body.addEventListener('pointerdown', heard);
    act(() => {
      button('All controls').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    });
    document.body.removeEventListener('pointerdown', heard);
    expect(heard).not.toHaveBeenCalled();
  });

  it('is not there for an element scrolled out of its screen', () => {
    expect(bar(true, { x: 0, y: 0, width: 800, height: 150 }).find('.element-bar')).toBeNull();
    expect(bar(true, { x: 0, y: 0, width: 800, height: 220 }).find('.element-bar')).not.toBeNull();
  });

  it('keeps the focus on its button through a press on a bare part of it', () => {
    const { button, find } = bar();
    button('All controls').focus();
    letGoOfButton(find('.element-bar'), document.activeElement);
    expect(document.activeElement).toBe(button('All controls'));
    letGoOfButton(document.body, document.activeElement);
    expect(document.activeElement).toBe(document.body);
  });

  it('names a colour’s alpha with the bar’s word', () => {
    const { view } = bar();
    expect(view.host.querySelector('.color-alpha')?.getAttribute('aria-label')).toBe('Colour alpha');
  });

  it('discards what was being typed in a field on Esc', () => {
    const { find, change } = bar();
    const input = find('input[aria-label="Font size"]') as HTMLInputElement;
    input.focus();
    type(input, '40');
    press(input, 'Escape');
    act(() => input.blur());
    expect(input.value).toBe('16');
    expect(change).not.toHaveBeenCalled();
  });

  it('hands its focus on as it goes with its element scrolled out of view', () => {
    const { view, at, button, find, rest } = bar();
    button('All controls').focus();
    view.rerender(at(-500, 1));
    expect(find('.element-bar')).toBeNull();
    expect(document.activeElement).toBe(rest);
  });

  it('goes with a scroll while it is in use', () => {
    const { view, at, button, find } = bar();
    button('All controls').focus();
    const top = () => Number.parseFloat((find('.element-bar') as HTMLElement).style.top);
    const before = top();
    view.rerender(at(260, 1));
    expect(top()).toBe(before + 60);
    expect(document.activeElement).toBe(button('All controls'));
  });

  it('stays where it is while in use when the element moves by itself, its draft unapplied', () => {
    const { view, at, find, change } = bar();
    const input = find('input[aria-label="Font size"]') as HTMLInputElement;
    input.focus();
    type(input, '40');
    const top = () => (find('.element-bar') as HTMLElement).style.top;
    const before = top();
    view.rerender(at(260));
    expect(top()).toBe(before);
    view.rerender(at(-500));
    expect(top()).toBe(before);
    expect(document.activeElement).toBe(input);
    expect(input.value).toBe('40');
    expect(change).not.toHaveBeenCalled();
  });

  it('follows the element while nobody is in it', () => {
    const { view, at, find } = bar();
    const top = () => Number.parseFloat((find('.element-bar') as HTMLElement).style.top);
    const before = top();
    view.rerender(at(260));
    expect(top()).toBe(before + 60);
  });

  it('goes where it belongs once the focus has left it, its element being gone', () => {
    vi.useFakeTimers();
    const { view, at, button, find, rest } = bar();
    button('All controls').focus();
    view.rerender(at(-500));
    act(() => {
      button('Ask').focus();
      vi.runAllTimers();
    });
    expect(find('.element-bar')).not.toBeNull();
    act(() => rest.focus());
    act(() => {
      vi.runAllTimers();
    });
    vi.useRealTimers();
    expect(find('.element-bar')).toBeNull();
  });

  // What leaves with the bar is written once the change that takes it has been drawn.
  const drawn = () => act(async () => {});

  it('applies what was typed as it goes with its element scrolled out of view', async () => {
    const { view, at, find, change, draft, rest } = bar();
    draft('Font size', '40');
    view.rerender(at(-500, 1));
    await drawn();
    expect(change.mock.calls).toEqual([[sel, 'font-size', '40px', null]]);
    expect(find('.element-bar')).toBeNull();
    expect(document.activeElement).toBe(rest);
  });

  it('applies what was typed in Space where the board jumps the element away in one step', async () => {
    const { view, at, find, button, change, draft } = bar();
    act(() => button('Space').click());
    draft('Margin bottom', '40');
    view.rerender(at(-500, 1));
    await drawn();
    expect(change.mock.calls).toEqual([[sel, 'margin-bottom', '40px', null]]);
    expect(find('.element-bar')).toBeNull();
  });

  it('applies a typed alpha as it goes', async () => {
    const { view, at, change, draft } = bar();
    draft('Colour alpha', '50');
    view.rerender(at(-500, 1));
    await drawn();
    expect(change).toHaveBeenCalledTimes(1);
    expect(change.mock.calls[0]?.slice(0, 2)).toEqual([sel, 'color']);
  });

  it('applies what was typed to the element it was typed for, when another is picked', async () => {
    const { view, at, change, draft } = bar();
    draft('Font size', '40');
    view.rerender(at(200, 0, { ...sel, el: { ...el, id: 'e2' } }));
    await drawn();
    expect(change.mock.calls).toEqual([[sel, 'font-size', '40px', null]]);
  });

  it('drops what was typed where what it was typed for is gone', async () => {
    const { view, change, draft } = bar(true, undefined, () => false);
    draft('Font size', '40');
    view.unmount();
    await drawn();
    expect(change).not.toHaveBeenCalled();
  });

  it('says the whole of the space in its title, which a narrow button cuts short', () => {
    const { button } = bar();
    expect(button('Space').title).toBe('Space, padding: 16');
    expect(button('Space').textContent).toBe('Space 16');
  });

  it('takes no pointer for a double-click’s time where it came up inside its element', () => {
    vi.useFakeTimers();
    const { view, find } = bar(true, { x: 0, y: 0, width: 800, height: 2000 });
    const deaf = () => (find('.element-bar') as HTMLElement).style.pointerEvents;
    // Above its element it is nowhere the first click was.
    expect(deaf()).toBe('');
    view.unmount();

    const tall = bar(true, { x: 0, y: 0, width: 800, height: 2000 });
    tall.view.rerender(tall.at(20, 0, { ...sel, el: { ...el, id: 'e2' } }, 1500));
    const inside = () => (tall.find('.element-bar') as HTMLElement).style.pointerEvents;
    expect(inside()).toBe('none');
    act(() => {
      vi.runAllTimers();
    });
    expect(inside()).toBe('');
    vi.useRealTimers();
  });
});
