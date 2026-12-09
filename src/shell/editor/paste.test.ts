// @vitest-environment happy-dom
import { Fragment, DOMParser as PmDOMParser, Slice } from '@tiptap/pm/model';
import { describe, expect, it } from 'vitest';
import { cleanPastedHtml, markdownSlice, pastesAsMarkdown, sliceMarkdown } from './paste.ts';
import { editorSchema } from './schema.ts';
import { freshMarkdown } from './sourceDoc.ts';

const schema = editorSchema();

describe('pasted HTML', () => {
  it('loses everything that runs or loads, and every attribute the schema does not read', () => {
    const html = cleanPastedHtml(
      '<p onclick="x()">Hi <a href="https://example.com/" onmouseover="y()">there</a></p>' +
        '<script>alert(1)</script><style>p{background:url(https://evil.example/)}</style>' +
        '<iframe srcdoc="<p>evil</p>"></iframe><object data="x"></object><svg onload="z()"></svg>' +
        '<img src="https://example.com/i.png" onerror="w()" alt="pic">',
    );
    expect(html).not.toMatch(/script|style>|iframe|object|svg|onclick|onmouseover|onerror|evil/i);
    expect(html).toContain('<a href="https://example.com/">there</a>');
    expect(html).toContain('<img src="https://example.com/i.png" alt="pic">');
  });
});

/** Pasted HTML as the editor reads it, once cleaned. */
function pasted(html: string) {
  const host = document.createElement('div');
  host.innerHTML = cleanPastedHtml(html);
  return PmDOMParser.fromSchema(schema).parse(host);
}

describe('a pasted table', () => {
  it('has a cell for each column a spanning cell covered, so nothing is lost when it is written', () => {
    const doc = pasted('<table><tr><td colspan="2">wide</td></tr><tr><td>a</td><td>b</td></tr></table>');
    const table = doc.firstChild;
    expect(table?.type.name).toBe('table');
    expect(table?.child(0).childCount).toBe(2);
    const md = table ? freshMarkdown(table, { before: null, after: null }) : null;
    expect(md).toContain('wide');
    expect(md).toContain('b');
  });

  it('has a cell for each row a spanning cell covered', () => {
    const doc = pasted('<table><tr><td rowspan="2">tall</td><td>x</td></tr><tr><td>y</td></tr></table>');
    const rows = doc.firstChild;
    expect(rows?.child(1).childCount).toBe(2);
    expect(rows?.child(1).child(1).textContent).toBe('y');
  });
});

describe('a pasted numbered list', () => {
  it('starts no higher than a Markdown list can', () => {
    const list = pasted('<ol start="1234567890"><li>a</li></ol>').firstChild;
    expect(list?.attrs.start).toBe(999_999_999);
    expect(pasted('<ol start="-3"><li>a</li></ol>').firstChild?.attrs.start).toBe(0);
  });
});

describe('pasted Markdown', () => {
  it('is read as Markdown when there is no HTML, or only a code editor’s', () => {
    expect(pastesAsMarkdown('# Title\n\n- a', '')).toBe(true);
    expect(pastesAsMarkdown('some **bold** text', '')).toBe(true);
    expect(pastesAsMarkdown('- a', '<div style="white-space: pre"><span>- a</span></div>')).toBe(true);
    expect(pastesAsMarkdown('- a', '<ul><li>a</li></ul>')).toBe(false);
    expect(pastesAsMarkdown('just words', '')).toBe(false);
    expect(pastesAsMarkdown('', '')).toBe(false);
  });

  it('becomes formatted blocks, open at the ends so one line joins the paragraph it lands in', () => {
    const slice = markdownSlice('**bold** and [a link](https://example.com/)', schema);
    expect(slice?.openStart).toBe(1);
    expect(slice?.content.firstChild?.type.name).toBe('paragraph');
    const marks = slice?.content.firstChild?.firstChild?.marks.map((m) => m.type.name);
    expect(marks).toEqual(['bold']);
  });

  it('keeps no unsafe link, and its raw HTML as text', () => {
    const slice = markdownSlice('[x](javascript:alert(1)) <b>hi</b>', schema);
    const para = slice?.content.firstChild;
    expect(para?.textContent).toBe('x <b>hi</b>');
    let linked = false;
    para?.forEach((n) => {
      linked ||= n.marks.some((m) => m.type.name === 'link');
    });
    expect(linked).toBe(false);
  });

  it('makes a list with tasks and items into a checklist rather than refusing it', () => {
    const slice = markdownSlice('- [ ] task\n- item', schema);
    expect(slice?.content.firstChild?.type.name).toBe('taskList');
  });
});

describe('copied text', () => {
  it('is Markdown', () => {
    const para = schema.node('paragraph', null, [schema.text('bold', [schema.marks.bold!.create()])]);
    expect(sliceMarkdown(new Slice(Fragment.from(para), 0, 0), schema)).toBe('**bold**');
    expect(sliceMarkdown(new Slice(Fragment.from(schema.text('a*b')), 0, 0), schema)).toBe('a\\*b');
  });
});
