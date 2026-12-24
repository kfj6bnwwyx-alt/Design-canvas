// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { resolveAnchor } from './anchors.ts';
import { isShellOrigin } from './handshake.ts';
import type { Overlay } from './overlay.ts';
import { Overrides } from './overrides.ts';
import { Picker } from './picker.ts';
import { Previews } from './previews.ts';
import { ElementRegistry } from './registry.ts';
import { resolveSelector, snapshot } from './snapshot.ts';
import { pathTo, textElementAt } from './textEditor.ts';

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
    expect(reg.find('other-frame-1', { selector: 'h1.title' })).toBe(h1);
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

  it('gives each held preview its own deadline', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date', 'requestAnimationFrame'] });
    try {
      const detached: string[][] = [];
      const previews = new Previews(
        new ElementRegistry(),
        () => {},
        (ids) => detached.push(ids),
      );
      const at = (id: string, sel: string) =>
        ({
          type: 'set-style',
          id,
          selector: sel,
          text: id.toUpperCase(),
          prop: 'gap',
          value: '4px',
          media: null,
        }) as const;
      previews.set(at('a', 'h3.a'));
      document.body.innerHTML = '<h3 class="a">A</h3>';
      await vi.advanceTimersByTimeAsync(100); // a's element turns up and it applies
      await vi.advanceTimersByTimeAsync(8900);
      previews.set(at('b', 'h3.b')); // held at 9s
      await vi.advanceTimersByTimeAsync(1500); // 10.5s: a's old deadline has passed, b's hasn't
      expect(detached).toEqual([]);
      await vi.advanceTimersByTimeAsync(9000);
      expect(detached).toEqual([['b']]);
    } finally {
      vi.useRealTimers();
    }
  });

  it('keeps retrying a detached preview, and a reset clears its detached state', async () => {
    vi.useFakeTimers();
    const attached: string[] = [];
    try {
      const previews = new Previews(
        new ElementRegistry(),
        () => {},
        () => {},
        (id) => attached.push(id),
      );
      previews.set({
        type: 'set-style',
        id: 'm',
        selector: 'dialog.m',
        text: 'Hi',
        prop: 'gap',
        value: '4px',
        media: null,
      });
      previews.set({
        type: 'set-style',
        id: 'r',
        selector: 'dialog.r',
        text: 'Yo',
        prop: 'gap',
        value: '4px',
        media: null,
      });
      vi.advanceTimersByTime(10_001);
      previews.reset('r');
      expect(attached).toEqual(['r']);
    } finally {
      vi.useRealTimers();
    }
    // The modal opens later: the parked preview applies on its own.
    document.body.innerHTML = '<dialog class="m">Hi</dialog>';
    await new Promise((r) => setTimeout(r, 50));
    expect((document.querySelector('dialog') as HTMLElement).style.gap).toBe('4px');
    expect(attached).toEqual(['r', 'm']);
  });

  it('reports an edit detached when its element never turns up, and attached when it does', () => {
    vi.useFakeTimers();
    try {
      const detached: string[][] = [];
      const attached: string[] = [];
      const previews = new Previews(
        new ElementRegistry(),
        () => {},
        (ids) => detached.push(ids),
        (id) => attached.push(id),
      );
      const msg = {
        type: 'set-style',
        id: 'x',
        selector: 'h2.gone',
        text: 'Gone',
        prop: 'gap',
        value: '4px',
        media: null,
      } as const;
      previews.set(msg);
      vi.advanceTimersByTime(10_001);
      expect(detached).toEqual([['x']]);
      document.body.innerHTML = '<h2 class="gone">Gone</h2>';
      previews.set(msg);
      expect(attached).toEqual(['x']);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('Previews on a page that went to another address of its route by itself', () => {
  const title = (html: string) => ({ selector: 'h1.title', text: 'Order #1', html });
  const pad = { type: 'set-style', prop: 'padding-top', value: '20px', media: null } as const;
  const h1 = () => document.querySelector('h1') as HTMLElement;
  const moved = { ...pad, id: 'x', ...title('<h1 class="title">Order #1</h1>'), sibling: true, moved: true } as const;

  it("moves a preview onto the new address's element when the old one goes, its own elements included", async () => {
    document.body.innerHTML = '<h1 class="title">Order #1</h1>';
    const registry = new ElementRegistry();
    const previews = new Previews(registry, () => {});
    const id = registry.idOf(h1());
    previews.set({ ...moved, id });
    expect(h1().style.paddingTop).toBe('20px');
    document.body.innerHTML = '<h1 class="title">Order #2</h1>';
    await new Promise((r) => setTimeout(r, 50));
    expect(h1().style.paddingTop).toBe('20px');
    // It is known by the same id from now on, so a later change and a reset reach it.
    previews.set({ ...pad, id, ...title(''), value: '30px' });
    expect(h1().style.paddingTop).toBe('30px');
    previews.reset(id);
    expect(h1().style.paddingTop).toBe('');
  });

  it('reports it detached when the new address has none like it, for this address alone', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date', 'requestAnimationFrame'] });
    try {
      const told: string[] = [];
      document.body.innerHTML = '<h1 class="title">Order #1</h1>';
      const previews = new Previews(
        new ElementRegistry(),
        () => {},
        (ids) => told.push(`-${ids}`),
        (id) => told.push(`+${id}`),
      );
      previews.set(moved);
      document.body.innerHTML = '<p>Nothing here</p>';
      await vi.advanceTimersByTimeAsync(9000);
      expect(told).toEqual([]);
      await vi.advanceTimersByTimeAsync(1500);
      expect(told).toEqual(['-x']);
      previews.set(moved);
      expect(told).toEqual(['-x', '+x']);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('resolveAnchor: never the wrong element', () => {
  it('finds the edited button after its classes change, not a sibling with the old classes', () => {
    document.body.innerHTML =
      '<ul><li><button class="px-3 py-1">Edit</button></li><li><button class="px-4 py-1">Edit</button></li></ul>';
    const found = resolveAnchor({
      selector: 'ul > li:nth-of-type(2) > button.px-3.py-1',
      text: 'Edit',
      html: '<button class="px-3 py-1">Edit</button>',
    });
    expect(found?.el).toBe(document.querySelectorAll('button')[1]);
  });

  it('is detached rather than guessing between identical rows', () => {
    // Row 3's button was edited; row 1 was deleted, so only two identical rows are left.
    document.body.innerHTML =
      '<ul><li><button class="b">Edit</button></li><li><button class="b">Edit</button></li></ul>';
    expect(
      resolveAnchor({
        selector: 'ul > li:nth-of-type(3) > button.b',
        text: 'Edit',
        html: '<button class="b">Edit</button>',
      }),
    ).toBeNull();
  });

  it('is detached rather than picking a wrapper with the same text', () => {
    document.body.innerHTML = '<section><div><div>Save</div></div></section>';
    expect(resolveAnchor({ selector: 'main > div.save', text: 'Save', html: '<div>Save</div>' })).toBeNull();
  });
});

describe('resolveAnchor', () => {
  it('uses the selector while its text still matches', () => {
    document.body.innerHTML = '<p class="a">One</p><p class="b">Two</p>';
    expect(resolveAnchor({ selector: 'p.b', text: 'Two' })).toMatchObject({ how: 'exact' });
  });

  it('finds a moved element by its tag, classes and text', () => {
    // It used to be inside a section; a re-render moved it straight under main.
    document.body.innerHTML = '<main><aside></aside><div class="note">Saved</div></main>';
    const found = resolveAnchor({
      selector: 'main > section > div.note',
      text: 'Saved',
      html: '<div class="note">Saved</div>',
    });
    expect(found?.how).toBe('moved');
    expect(found?.el.textContent).toBe('Saved');
  });

  it('finds an element whose classes changed, by structure and text', () => {
    document.body.innerHTML = `
      <section class="card"><div class="card-header px-4 pt-4 pb-3">Recent orders</div></section>
      <section class="card"><div class="card-header px-4 py-3">Other</div></section>`;
    const found = resolveAnchor({
      selector: 'section.card:nth-of-type(1) > div.card-header.px-4.py-3',
      text: 'Recent orders',
      html: '<div class="card-header px-4 py-3">Recent orders</div>',
    });
    expect(found?.el.textContent).toBe('Recent orders');
  });

  it('is detached when nothing matches, and never guesses without text', () => {
    document.body.innerHTML = '<p class="a">One</p><div><span class="icon-new"></span></div>';
    expect(resolveAnchor({ selector: 'p.c', text: 'Three' })).toBeNull();
    expect(resolveAnchor({ selector: 'div > span.icon-old', text: '' })).toBeNull();
    // The selector finds an element whose text is now different: not the same element.
    expect(resolveAnchor({ selector: 'p.a', text: 'Uno' })).toBeNull();
  });
});

describe('isShellOrigin', () => {
  it("accepts only the canvas's port on this page's host", () => {
    expect(isShellOrigin('http://localhost:4400', 'localhost', '4400')).toBe(true);
    expect(isShellOrigin('http://localhost:4401', 'localhost', '4400')).toBe(false);
    expect(isShellOrigin('http://127.0.0.1:4400', 'localhost', '4400')).toBe(false);
    expect(isShellOrigin('https://evil.example:4400', 'localhost', '4400')).toBe(false);
    expect(isShellOrigin('null', 'localhost', '4400')).toBe(false);
  });
});

describe('text editing', () => {
  it('finds the nearest element with text of its own, and where it sits', () => {
    document.body.innerHTML =
      '<main><p id="p">Hi <b id="b"><i id="i"></i></b></p><div id="d"><img id="m"></div></main>';
    const at = (id: string) => document.getElementById(id);
    expect(textElementAt(at('i'))).toBe(at('p'));
    expect(textElementAt(at('m'))).toBeNull();
    expect(pathTo(at('d') as Element)).toEqual([0, 1]);
  });
});

describe('Picker', () => {
  it('tells a pick from the same selection measured again, so the board can tell a person from a resize', () => {
    document.body.innerHTML = '<main><button id="b">Buy</button></main>';
    const send = vi.fn();
    const picker = new Picker(
      send,
      () => 'inspect',
      new ElementRegistry(),
      {} as Overlay,
      () => [],
    );
    picker.select(document.getElementById('b'));
    picker.report();
    picker.selectParent();
    const selected = send.mock.calls.map(([m]) => m).filter((m) => m.type === 'selected');
    expect(selected.map((m) => [m.element.tag, m.again])).toEqual([
      ['button', undefined],
      ['button', true],
      ['main', undefined],
    ]);
  });
});
