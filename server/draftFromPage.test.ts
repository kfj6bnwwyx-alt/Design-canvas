import { describe, expect, it } from 'vitest';
import { SCROLL_MARK } from '../src/shared/snapshots.ts';
import { swapElement } from './draftFromPage.ts';
import { findAll, parseSelector } from './selectorMatch.ts';

const page = `<!doctype html><html><head><title>T</title><style>.card{color:red}</style></head><body>
<header id="top"><h1 class="title">Home</h1></header>
<main class="list"><div class="card a">One</div><div class="card b">Two</div><div class="card c">Three</div></main>
<table><tbody><tr class="row"><td>x</td></tr></tbody></table>
<div id="${SCROLL_MARK}" style="position:absolute"></div>
</body></html>`;

const html = (r: ReturnType<typeof swapElement>) => ('html' in r ? r.html : r.error);

describe('swapElement', () => {
  it('replaces the one element a selector names, and keeps the rest of the page as it was', () => {
    const out = html(swapElement(page, { selector: 'h1.title', elementHtml: '<h1 class="title big">Welcome</h1>' }));
    expect(out).toContain('<h1 class="title big">Welcome</h1>');
    expect(out).not.toContain('>Home<');
    expect(out).toContain('<div class="card a">One</div>');
    expect(out).toContain('.card{color:red}');
  });

  it('finds an element by the selector the canvas gives, with nth-of-type and parents', () => {
    const out = html(
      swapElement(page, { selector: 'main.list > div.card:nth-of-type(2)', elementHtml: '<section>New</section>' }),
    );
    expect(out).toContain('<div class="card a">One</div><section>New</section><div class="card c">Three</div>');
    expect(html(swapElement(page, { selector: '#top > h1', elementHtml: '<h2>x</h2>' }))).toContain('<h2>x</h2>');
    expect(html(swapElement(page, { selector: 'header h1.title', elementHtml: '<h2>y</h2>' }))).toContain('<h2>y</h2>');
  });

  it('takes more than one element in its place, and reads it where it goes', () => {
    const rows = html(swapElement(page, { selector: 'tr.row', elementHtml: '<tr><td>a</td></tr><tr><td>b</td></tr>' }));
    expect(rows).toContain('<tr><td>a</td></tr><tr><td>b</td></tr>');
    expect(html(swapElement(page, { selector: 'h1.title', elementHtml: '' }))).not.toContain('Home');
  });

  it('adds css in a style of its own, and leaves out where the page was scrolled to', () => {
    const out = html(swapElement(page, { selector: 'h1.title', elementHtml: '<h1>x</h1>', css: '.x{color:blue}' }));
    expect(out).toContain('<style>.x{color:blue}</style>');
    expect(out).not.toContain(SCROLL_MARK);
  });

  it('refuses a selector that matches nothing, or several, with what to do about it', () => {
    const none = swapElement(page, { selector: 'h2.nope', elementHtml: '<p>x</p>' });
    expect('error' in none && none.error).toContain('matches nothing');
    expect('error' in none && none.error).toContain('whole page as html');
    const many = swapElement(page, { selector: 'div.card', elementHtml: '<p>x</p>' });
    expect('error' in many && many.error).toContain('matches 3 elements');
  });

  it('refuses a selector it cannot read, and css that would end its own style', () => {
    for (const selector of ['', 'div[x]', 'a:hover', 'a + b', 'h1 >>> p', '*', `${'a '.repeat(600)}`]) {
      expect('error' in swapElement(page, { selector, elementHtml: '<p>x</p>' })).toBe(true);
    }
    const css = swapElement(page, { selector: 'h1.title', elementHtml: '<p>x</p>', css: 'a{}</style><b>' });
    expect('error' in css).toBe(true);
  });

  it('keeps a script in the swapped element as text for the server to disarm when it serves it, not run', () => {
    // Nothing runs from a draft: it is served with its scripts taken out (draftHtml.ts). Here it is only markup.
    const out = html(swapElement(page, { selector: 'h1.title', elementHtml: '<h1>x</h1><script>1</script>' }));
    expect(out).toContain('<script>1</script>');
  });
});

describe('parseSelector and findAll', () => {
  it('reads tag, id, classes and nth-of-type, joined by > or a space', () => {
    const parsed = parseSelector('div.a.b > p:nth-of-type(2) span');
    expect('parts' in parsed && parsed.parts).toHaveLength(3);
    expect('parts' in parsed && parsed.parts[1]).toMatchObject({ tag: 'p', nth: 2, child: true });
    expect('parts' in parsed && parsed.parts[2]).toMatchObject({ tag: 'span', child: false });
  });

  it('tells > from a space: a child is not just something inside', () => {
    const doc = swapDoc('<main><div><p class="x">a</p></div></main>');
    const child = parseSelector('main > p.x');
    const inside = parseSelector('main p.x');
    expect('parts' in child && findAll(doc, child.parts)).toHaveLength(0);
    expect('parts' in inside && findAll(doc, inside.parts)).toHaveLength(1);
  });
});

import { parse } from 'parse5';

function swapDoc(body: string) {
  return parse(`<!doctype html><html><body>${body}</body></html>`);
}

it('leaves out where the page’s elements were written, since the draft’s are written in the draft', () => {
  const marked = page.replace('<main', '<main data-canvas-source="src/List.tsx:4:7"');
  expect(html(swapElement(marked, { selector: 'h1.title', elementHtml: '<h1>x</h1>' }))).not.toContain('List.tsx');
});
