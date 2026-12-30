// @vitest-environment happy-dom
import { act, createElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { NewTokenForm } from './NewTokenForm.tsx';
import type { NewTokens } from './newTokenContext.ts';
import { render, type } from './testRender.ts';

const views: { unmount: () => void }[] = [];
afterEach(() => {
  for (const view of views.splice(0)) view.unmount();
});

function form(over: Partial<NewTokens['home']> & { color?: string; add?: NewTokens['add'] } = {}) {
  const { color, add, ...home } = over;
  const tokens: NewTokens = {
    add:
      add ??
      vi.fn(async (_name: string, _value: string, then?: () => void) => {
        then?.();
        return null;
      }),
    home: { rows: [], files: {}, ...home },
    taken: new Set(['--waiting']),
  };
  const [onAdded, onClose] = [vi.fn(), vi.fn()];
  const view = render(createElement(NewTokenForm, { color, tokens, onAdded, onClose }));
  views.push(view);
  const at = <T extends Element = HTMLElement>(selector: string) => view.host.querySelector<T>(selector) as T;
  const name = at<HTMLInputElement>('.new-token-name input');
  return {
    host: view.host,
    add: tokens.add,
    onAdded,
    onClose,
    name,
    value: () => at<HTMLInputElement>('.picker-text').value,
    reason: () => view.host.querySelector('.new-token-problem')?.textContent ?? null,
    note: () => view.host.querySelector('.new-token-note')?.textContent ?? null,
    submit: at<HTMLButtonElement>('.new-token-add'),
    press: (key: string, on: Element = name) =>
      act(async () => void on.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }))),
  };
}

describe('the form for a new colour token', () => {
  it('is a dialog with the focus in the name, at the end of the prefix', () => {
    const f = form({ tailwind: 4 });
    expect(f.host.querySelector('[role="dialog"]')?.getAttribute('aria-label')).toBe('New colour token');
    expect(document.activeElement).toBe(f.name);
    expect(f.name.value).toBe('--color-');
    expect([f.name.selectionStart, f.name.selectionEnd]).toEqual([8, 8]);
  });

  it('starts at its own colour, or the one given, in the project’s format', () => {
    expect(form().value()).toBe('oklch(0.6 0.15 250)');
    const hex: Partial<NewTokens['home']> = {
      rows: [{ name: '--a', value: '#112233', original: '#112233', group: 'colors', edited: false }],
    };
    expect(form(hex).value()).toMatch(/^#[\da-f]{6}$/);
    expect(form({ ...hex, color: 'rgb(255, 0, 0)' }).value()).toBe('#ff0000');
  });

  it('says where the colour it was made from can’t be read', () => {
    expect(form({ color: 'banana' }).note()).toBe(
      'The canvas can’t read banana, so this starts from a blue of its own.',
    );
    expect(form({ color: '#ff0000' }).note()).toBeNull();
  });

  it('scrolls itself into view where it sits in the panel', () => {
    const scrolled = vi.fn();
    const was = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = function (this: Element, how?: boolean | ScrollIntoViewOptions) {
      scrolled(this.className, how);
    };
    try {
      form();
      expect(scrolled).toHaveBeenCalledWith('new-token', { block: 'nearest' });
    } finally {
      Element.prototype.scrollIntoView = was;
    }
  });

  it('gives a reason once something is typed, and won’t add while there is one', () => {
    const f = form();
    expect(f.reason()).toBeNull();
    expect(f.submit.disabled).toBe(true);
    type(f.name, '--waiting');
    expect(f.reason()).toBe('There is already a token called --waiting.');
    expect(f.submit.disabled).toBe(true);
    type(f.name, 'clay dark');
    expect(f.reason()).toBeNull();
    expect(f.submit.disabled).toBe(false);
  });

  it('adds on Enter in the name, under the name as it is cleaned', async () => {
    const f = form();
    type(f.name, 'clay');
    await f.press('Enter');
    expect(f.add).toHaveBeenCalledExactlyOnceWith(
      '--clay',
      'oklch(0.6 0.15 250)',
      expect.any(Function),
      expect.any(Function),
    );
    expect(f.onAdded).toHaveBeenCalledExactlyOnceWith('--clay');
    expect(f.onClose).toHaveBeenCalledOnce();
  });

  it('stays open with the reason `add` gives', async () => {
    const f = form({ add: vi.fn(async () => 'There is already a token called --clay.') });
    type(f.name, 'clay');
    await f.press('Enter');
    expect(f.reason()).toBe('There is already a token called --clay.');
    expect(f.onAdded).not.toHaveBeenCalled();
    expect(f.onClose).not.toHaveBeenCalled();
  });

  it('closes on Esc and on Cancel, adding nothing', async () => {
    const f = form();
    await f.press('Escape');
    act(() => f.host.querySelector<HTMLElement>('.new-token-cancel')?.click());
    expect(f.onClose).toHaveBeenCalledTimes(2);
    expect(f.add).not.toHaveBeenCalled();
  });

  it('writes the colour in the format chosen', async () => {
    const f = form();
    const select = f.host.querySelector('select') as HTMLSelectElement;
    act(() => {
      select.value = 'hex';
      select.dispatchEvent(new Event('change', { bubbles: true }));
    });
    type(f.name, 'clay');
    await f.press('Enter');
    expect(f.add).toHaveBeenCalledWith(
      '--clay',
      expect.stringMatching(/^#[\da-f]{6}$/),
      expect.any(Function),
      expect.any(Function),
    );
  });

  it('says what a name or a setup means for classes', () => {
    const four = form({ tailwind: 4 });
    type(four.name, '--clay');
    expect(four.note()).toBe('Start it with --color- to get classes such as bg-clay.');
    expect(four.submit.disabled).toBe(false);
    type(four.name, '--color-clay');
    expect(four.note()).toBeNull();
    expect(form({ tailwind: 3 }).note()).toBe('Added to :root, not to your Tailwind config.');
    expect(form({ sass: true }).note()).toBe('Added to :root, not to your Sass variables.');
  });
});

describe('the form while the name is being looked up', () => {
  /** An `add` that answers when told to, as one waiting on the stylesheets does. */
  function slow() {
    let answer = () => {};
    const add = vi.fn(async (_n: string, _v: string, then?: () => void, wanted?: () => boolean) => {
      await new Promise<void>((done) => {
        answer = done;
      });
      if (wanted && !wanted()) return null;
      then?.();
      return null;
    });
    return { add, answer: () => act(async () => answer()) };
  }
  const tokens = (add: NewTokens['add']): NewTokens => ({ add, home: { rows: [], files: {} }, taken: new Set() });

  function open(add: NewTokens['add'], onAdded: (name: string) => void) {
    const onClose = vi.fn();
    const view = render(createElement(NewTokenForm, { tokens: tokens(add), onAdded, onClose }));
    views.push(view);
    const name = view.host.querySelector('.new-token-name input') as HTMLInputElement;
    const button = view.host.querySelector('.new-token-add') as HTMLButtonElement;
    type(name, 'clay');
    return { view, onClose, button, click: () => act(async () => void button.click()) };
  }

  it('takes no second Add', async () => {
    const s = slow();
    const f = open(s.add, vi.fn());
    await f.click();
    expect(f.button.disabled).toBe(true);
    await f.click();
    await s.answer();
    expect(s.add).toHaveBeenCalledOnce();
  });

  it('gives the token to what it was asked for from, whatever is picked by the time it answers', async () => {
    const s = slow();
    const [first, later] = [vi.fn(), vi.fn()];
    const f = open(s.add, first);
    await f.click();
    f.view.rerender(createElement(NewTokenForm, { tokens: tokens(s.add), onAdded: later, onClose: f.onClose }));
    await s.answer();
    expect(first).toHaveBeenCalledExactlyOnceWith('--clay');
    expect(later).not.toHaveBeenCalled();
  });

  it('adds nothing once it has been closed', async () => {
    const s = slow();
    const onAdded = vi.fn();
    const f = open(s.add, onAdded);
    await f.click();
    f.view.rerender(null);
    await s.answer();
    expect(onAdded).not.toHaveBeenCalled();
    expect(f.onClose).not.toHaveBeenCalled();
  });
});

describe('a new token that points at another', () => {
  const rows = [
    { name: '--clay', value: '#cd6f49', original: '#cd6f49', group: 'colors' as const, edited: false },
    { name: '--gap', value: '4px', original: '4px', group: 'sizes' as const, edited: false },
  ];

  function pointing() {
    const f = form({ rows });
    act(() => f.host.querySelector<HTMLInputElement>('input[value="token"]')?.click());
    type(f.name, '--action');
    const target = f.host.querySelector('.new-token-target input') as HTMLInputElement;
    return { ...f, target };
  }

  it('takes the colour out and records a reference', async () => {
    const f = pointing();
    expect(f.host.querySelector('.picker-text')).toBeNull();
    expect(f.submit.disabled).toBe(true);
    type(f.target, '--clay');
    await act(async () => void f.submit.click());
    expect(f.add).toHaveBeenCalledWith('--action', 'var(--clay)', expect.any(Function), expect.any(Function));
  });

  it('refuses what isn’t a colour token’s name', () => {
    const f = pointing();
    const says = (typed: string) => {
      type(f.target, typed);
      expect(f.submit.disabled).toBe(true);
      return f.reason();
    };
    expect(says('red')).toBe('Type a token’s name, as --name.');
    expect(says('--nothing')).toBe('No token is called --nothing.');
    expect(says('--gap')).toBe('--gap isn’t a colour.');
  });
});
