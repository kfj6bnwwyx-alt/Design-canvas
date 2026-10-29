// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest';
import { Overrides } from './overrides.ts';
import { Previews } from './previews.ts';
import { ElementRegistry } from './registry.ts';
import { resolveLoosely, resolveSelector, snapshot } from './snapshot.ts';

const setViewport = (width: number) =>
  (
    globalThis as unknown as { happyDOM: { setViewport(v: { width: number; height: number }): void } }
  ).happyDOM.setViewport({ width, height: 800 });

beforeEach(() => {
  document.body.innerHTML = '';
  setViewport(1280);
});

describe('Overrides', () => {
  it('previews with !important and restores the exact original inline style', () => {
    document.body.innerHTML = '<div id="a" style="padding-top: 3px"></div>';
    const el = document.getElementById('a') as HTMLElement;
    const o = new Overrides();
    o.set(el, 'padding-top', '20px');
    expect(el.style.getPropertyValue('padding-top')).toBe('20px');
    expect(el.style.getPropertyPriority('padding-top')).toBe('important');
    o.reset(el);
    expect(el.getAttribute('style')).toBe('padding-top: 3px;');
  });

  it('removes the style attribute it added when nothing was there before', () => {
    document.body.innerHTML = '<p id="p">x</p>';
    const el = document.getElementById('p') as HTMLElement;
    const o = new Overrides();
    o.set(el, 'font-size', '18px');
    o.set(el, 'font-size', null);
    expect(el.hasAttribute('style')).toBe(false);
  });

  it('applies a breakpoint preview only while the frame matches, over the all-widths one', () => {
    document.body.innerHTML = '<p id="p">x</p>';
    const el = document.getElementById('p') as HTMLElement;
    const o = new Overrides();
    o.set(el, 'font-size', '16px');
    o.set(el, 'font-size', '24px', '(max-width: 767.98px)');
    expect(el.style.fontSize).toBe('16px');
    setViewport(390);
    o.refresh();
    expect(el.style.fontSize).toBe('24px');
    setViewport(1280);
    o.refresh();
    expect(el.style.fontSize).toBe('16px');
  });
});

describe('selectors', () => {
  it('finds the same element again from its snapshot selector', () => {
    document.body.innerHTML = '<main class="page"><ul><li>a</li><li class="x">b</li><li>c</li></ul></main>';
    const el = document.querySelectorAll('li')[2];
    expect(resolveSelector(snapshot(el, 'id', []).selector)).toBe(el);
  });

  it('pierces open shadow roots with >>>', () => {
    document.body.innerHTML = '<my-card id="card"></my-card>';
    const host = document.getElementById('card') as HTMLElement;
    host.attachShadow({ mode: 'open' }).innerHTML = '<div class="header">Title</div>';
    const inner = host.shadowRoot?.querySelector('.header') as Element;
    const { selector } = snapshot(inner, 'id', []);
    expect(selector).toContain(' >>> ');
    expect(resolveSelector(selector)).toBe(inner);
  });

  it('returns null for a selector that no longer matches or is invalid', () => {
    expect(resolveSelector('#gone')).toBeNull();
    expect(resolveSelector('div[')).toBeNull();
  });
});

describe('ElementRegistry', () => {
  it('finds a mirror by selector and remembers it', () => {
    document.body.innerHTML = '<h1 class="title">Hi</h1>';
    const reg = new ElementRegistry();
    const h1 = document.querySelector('h1');
    expect(reg.find('other-frame-1', 'h1.title')).toBe(h1);
    expect(reg.find('other-frame-1')).toBe(h1); // no selector needed the second time
    expect(reg.own('other-frame-1')).toBeNull();
  });
});

describe('Previews', () => {
  it('holds an edit until its element renders, then applies it', async () => {
    const changed: Element[] = [];
    const previews = new Previews(new ElementRegistry(), (el) => changed.push(el));
    previews.set({ type: 'set-style', id: 'x', selector: 'h1.late', prop: 'font-size', value: '30px', media: null });
    expect(changed).toEqual([]);
    document.body.innerHTML = '<h1 class="late">Late</h1>';
    await new Promise((r) => setTimeout(r, 0));
    const h1 = document.querySelector('h1') as HTMLElement;
    expect(h1.style.fontSize).toBe('30px');
    expect(changed).toEqual([h1]);
  });

  it('drops a held edit when it is reset first', async () => {
    const previews = new Previews(new ElementRegistry(), () => {});
    previews.set({ type: 'set-style', id: 'x', selector: 'h1', prop: 'font-size', value: '30px', media: null });
    previews.reset('x');
    document.body.innerHTML = '<h1>Late</h1>';
    await new Promise((r) => setTimeout(r, 0));
    expect((document.querySelector('h1') as HTMLElement).style.fontSize).toBe('');
  });
});

describe('resolveLoosely', () => {
  it('finds an element again after its classes changed, by structure and text', () => {
    document.body.innerHTML = `
      <section class="card"><div class="card-header px-4 pt-4 pb-3">Recent orders</div></section>
      <section class="card"><div class="card-header px-4 py-3">Other</div></section>`;
    const el = resolveLoosely('section.card:nth-of-type(1) > div.card-header.px-4.py-3', 'Recent orders');
    expect(el?.textContent).toBe('Recent orders');
  });

  it('prefers the exact selector, and gives up when the text no longer matches', () => {
    document.body.innerHTML = '<p class="a">One</p><p class="b">Two</p>';
    expect(resolveLoosely('p.b', 'Two')?.textContent).toBe('Two');
    expect(resolveLoosely('p.c', 'Three')).toBeNull();
    // No text to confirm a class-free match: only the exact selector counts.
    document.body.innerHTML = '<div><span class="icon-new"></span></div>';
    expect(resolveLoosely('div > span.icon-old', '')).toBeNull();
  });
});
