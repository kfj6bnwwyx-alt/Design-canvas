// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { OpenedSince, type PageWindow } from './openedSince.ts';

let opened: OpenedSince;
let shown: Set<Element>;
const win = window as unknown as PageWindow;
const later = () => new Promise((r) => setTimeout(r, 0));

beforeEach(() => {
  shown = new Set();
  document.body.innerHTML = `
    <main id="page"><p>text</p></main>
    <div id="menu" style="position: fixed; display: none"><a id="item">Item</a></div>
    <div id="pop" style="position: absolute; z-index: 5; display: none"></div>
    <div id="flow" style="position: absolute; display: none"></div>`;
  opened = new OpenedSince(win, (el) => shown.has(el));
  opened.arm();
});
afterEach(() => opened.stop());

const el = (id: string) => document.getElementById(id) as HTMLElement;
const open = (id: string) => {
  el(id).style.display = 'block';
  shown.add(el(id));
};

const ids = () => opened.candidates().map((c) => c.el.id);
const candidate = (id: string) => {
  const found = opened.candidates().find((c) => c.el.id === id);
  if (!found) throw new Error(`${id} is no candidate`);
  return found;
};

describe('what the page has opened lately', () => {
  it('is a box that changed and is showing, placed over the page or standing in it, the latest first', async () => {
    open('menu');
    open('pop');
    open('flow');
    await later();
    expect(ids()).toEqual(['flow', 'pop', 'menu']);
    expect(candidate('menu').placed).toBe(true);
    expect(candidate('flow').placed).toBe(false);
  });

  it('is the placed box around what changed in it', async () => {
    el('item').textContent = 'Other';
    el('menu').append(document.createElement('b'));
    shown.add(el('menu'));
    await later();
    expect(ids()).toEqual(['menu']);
  });

  it('is a menu shown by a class on the item that holds it', async () => {
    el('page').innerHTML = '<div id="nav"><button>Menu</button><ul id="sub"></ul></div>';
    await later();
    el('nav').className = 'open';
    shown.add(el('sub'));
    await later();
    expect(ids()).toContain('sub');
  });

  it('is nothing for a box that is not showing', async () => {
    el('pop').style.display = 'block';
    await later();
    expect(opened.candidates()).toEqual([]);
  });

  it('keeps the latest of a page that never stops changing', async () => {
    for (let i = 0; i < 300; i++) el('page').append(document.createElement('i'));
    open('menu');
    await later();
    expect(ids()).toEqual(['menu']);
  });

  it('has closed once hidden or taken out', async () => {
    open('menu');
    open('flow');
    await later();
    const menu = candidate('menu');
    const flow = candidate('flow');
    expect([opened.closed(menu), opened.closed(flow)]).toEqual([false, false]);
    shown.delete(menu.el);
    expect(opened.closed(menu)).toBe(true);
    menu.el.remove();
    flow.el.remove();
    expect([opened.closed(menu), opened.closed(flow)]).toEqual([true, true]);
  });

  it('has not closed when something in the page’s flow is only swapped for another', async () => {
    el('page').innerHTML = '<p id="price">1</p>';
    shown.add(el('price'));
    await later();
    const price = candidate('price');
    el('page').innerHTML = '<p id="price">2</p>';
    expect(opened.closed(price)).toBe(false);
  });

  it('notes nothing until it is armed', async () => {
    opened.stop();
    const idle = new OpenedSince(win, (e) => shown.has(e));
    open('menu');
    await later();
    expect(idle.candidates()).toEqual([]);
  });
});
