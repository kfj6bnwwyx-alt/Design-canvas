// @vitest-environment happy-dom
import { beforeEach, expect, it, vi } from 'vitest';
import { meantToType, pressListKey, restAfterGone, restOn } from './panelFocus.ts';
import type { RightView } from './panels.ts';

beforeEach(() => {
  document.body.innerHTML = '<aside><input></aside><button type="button">Claude</button>';
});

/** The keys of `keys` that get past `at` to the board, which listens on the window. */
function heard(at: Element, ...keys: string[]): string[] {
  const got = vi.fn();
  window.addEventListener('keydown', got);
  for (const key of keys) at.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
  window.removeEventListener('keydown', got);
  return got.mock.calls.map(([e]) => (e as KeyboardEvent).key);
}

/** Whether a keydown with these gets to the board. */
function press(at: Element, init: KeyboardEventInit): boolean {
  const got = vi.fn();
  window.addEventListener('keydown', got);
  at.dispatchEvent(new KeyboardEvent('keydown', { ...init, bubbles: true }));
  window.removeEventListener('keydown', got);
  return got.mock.calls.length > 0;
}

const find = (selector: string) => document.querySelector<HTMLElement>(selector) as HTMLElement;

it('keeps what is typed on a section from the board, and lets Tab by', () => {
  const panel = find('aside');
  restOn(panel);
  expect(document.activeElement).toBe(panel);
  expect(heard(panel, 'h', 'Backspace', 'Tab')).toEqual(['Tab']);
});

it('leaves the keys of a field in the section alone', () => {
  restOn(find('aside'));
  expect(heard(find('input'), 'h')).toEqual(['h']);
});

it('lets go on Escape, which is still the board’s, and when the focus moves on', () => {
  const panel = find('aside');
  restOn(panel);
  expect(heard(panel, 'Escape')).toEqual(['Escape']);
  expect(document.activeElement).not.toBe(panel);
  expect(panel.hasAttribute('tabindex')).toBe(false);
  restOn(panel);
  find('input').focus();
  expect(panel.hasAttribute('tabindex')).toBe(false);
});

it('keeps only the keys that delete from the board on a button', () => {
  const button = find('button');
  restOn(button);
  expect(heard(button, 'Backspace', 'Delete', 'h', 'Escape')).toEqual(['h', 'Escape']);
  button.blur();
  expect(heard(button, 'Backspace')).toEqual(['Backspace']);
});

it('keeps only what deletes or types, so the ⌘ shortcuts and the arrows are the board’s', () => {
  const panel = find('aside');
  restOn(panel);
  expect(heard(panel, 'Enter', ' ', 'Delete', 'ArrowUp', 'F10')).toEqual(['ArrowUp', 'F10']);
  expect(press(panel, { key: 'd', metaKey: true })).toBe(true);
  expect(press(panel, { key: '=', ctrlKey: true })).toBe(true);
  expect(press(panel, { key: 'V', shiftKey: true })).toBe(false);
});

it('is marked while it rests, for a press on the board to let go of it', () => {
  const panel = find('aside');
  restOn(panel);
  expect(panel.hasAttribute('data-resting')).toBe(true);
  panel.blur();
  expect(panel.hasAttribute('data-resting')).toBe(false);
});

it('keeps only the keys that delete where no one was typing', () => {
  const panel = find('aside');
  restOn(panel, false);
  expect(heard(panel, 'Backspace', 'Delete', 'h')).toEqual(['h']);
  expect(panel.hasAttribute('data-resting')).toBe(true);
});

/** The panels as `O` sees them; turning them swaps what the panel holds, as the drawing would. */
function panels(view: RightView, right = true) {
  const toggleList = vi.fn(() => {
    find('aside').innerHTML =
      '<div class="panel-tabs"><button type="button" aria-selected="true">Tab</button></div>' +
      (view === 'controls' ? '<input class="outline-filter">' : '');
  });
  return { shown: { right }, view, toggleList };
}

const app = (inPanel: boolean) => {
  document.body.innerHTML = '<div class="app"><aside class="panel"><button type="button">x</button></aside></div>';
  if (inPanel) find('aside button').focus();
};

it('does nothing with the interface hidden, where it would turn panels that aren’t there', () => {
  app(false);
  const api = panels('controls');
  pressListKey(api, true);
  expect(api.toggleList).not.toHaveBeenCalled();
});

it('takes the focus to the filter as it goes into a list', () => {
  app(false);
  pressListKey(panels('controls'));
  expect(document.activeElement).toBe(find('.outline-filter'));
});

it('takes the focus to the controls tab as it leaves a list the focus was in', () => {
  app(true);
  pressListKey(panels('board'));
  expect(document.activeElement).toBe(find('[aria-selected="true"]'));
});

it('leaves the focus on the board where it was there', () => {
  app(false);
  const api = panels('layers');
  pressListKey(api);
  expect(api.toggleList).toHaveBeenCalledOnce();
  expect(document.activeElement).toBe(document.body);
});

it('takes what follows a lost focus for typing only where it can have been meant so', () => {
  const [button, field] = [find('button'), find('input')];
  // To a panel or a button: someone whose panel went may be about to type, someone whose button went wasn't.
  expect(meantToType(button, { nowhere: false, gone: true })).toBe(true);
  expect(meantToType(field, { nowhere: false, gone: false })).toBe(true);
  expect(meantToType(button, { nowhere: false, gone: false })).toBe(false);
  // With no panel left, only a text field was being typed in.
  expect(meantToType(button, { nowhere: true, gone: true })).toBe(false);
  expect(meantToType(field, { nowhere: true, gone: true })).toBe(true);
});

it('counts only a field that takes text once the interface is hidden: a checkbox or a radio takes none', () => {
  const nowhere = { nowhere: true, gone: true };
  for (const type of ['checkbox', 'radio', 'range', 'color', 'button']) {
    const box = document.createElement('input');
    box.type = type;
    expect(meantToType(box, nowhere), type).toBe(false);
  }
  expect(meantToType(document.createElement('select'), nowhere)).toBe(false);
  for (const type of ['text', 'search', 'number']) {
    const box = document.createElement('input');
    box.type = type;
    expect(meantToType(box, nowhere), type).toBe(true);
  }
  expect(meantToType(document.createElement('textarea'), nowhere)).toBe(true);
});

it('rests on the panel for a control that has gone from it, keeping only what deletes', () => {
  document.body.innerHTML =
    '<div class="app"><aside class="panel"></aside></div><button type="button" class="panel-open is-claude"></button>';
  const gone = document.createElement('aside');
  gone.className = 'panel';
  gone.innerHTML = '<button></button>';
  restAfterGone(gone.firstElementChild as Element);
  const panel = document.querySelector('.panel') as HTMLElement;
  expect(document.activeElement).toBe(panel);
  panel.blur();
  // Claude's panel is closed here, so its corner button stands for it.
  const corner = document.createElement('button');
  corner.className = 'panel-open is-claude';
  restAfterGone(corner);
  expect(document.activeElement).toBe(document.querySelector('.panel-open.is-claude'));
});
