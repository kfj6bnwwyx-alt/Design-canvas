// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { BoxTelling, EVERY, scrolledTo } from './rectTelling.ts';

const box = (y: number, height = 20) => ({ x: 10, y, width: 50, height });

function told() {
  const telling = new BoxTelling();
  telling.told(box(100), '0', 0);
  return telling;
}

describe('BoxTelling', () => {
  it('is silent while the box is where it was told', () => {
    expect(told().ask(box(100), '0', 1000)).toBeNull();
  });

  it('tells a move after a scroll at once, as a scroll', () => {
    expect(told().ask(box(90), '10', 1)).toEqual({ scrolled: true });
  });

  it('tells a move with no scroll as that, and only so often', () => {
    const telling = told();
    expect(telling.ask(box(90), '0', EVERY)).toEqual({ scrolled: false });
    expect(telling.ask(box(80), '0', EVERY + 1)).toEqual({ wait: EVERY - 1 });
    // Asked again when the wait is over, the box it has by then.
    expect(telling.ask(box(70), '0', 2 * EVERY)).toEqual({ scrolled: false });
    expect(telling.ask(box(70), '0', 3 * EVERY)).toBeNull();
  });

  it('counts a scroll once, and not one that moved nothing', () => {
    const telling = told();
    expect(telling.ask(box(100), '10', 1000)).toBeNull();
    expect(telling.ask(box(90), '10', 2000)).toEqual({ scrolled: false });
    expect(telling.ask(box(80), '20', 2001)).toEqual({ scrolled: true });
    expect(telling.ask(box(70), '20', 3000)).toEqual({ scrolled: false });
  });
});

describe('scrolledTo', () => {
  const page = () => {
    document.body.innerHTML = '<div id="list"><p>one</p></div><div id="other"></div>';
    return (id: string) => document.querySelector(id) as HTMLElement;
  };

  it('changes as a box holding the element scrolls, and not as another does', () => {
    const find = page();
    const before = scrolledTo(find('p'));
    find('#other').scrollTop = 30;
    expect(scrolledTo(find('p'))).toBe(before);
    find('#list').scrollLeft = 30;
    expect(scrolledTo(find('p'))).not.toBe(before);
  });

  it('looks out of a shadow tree, and into the one a slot puts the element in', () => {
    const find = page();
    const root = find('#other').attachShadow({ mode: 'open' });
    root.innerHTML = '<em>in</em>';
    const inner = root.querySelector('em') as HTMLElement;
    const before = scrolledTo(inner);
    find('#other').scrollTop = 5;
    expect(scrolledTo(inner)).not.toBe(before);

    const host = find('#list');
    const paragraph = find('p');
    host.attachShadow({ mode: 'open' }).innerHTML = '<div><slot></slot></div>';
    const scroller = host.shadowRoot?.querySelector('div') as HTMLElement;
    const slot = scroller.querySelector('slot');
    // happy-dom doesn't say which slot an element is put in.
    Object.defineProperty(Object.getPrototypeOf(paragraph), 'assignedSlot', {
      configurable: true,
      get() {
        return this === paragraph ? slot : null;
      },
    });
    const slotted = scrolledTo(paragraph);
    scroller.scrollTop = 5;
    expect(scrolledTo(paragraph)).not.toBe(slotted);
  });
});
