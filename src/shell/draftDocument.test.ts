// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { typedText, withContent } from './draftDocument.ts';

const SOURCE = `<!doctype html><html><head><title>t</title></head><body>
<main><h1 class="big">Plans</h1><p>Hello <b>you</b></p></main></body></html>`;

describe('withContent', () => {
  it('changes the one element, and keeps the rest of the page', () => {
    const out = withContent(SOURCE, [0, 0], 'Plans', 'Pricing') as string;
    expect(out.startsWith('<!doctype html>')).toBe(true);
    expect(out).toContain('<h1 class="big">Pricing</h1>');
    expect(out).toContain('<title>t</title>');
    expect(out).toContain('Hello <b>you</b>');
  });

  it('keeps inline markup it was given', () => {
    expect(withContent(SOURCE, [0, 1], 'Hello you', 'Hi <b>there</b>')).toContain('<p>Hi <b>there</b></p>');
  });

  it("takes nothing from the page's elements but their text: a preview isn't the file's", () => {
    const source = '<!doctype html><html><body><p>Hello <b class="k">you</b></p></body></html>';
    const live = 'Hi <b class="k" style="font-size: 26px !important" data-preview="1">you</b>';
    const out = withContent(source, [0], 'Hello you', live) as string;
    expect(out).toContain('<p>Hi <b class="k">you</b></p>');
    expect(out).not.toContain('26px');
    expect(out).not.toContain('data-preview');
  });

  it("leaves the element's own attributes as the file has them", () => {
    const source = '<!doctype html><html><body><h1 id="a" style="color: red">Plans</h1></body></html>';
    expect(withContent(source, [0], 'Plans', 'Pricing')).toContain('<h1 id="a" style="color: red">Pricing</h1>');
  });

  it('keeps a doctype with its public and system ids', () => {
    const doctype =
      '<!doctype html PUBLIC "-//W3C//DTD XHTML 1.0 Strict//EN" "http://www.w3.org/TR/xhtml1/strict.dtd">';
    const out = withContent(`${doctype}<html><body><h1>a</h1></body></html>`, [0], 'a', 'b') as string;
    expect(out.startsWith(doctype)).toBe(true);
  });

  it('keeps a doctype with only one id, and adds none to a page without', () => {
    const page = '<html><body><h1>a</h1></body></html>';
    const pub = withContent(`<!doctype html PUBLIC "-//W3C//DTD HTML 4.01//EN">${page}`, [0], 'a', 'b') as string;
    expect(pub.startsWith('<!doctype html PUBLIC "-//W3C//DTD HTML 4.01//EN">')).toBe(true);
    const sys = withContent(`<!doctype html SYSTEM "about:legacy-compat">${page}`, [0], 'a', 'b') as string;
    expect(sys.startsWith('<!doctype html SYSTEM "about:legacy-compat">')).toBe(true);
    expect(withContent(page, [0], 'a', 'b')).toMatch(/^<html>/);
  });

  // A comment between the doctype and <html> is in e2e/drafts.spec.ts: happy-dom's parser moves it, and browsers don't.
  it('keeps comments outside <html>, each where it was', () => {
    const source = '<!-- first --><!doctype html><html><body><h1>a</h1></body></html><!-- last -->';
    const out = withContent(source, [0], 'a', 'b') as string;
    expect(out.startsWith('<!-- first -->\n<!doctype html>\n<html>')).toBe(true);
    expect(out.trim().endsWith('</html>\n<!-- last -->')).toBe(true);
  });

  it('drops what the edit took out', () => {
    const source = '<!doctype html><html><body><p>one <b>two</b> three</p></body></html>';
    expect(withContent(source, [0], 'one two three', 'all new')).toContain('<p>all new</p>');
    expect(withContent(source, [0], 'one two three', 'one <b>two</b>')).toContain('<p>one <b>two</b></p>');
  });

  it("matches an element by its text, so the one that's left keeps its own attributes", () => {
    const source = '<!doctype html><html><body><p><a href="/1">one</a> <a href="/2">two</a></p></body></html>';
    const out = withContent(source, [0], 'one two', '<a href="/live">two</a>') as string;
    expect(out).toContain('<p><a href="/2">two</a></p>');
  });

  it('adds what the edit brought, without its attributes', () => {
    const source = '<!doctype html><html><body><p>one two</p></body></html>';
    expect(withContent(source, [0], 'one two', 'one<br style="color: red">two')).toContain('<p>one<br>two</p>');
    expect(withContent(source, [0], 'one two', 'one<i class="x">two<br></i>')).toContain('<p>one<i>two<br></i></p>');
  });

  it("reads a table cell's content as a table row's", () => {
    const source =
      '<!doctype html><html><body><table><tbody><tr><td class="c">a</td></tr></tbody></table></body></html>';
    const out = withContent(source, [0, 0, 0], 'a', '<td class="live">b</td>') as string;
    expect(out).toContain('<tr><td class="c">b</td></tr>');
  });

  it("refuses when the element isn't there or holds something else", () => {
    expect(withContent(SOURCE, [0, 5], 'Nothing like it', 'x')).toBeNull();
    expect(withContent(SOURCE, [0, 0], 'Something a script wrote', 'x')).toBeNull();
  });
});

describe('withContent in a file that changed', () => {
  it('finds the element where it moved, by the text it had', () => {
    const moved = '<!doctype html><html><body><h2>New</h2><main><p>Hello <b>you</b></p></main></body></html>';
    const out = withContent(moved, [0, 1], 'Hello you', 'Oh! Hello <b>you</b>') as string;
    expect(out).toContain('<p>Oh! Hello <b>you</b></p>');
    expect(out).toContain('<h2>New</h2>');
  });

  it('takes the innermost element that holds the text, not the ones around it', () => {
    const wrapped = '<!doctype html><html><body><div><section><p>Hi</p></section></div></body></html>';
    expect(withContent(wrapped, [5], 'Hi', 'Oh! Hi')).toContain('<p>Oh! Hi</p>');
  });

  it('gives up when two elements hold the text, or none does, rather than guess', () => {
    const twice = '<!doctype html><html><body><p>Hi</p><p>Hi</p></body></html>';
    expect(withContent(twice, [5], 'Hi', 'Oh! Hi')).toBeNull();
    expect(withContent(twice, [0], 'Something else', 'x')).toBeNull();
    expect(withContent(twice, [0], '', 'x')).toBeNull();
  });
});

describe('typedText', () => {
  it('is the text of what was typed, with no markup and no script run', () => {
    expect(typedText('Hi <b>there</b><br>friend')).toBe('Hi there\nfriend');
    expect(typedText('<img src=x onerror="window.ran = 1">a &amp; b')).toBe('a & b');
    expect((window as unknown as { ran?: number }).ran).toBeUndefined();
  });
});
