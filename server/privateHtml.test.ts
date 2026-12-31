import { parse, serialize } from 'parse5';
import { describe, expect, it } from 'vitest';
import { leavesOutPrivate, maskTree, quietElement, quietHtml } from './privateHtml.ts';

const page = (body: string) => `<!doctype html><html><head></head><body>${body}</body></html>`;

describe('a snapshot is checked for what it leaves out', () => {
  it('is taken when what is marked was masked, attributes and text', () => {
    const quiet =
      '<div class="card" data-canvas-masked style="width:10px!important"><b>████</b><img width="4"></div><p id="x">Open</p>';
    expect(leavesOutPrivate(page(quiet), [])).toBe(true);
    expect(leavesOutPrivate(page('<p id="x">Open</p>'), ['.who'])).toBe(true);
  });

  it.each([
    ['a word', '<div data-canvas-masked><b>Jane</b></div>'],
    ['an attribute', '<div data-canvas-masked><b data-user="jane">████</b></div>'],
    ['an attribute of its own', '<div data-canvas-masked id="jane">████</div>'],
    ['a style with more than layout', '<div data-canvas-masked style="--n:Jane">████</div>'],
    ['a stylesheet', '<div data-canvas-masked><style>.a::after{content:"Jane"}</style></div>'],
    ['a shadow root', '<x-a data-canvas-masked><template shadowrootmode="open"><p>Jane</p></template></x-a>'],
    ['a mark that was not masked', '<div class="ph-no-capture">Jane</div>'],
    ['what the project names, not masked', '<div class="card"><p class="who">Jane</p></div>'],
  ])('is refused with %s left in', (_, body) => {
    expect(leavesOutPrivate(page(body), ['.card > .who', '[data-odd]'])).toBe(false);
  });

  it('is taken with the canvas’s own nodes in a page that is marked whole', () => {
    const own = '<div id="canvas-last-seen" style="top:4px"></div><style data-canvas-masked-style>[a]{}</style>';
    const all = `<!doctype html><html data-canvas-masked><head><meta charset="utf-8"><style>a{color:red}</style></head><body>${own}</body></html>`;
    expect(leavesOutPrivate(all, [])).toBe(true);
  });
});

it('takes what is marked, and what the project names, out of a page, and counts it', () => {
  const doc = parse(
    page(
      '<main id="m"><p class="who" title="Jane">Jane</p><div data-private="Jane"><!-- Jane --><svg><path d="M1"/></svg>' +
        '<i data-private>Jane</i></div><a href="/x">Open</a></main>',
    ),
  );
  expect(maskTree(doc, ['.who'])).toBe(2);
  const out = serialize(doc);
  expect(out).not.toMatch(/Jane|M1/);
  expect(out).toContain('<main id="m">');
  expect(out).toContain('<a href="/x">Open</a>');
  expect(leavesOutPrivate(out, ['.who'])).toBe(true);
});

describe('an element recorded before its page marked it', () => {
  it('is given with nothing it says', () => {
    const el = { text: 'Jane Doe', html: '<p class="a" data-private title="Jane">Jane <b>Doe</b></p>', page: '/' };
    expect(quietElement(el)).toEqual({
      page: '/',
      text: '████ ███',
      html: '<p class="a" data-canvas-masked="">████ <b>███</b></p>',
    });
  });

  it('says what is around a mark in it, and not what is typed', () => {
    const el = { text: 'Name: Jane', html: '<p>Name: <b data-private>Jane</b></p>' };
    expect(quietElement(el).text).toBe('Name: ████');
    expect(quietElement({ text: 'Dear Jane', html: '<textarea rows="2">Dear Jane</textarea>' })).toEqual({
      text: '',
      html: '<textarea rows="2"></textarea>',
    });
    expect(quietHtml('<input name="q" value="jane">')).toBe('<input name="q" value="">');
    expect(quietHtml('<a href="/r?token=abc">x</a>')).toBe('<a href="/r?token=">x</a>');
  });

  it('comes back as it was where there is nothing to leave out', () => {
    const el = { text: 'Buy', html: '<button class=\'b\' id="x">Buy</butt…' };
    expect(quietElement(el)).toBe(el);
  });
});
