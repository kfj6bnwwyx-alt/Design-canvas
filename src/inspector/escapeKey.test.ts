// @vitest-environment happy-dom
import { Window as HappyWindow } from 'happy-dom';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { InspectMode, InspectorMessage } from '../shared/protocol.ts';
import { hearEscape } from './escapeKey.ts';

let sent: InspectorMessage[] = [];
let mode: InspectMode = 'interact';
let stop: () => void = () => {};
const forged = new WeakSet<Event>();

const settled = () => new Promise((r) => setTimeout(r, 0));
const escaped = () => sent.filter((m) => m.type === 'escaped').length;

function press(on: Element = document.body, init: KeyboardEventInit = {}, made = false) {
  const e = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true, ...init });
  if (made) forged.add(e);
  on.dispatchEvent(e);
  return e;
}

beforeEach(() => {
  sent = [];
  mode = 'interact';
  document.body.innerHTML = '<main id="m"><input id="f"><div id="e" contenteditable="true"></div></main>';
  stop = hearEscape(
    (m) => sent.push(m),
    () => mode,
    window,
    (e) => !forged.has(e),
  );
});

afterEach(() => stop());

describe('Escape in a page', () => {
  it('is told with a menu button that is closed, or an accordion that is open', async () => {
    document.body.insertAdjacentHTML(
      'beforeend',
      '<button aria-haspopup="menu" aria-expanded="false"></button><button aria-expanded="true"></button><button aria-haspopup="false" aria-expanded="true"></button>',
    );
    press();
    await settled();
    expect(escaped()).toBe(1);
  });

  it('is told to the board in Interact, once the page’s own handlers have had it', async () => {
    press();
    await settled();
    expect(escaped()).toBe(1);
  });

  it('is not when the page used it', async () => {
    document.getElementById('m')?.addEventListener('keydown', (e) => e.preventDefault());
    press(document.getElementById('m') as Element);
    await settled();
    expect(escaped()).toBe(0);
  });

  it('is told though a part of the page stopped it going further', async () => {
    const m = document.getElementById('m') as Element;
    m.addEventListener('keydown', (e) => e.stopPropagation());
    press(m);
    await settled();
    expect(escaped()).toBe(1);
  });

  it('is not when typed into a field, or with a dialog, a modal or a popover open', async () => {
    press(document.getElementById('f') as Element);
    press(document.getElementById('e') as Element);
    await settled();
    expect(escaped()).toBe(0);
    for (const open of [
      '<dialog open></dialog>',
      '<div aria-modal="true"></div>',
      '<button aria-haspopup="menu" aria-expanded="true"></button>',
    ]) {
      document.body.insertAdjacentHTML('beforeend', open);
      press();
      await settled();
      expect(escaped(), open).toBe(0);
      document.body.lastElementChild?.remove();
    }
  });

  it('is told with a menu button left expanded after its menu closed, not while the menu shows', async () => {
    document.body.insertAdjacentHTML(
      'beforeend',
      '<button aria-haspopup="menu" aria-expanded="true" aria-controls="menu"></button><ul id="menu" hidden></ul>',
    );
    press();
    await settled();
    expect(escaped()).toBe(1);
    document.getElementById('menu')?.removeAttribute('hidden');
    press();
    await settled();
    expect(escaped()).toBe(1);
  });

  it('counts an expanded button whose popup is gone or hidden by style or by an ancestor as no layer', async () => {
    const button = '<button aria-haspopup="menu" aria-expanded="true" aria-controls="menu"></button>';
    const cases = [
      button,
      `${button}<ul id="menu" style="display:none"></ul>`,
      `${button}<div style="display:none"><ul id="menu"></ul></div>`,
      `${button}<ul id="menu" style="visibility:hidden"></ul>`,
    ];
    let told = 0;
    for (const html of cases) {
      document.body.innerHTML = `<main id="m"></main>${html}`;
      press();
      await settled();
      told += 1;
      expect(escaped(), html).toBe(told);
    }
  });

  it('keeps a menu that is showing in a shadow root, or one of several, and a button with no aria-controls', async () => {
    const host = document.createElement('div');
    host.attachShadow({ mode: 'open' }).innerHTML = '<ul id="menu"></ul>';
    document.body.append(host);
    document.body.insertAdjacentHTML(
      'beforeend',
      '<button aria-haspopup="menu" aria-expanded="true" aria-controls="menu"></button>',
    );
    press();
    await settled();
    expect(escaped()).toBe(0);
    document.body.innerHTML =
      '<button aria-haspopup="menu" aria-expanded="true" aria-controls="gone menu2"></button><ul id="menu2"></ul>';
    press();
    await settled();
    expect(escaped()).toBe(0);
    document.body.innerHTML = '<button aria-haspopup="menu" aria-expanded="true"></button>';
    press();
    await settled();
    expect(escaped()).toBe(0);
  });

  it('is not when a dialog, a modal or a menu showing is in an open shadow root, nested ones too', async () => {
    const component = (html: string, into: ParentNode = document.body): ShadowRoot => {
      const host = document.createElement('div');
      const root = host.attachShadow({ mode: 'open' });
      root.innerHTML = html;
      into.append(host);
      return root;
    };
    const menu = '<button aria-haspopup="menu" aria-expanded="true" aria-controls="menu"></button><ul id="menu"></ul>';
    const cases: Array<[string, () => unknown]> = [
      ['dialog', () => component('<dialog open></dialog>')],
      ['modal', () => component('<div aria-modal="true"></div>')],
      ['menu', () => component(menu)],
      ['nested dialog', () => component('<dialog open></dialog>', component('<p></p>'))],
      ['nested menu', () => component(menu, component('<p></p>'))],
    ];
    for (const [name, make] of cases) {
      document.body.innerHTML = '<main id="m"></main>';
      make();
      press();
      await settled();
      expect(escaped(), name).toBe(0);
    }
  });

  it('is told with a menu button left expanded in a shadow root after its menu closed', async () => {
    const host = document.createElement('div');
    host.attachShadow({ mode: 'open' }).innerHTML =
      '<button aria-haspopup="menu" aria-expanded="true" aria-controls="menu"></button><ul id="menu" hidden></ul>';
    document.body.append(host);
    press();
    await settled();
    expect(escaped()).toBe(1);
  });

  it('finds a menu in the document for a button in a shadow root', async () => {
    const button = '<button aria-haspopup="menu" aria-expanded="true" aria-controls="menu"></button>';
    const host = document.createElement('div');
    host.attachShadow({ mode: 'open' }).innerHTML = button;
    document.body.append(host);
    document.body.insertAdjacentHTML('beforeend', '<ul id="menu"></ul>');
    press();
    await settled();
    expect(escaped()).toBe(0);
    document.getElementById('menu')?.setAttribute('hidden', '');
    press();
    await settled();
    expect(escaped()).toBe(1);
  });

  it('is not when the page closed its dialog with it', async () => {
    document.body.insertAdjacentHTML('beforeend', '<dialog id="d" open></dialog>');
    window.addEventListener('keydown', () => document.getElementById('d')?.removeAttribute('open'), { once: true });
    press();
    await settled();
    expect(escaped()).toBe(0);
  });

  it('is not outside Interact (the board has its keys then), held down, made up by the page, or another key', async () => {
    mode = 'inspect';
    press();
    mode = 'interact';
    press(document.body, { repeat: true });
    press(document.body, {}, true);
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await settled();
    expect(escaped()).toBe(0);
  });
});

describe('Escape in a frame of the page’s own', () => {
  // happy-dom doesn't load frames (and says so in the log): each is a window of its own, set as the frame's, as a loaded one's is.
  type Nested = Window & typeof globalThis;
  const makeWin = () => new HappyWindow() as unknown as Nested;
  const addFrame = (into: Document = document, win: Nested = makeWin()) => {
    const frame = into.createElement('iframe');
    Object.defineProperty(frame, 'contentWindow', { get: () => win, configurable: true });
    (into.body ?? into.documentElement).append(frame);
    return { frame, win, doc: win.document as unknown as Document };
  };
  const fill = (doc: Document, html = '<input id="i"><p id="p"></p>') => {
    doc.body.innerHTML = html;
    return doc;
  };
  const pressIn = (el: Element) => {
    const win = el.ownerDocument.defaultView as Nested;
    const e = new win.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    el.dispatchEvent(e);
    return e;
  };
  // The frames' windows are not this one, so what's made there isn't `forged`: everything but a made-up key is trusted.
  beforeEach(() => {
    stop();
    stop = hearEscape(
      (m) => sent.push(m),
      () => mode,
      window,
      () => true,
    );
  });

  it('is told too, once the page’s handlers there have had it', async () => {
    const doc = fill(addFrame().doc);
    await settled();
    pressIn(doc.getElementById('p') as Element);
    await settled();
    expect(escaped()).toBe(1);
  });

  it('is told from a frame added after, and from a frame inside a frame', async () => {
    const outer = addFrame();
    await settled();
    const inner = addFrame(outer.doc);
    await settled();
    pressIn(fill(inner.doc).getElementById('p') as Element);
    await settled();
    expect(escaped()).toBe(1);
  });

  it('is not when the frame’s page used it, or typed into its field, or has a layer open there or in the page', async () => {
    const doc = fill(addFrame().doc);
    await settled();
    doc.getElementById('p')?.addEventListener('keydown', (e) => e.preventDefault());
    pressIn(doc.getElementById('p') as Element);
    pressIn(doc.getElementById('i') as Element);
    await settled();
    expect(escaped()).toBe(0);
    doc.body.insertAdjacentHTML('beforeend', '<dialog open></dialog>');
    pressIn(doc.body);
    await settled();
    expect(escaped()).toBe(0);
    doc.querySelector('dialog')?.remove();
    document.body.insertAdjacentHTML('beforeend', '<dialog open></dialog>');
    pressIn(doc.body);
    await settled();
    expect(escaped()).toBe(0);
  });

  it('is not outside Interact, or from a frame it can’t reach, or once stopped', async () => {
    const reached = fill(addFrame().doc);
    await settled();
    const other = addFrame();
    Object.defineProperty(other.frame, 'contentWindow', {
      get: () => {
        throw new DOMException('Blocked a frame', 'SecurityError');
      },
    });
    mode = 'inspect';
    pressIn(reached.body);
    mode = 'interact';
    stop();
    pressIn(reached.body);
    await settled();
    expect(escaped()).toBe(0);
  });
});

describe('Escape that closes a menu which marks nothing of itself', () => {
  /** A box the page placed over itself, shown by a click and hidden by Escape if it listens for it. */
  const aMenu = (closesOnEscape: boolean) => {
    document.body.insertAdjacentHTML('beforeend', '<div id="menu" style="position: fixed; display: none">menu</div>');
    const menu = document.getElementById('menu') as HTMLElement;
    if (closesOnEscape) {
      document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') menu.style.display = 'none';
      });
    }
    return menu;
  };
  /** There is no layout in happy-dom to hit-test: a box shows when it isn't `display: none`. */
  const listen = () => {
    stop();
    sent = [];
    stop = hearEscape(
      (m) => sent.push(m),
      () => mode,
      window,
      (e) => !forged.has(e),
      (el) => getComputedStyle(el).display !== 'none',
    );
  };
  const frames = () => new Promise((r) => setTimeout(r, 200));
  const click = () => document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
  const show = async (menu: HTMLElement) => {
    click();
    menu.style.display = 'block';
    await settled();
  };

  beforeEach(listen);

  it('is the page’s when the box closed on it: the screen is not let go of', async () => {
    await show(aMenu(true));
    press();
    await frames();
    expect(escaped()).toBe(0);
  });

  it('lets go, a frame later, when the box ignored it', async () => {
    await show(aMenu(false));
    press();
    await settled();
    expect(escaped()).toBe(0);
    await frames();
    expect(escaped()).toBe(1);
  });

  it('lets go at once when nothing was opened', async () => {
    click();
    press();
    await settled();
    expect(escaped()).toBe(1);
  });

  it('is the page’s when the menu stands in the page’s flow', async () => {
    const menu = aMenu(true);
    menu.style.position = 'static';
    await show(menu);
    press();
    await frames();
    expect(escaped()).toBe(0);
  });

  it('is the page’s when the menu opened under the pointer, before the press', async () => {
    const menu = aMenu(true);
    document.body.dispatchEvent(new PointerEvent('pointerover', { bubbles: true }));
    menu.style.display = 'block';
    await settled();
    click();
    press();
    await frames();
    expect(escaped()).toBe(0);
    // Closed now, so the next one lets go.
    press();
    await frames();
    expect(escaped()).toBe(1);
  });
});
