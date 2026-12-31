// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { collect } from './capture.ts';
import { leaveOut } from './pagePrivate.ts';
import { serializePage } from './pageSerialize.ts';
import { pageTitle } from './privateEchoes.ts';
import { snapshot } from './snapshot.ts';
import { privateBlock, SAID } from './testPrivateBlock.ts';

// What is marked private, wherever the canvas copies a page out: one block that says a name everywhere it can.

const written = () => {
  const out = serializePage(document);
  if ('tooMany' in out) throw new Error('too many');
  return out.html;
};
/** The piece of the text around the first thing said, so a failure shows what got out. */
const leak = (text: string): string | null => {
  const at = SAID.exec(text)?.index;
  return at === undefined ? null : text.slice(Math.max(0, at - 60), at + 40);
};
const $ = (selector: string) => document.querySelector(selector) as Element;

beforeEach(() => {
  document.head.innerHTML = '<title>Shop</title>';
  document.body.innerHTML = '';
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 100, 40));
});
afterEach(() => {
  leaveOut([]);
  vi.restoreAllMocks();
});

describe('a last-seen snapshot', () => {
  it.each([
    ['its own mark', '<section data-canvas-private>', []],
    ['a recorder’s mark', '<section class="card ph-no-capture">', []],
    ['a selector of the project', '<section class="card who">', ['.who']],
  ] as const)('says nothing of a block with %s, in any attribute or child', (_, open, project) => {
    leaveOut(project);
    document.body.innerHTML = privateBlock(open);
    expect(leak(written())).toBeNull();
  });

  it('says nothing of the marked element’s own attributes', () => {
    document.body.innerHTML =
      '<a data-private="Jane" id="jane" class="card" href="/jane" title="Jane" data-user="jane" style="--n:Jane">x</a>';
    expect(leak(written())).toBeNull();
  });

  it('says nothing of a block in a shadow root, nor of a marked host’s root', () => {
    document.body.innerHTML = '<x-a></x-a><x-b data-canvas-private></x-b>';
    $('x-a').attachShadow({ mode: 'open' }).innerHTML = privateBlock();
    $('x-b').attachShadow({ mode: 'open' }).innerHTML = privateBlock('<section>');
    expect(leak(written())).toBeNull();
  });
});

describe('a picture’s map of its elements', () => {
  it('says nothing of a marked block, and has one box for it', () => {
    document.body.innerHTML = `<main>${privateBlock()}<p>Open</p></main>`;
    const { elements } = collect(400, 400);
    expect(leak(JSON.stringify(elements))).toBeNull();
    expect(elements.map((e) => e.tag)).toEqual(['body', 'main', 'section', 'p']);
  });
});

describe('an element as the board, a comment and an edit are given it', () => {
  it.each(['h2', 'a', 'img', 'input', 'p', 'select', 'section', 'main', 'textarea'])('says nothing for %s', (tag) => {
    document.body.innerHTML = `<main>${privateBlock()}</main>`;
    // `likeness` has the classes as they are, to find what is like it by: it stays between the page and the board.
    const { likeness: _, ...said } = snapshot($(tag), 'e1', [], true);
    expect(leak(JSON.stringify(said))).toBeNull();
  });
});

describe('what is outside a mark and says what is in it', () => {
  it('is out of an element’s markup: ids of marked elements, a field’s value again, a signed address', () => {
    document.body.innerHTML = `<main><h2 id="jane-id" data-private>x</h2><p id="open">y</p>
      <a href="#jane-id" aria-labelledby="open jane-id" aria-describedby="jane-id">Up</a>
      <a class="far" href="#open">Up</a>
      <input type="email" value="" data-initial="jane">
      <img src="/img/ok.png?X-Amz-Signature=T0K3N&token=T0K3N&w=4" srcset="/a.png?sig=T0K3N 1x, /b.png?sig=T0K3N&w=2 2x"
        style="background:url(/c.png?token=T0K3N)"></main>`;
    ($('input') as HTMLInputElement).value = 'jane';
    for (const tag of ['a', 'input', 'img', 'main']) expect(leak(snapshot($(tag), 'e1', []).html), tag).toBeNull();
    expect(snapshot($('a'), 'e1', []).html).toBe('<a aria-labelledby="open">Up</a>');
    expect(snapshot($('.far'), 'e1', []).html).toBe('<a class="far" href="#open">Up</a>');
    expect(snapshot($('img'), 'e1', []).html).toContain('src="/img/ok.png?X-Amz-Signature=&amp;token=&amp;w=4"');
  });

  it('is out of the page’s title, as the board and Claude are told it', () => {
    document.title = 'Account of Jane Okafor';
    document.body.innerHTML = '<b data-private>Jane Okafor</b>';
    expect(pageTitle()).toBe('Account of ████ ██████');
    document.body.innerHTML = '<b>Jane Okafor</b>';
    expect(pageTitle()).toBe('Account of Jane Okafor');
  });
});
