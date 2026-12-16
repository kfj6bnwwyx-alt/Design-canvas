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

describe('what the page opened since the last press or key', () => {
  it('is a fixed or z-indexed box that changed and is showing', async () => {
    opened.reset();
    open('menu');
    open('pop');
    await later();
    expect(opened.candidates().map((e) => e.id)).toEqual(['menu', 'pop']);
  });

  it('is the box around what changed in it, not the thing itself', async () => {
    opened.reset();
    el('item').textContent = 'Other';
    el('menu').append(document.createElement('b'));
    shown.add(el('menu'));
    await later();
    expect(opened.candidates()).toEqual([el('menu')]);
  });

  it('is nothing for a box that is not showing, or not placed over the page, or that changed before the press', async () => {
    open('menu');
    await later();
    opened.reset();
    el('flow').style.display = 'block';
    shown.add(el('flow'));
    el('pop').style.display = 'block';
    await later();
    // `pop` is placed but nothing says it is showing; `flow` is absolute with no z-index of its own; `menu` came before.
    expect(opened.candidates()).toEqual([]);
  });

  it('is nothing once too much has changed to know', async () => {
    opened.reset();
    for (let i = 0; i < 300; i++) el('page').append(document.createElement('i'));
    open('menu');
    await later();
    expect(opened.candidates()).toEqual([]);
  });

  it('tells a box that is still showing from one that has gone or is hidden', async () => {
    opened.reset();
    open('menu');
    await later();
    const [menu] = opened.candidates();
    expect(opened.stillShowing(menu)).toBe(true);
    shown.delete(menu);
    expect(opened.stillShowing(menu)).toBe(false);
    shown.add(menu);
    menu.remove();
    expect(opened.stillShowing(menu)).toBe(false);
  });

  it('notes nothing until it is armed', async () => {
    opened.stop();
    const idle = new OpenedSince(win, (e) => shown.has(e));
    open('menu');
    await later();
    expect(idle.candidates()).toEqual([]);
  });
});
