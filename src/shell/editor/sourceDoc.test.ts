import { readdirSync, readFileSync } from 'node:fs';
import { Fragment, type Node as PmNode } from '@tiptap/pm/model';
import { describe, expect, it, vi } from 'vitest';
import { cpuTime, NO_CLOCK_LIMIT } from '../../../scripts/cpuTime.ts';
import { parseDoc } from '../../shared/docs.ts';
import { parseMarkdown } from '../../shared/markdown.ts';
import { anyEnds, CORPUS, cr, crlf, mixedEnds } from './corpus.ts';
import { editorSchema } from './schema.ts';
import { meaning, type ReadDoc, readDoc, type Sources, sourcesOf, writeBlock, writeDoc } from './sourceDoc.ts';

// CPU-bound with nothing to wait for: the clock's limit would only fail it on a busy machine (see NO_CLOCK_LIMIT).
vi.setConfig({ testTimeout: NO_CLOCK_LIMIT });

const schema = editorSchema();

const FIXTURES = 'fixtures/published/canvas/docs';
const fixtures = Object.fromEntries(
  readdirSync(FIXTURES)
    .filter((f) => f.endsWith('.md'))
    .map((f) => [`fixture ${f}`, parseDoc(readFileSync(`${FIXTURES}/${f}`, 'utf8')).body]),
);
const ALL: Record<string, string> = { ...CORPUS, ...fixtures };

function read(body: string): ReadDoc {
  const r = readDoc(body, schema);
  if (!r) throw new Error('not read');
  return r;
}

const sourcesFor = (r: ReadDoc): Sources => sourcesOf(r.doc, r);
const none = (tail = ''): Sources => ({ byNode: new WeakMap(), byContent: new Map(), tail });
const kinds = (doc: PmNode) => doc.content.content.map((n) => n.type.name);
/** Every block written afresh, as if all had changed. */
const rewritten = (body: string): string => {
  const r = read(body);
  const out = writeDoc(r.doc, { ...none(r.tail), defs: r.defs });
  if (out === null) throw new Error('not written');
  return out;
};

describe('a document opened and written back unchanged', () => {
  for (const [name, body] of Object.entries(ALL)) {
    it(`is byte for byte the same: ${name}`, () => {
      const r = read(body);
      expect(writeDoc(r.doc, sourcesFor(r))).toBe(body);
    });

    it(`is byte for byte the same with Windows or old Mac line endings, and with some of them: ${name}`, () => {
      let seed = name.length;
      const draw = () => {
        seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff;
        return seed / 0x7fffffff;
      };
      for (const text of [crlf(body), mixedEnds(body, draw), cr(body), anyEnds(body, draw)]) {
        const r = read(text);
        expect(writeDoc(r.doc, sourcesFor(r))).toBe(text);
        expect(JSON.stringify(r.doc.toJSON())).not.toContain('\\r');
      }
    });
  }
});

describe('every block written afresh', () => {
  for (const [name, body] of Object.entries(ALL)) {
    it(`means the same: ${name}`, () => {
      const again = rewritten(body);
      const meanings = (doc: PmNode) => doc.content.content.map((n) => meaning(n));
      expect(meanings(read(again).doc)).toEqual(meanings(read(body).doc));
      // A short table row is written as wide as the head: the same table, with its empty cells drawn. An empty item
      // is written as nothing (`isBlank`).
      if (name !== 'shortRow' && name !== 'emptyItem') expect(parseMarkdown(again)).toEqual(parseMarkdown(body));
    });

    it(`is written the same the second time: ${name}`, () => {
      const again = rewritten(body);
      expect(rewritten(again)).toBe(again);
    });
  }
});

describe('emphasis that only closes with the shorter mark outermost', () => {
  it.each(['# He ~~*o.*~~*ne*', 'wi _**bol.**_**d** x', 'nd *[a <b>](https://e.com/x)*[ink](https://e.com/x)'])(
    'opens formatted, as the editor can write it again: %s',
    (md) => {
      const r = readDoc(md, schema);
      expect(r?.doc.child(0).type.name).not.toBe('mdKept');
      expect(writeBlock(r?.doc.child(0) as PmNode, { before: null, after: null })).toMatchObject({ fixes: [] });
    },
  );
});

describe('what the editor keeps as written', () => {
  const keptIn = (body: string) => kinds(read(body).doc).filter((k) => k === 'mdKept').length;

  it.each([
    ['html', 1],
    ['script', 2],
    ['footnotes', 1],
    ['references', 2],
    ['unsafeLink', 1],
    ['codeMeta', 1],
    ['mixedTasks', 1],
    ['orderedTasks', 1],
    ['relativeImage', 1],
  ])('%s: %i block(s)', (name, count) => {
    expect(keptIn(CORPUS[name] ?? '')).toBe(count);
  });

  it.each(
    Object.keys(CORPUS).filter(
      (n) =>
        ![
          'html',
          'script',
          'footnotes',
          'references',
          'unsafeLink',
          'titledLink',
          'codeMeta',
          'mixedTasks',
          'orderedTasks',
          'relativeImage',
        ].includes(n),
    ),
  )('formats everything in %s', (name) => {
    expect(keptIn(CORPUS[name] ?? '')).toBe(0);
  });

  it('holds an address GFM would link but the canvas shows as text (an email, `www.` alone) as that text', () => {
    const odd = ['mailto:a@b.co and xmpp:a@b.co\n', 'see https://auto[ there\n', 'and <https://auto[>\n'];
    for (const body of [CORPUS.autolinkEmail ?? '', CORPUS.wwwAlone ?? '', ...odd]) {
      const r = read(body);
      expect(kinds(r.doc), body).toEqual(['paragraph']);
      const shown = r.doc.textContent;
      expect(shown).toBe(body.trim().replace(/[<>]/g, ''));
      // Changed, it's written so it reads as that text again, and opens formatted.
      const out = writeDoc(replaced(r.doc, 0, paragraph(`${shown} more`)), sourcesFor(r)) ?? '';
      expect(out).not.toMatch(/\]\(mailto:|<mailto:/);
      expect(read(out).doc.toString()).toBe(paragraph(`${shown} more`).toString().replace(/^/, 'doc(').concat(')'));
    }
  });

  it('keeps the raw text of what it keeps, never a rendering of it', () => {
    const doc = read(CORPUS.script ?? '').doc;
    expect(doc.child(0).textContent).toBe('<script>alert(1)</script>');
  });
});

/** The document with block `i` replaced. The others are the same nodes, as they are after typing in the editor. */
const replaced = (doc: PmNode, i: number, node: PmNode) => doc.copy(doc.content.replaceChild(i, node));
const paragraph = (text: string) => schema.node('paragraph', null, text ? schema.text(text) : []);

describe('editing one block', () => {
  it('rewrites only that block and leaves every other byte as it was', () => {
    const body = `${CORPUS.footnotes}\n${CORPUS.html}\n* star\n* bullets\n\nLast __one__.\n`;
    const r = read(body);
    const last = r.doc.childCount - 1;
    const out = writeDoc(replaced(r.doc, last, paragraph('Changed *here*')), sourcesFor(r));
    expect(out).toBe(body.replace('Last __one__.', 'Changed \\*here\\*'));
  });

  it('keeps footnotes, definitions and raw HTML when the text around them changes', () => {
    const body = CORPUS.references ?? '';
    const r = read(body);
    const out = writeDoc(replaced(r.doc, 0, paragraph('New text.')), sourcesFor(r)) ?? '';
    expect(out).toContain('[ref]: https://example.com/ref');
    expect(out).toContain('[another]: https://example.com/another "Title"');
    expect(out.startsWith('New text.\n\n')).toBe(true);
  });

  it('finds a block that is the same again (after undo) by its content', () => {
    const body = 'Para *one*.\n\nPara two.\n';
    const r = read(body);
    const sources = sourcesFor(r);
    const again = schema.nodeFromJSON(r.doc.child(0).toJSON());
    expect(writeDoc(replaced(r.doc, 0, again), sources)).toBe(body);
  });

  it('writes a new list with a marker the lists beside it do not have, so they stay apart', () => {
    const body = '- a\n\n* c\n';
    const r = read(body);
    const list = read('- b\n').doc.child(0);
    const middle = r.doc.copy(Fragment.from([r.doc.child(0), list, r.doc.child(1)]));
    const out = writeDoc(middle, sourcesFor(r)) ?? '';
    expect(parseMarkdown(out).filter((b) => b.t === 'list')).toHaveLength(3);
  });

  it('drops an empty paragraph rather than writing blank lines', () => {
    const r = read('a\n');
    const doc = r.doc.copy(r.doc.content.addToEnd(paragraph('')));
    expect(writeDoc(doc, sourcesFor(r))).toBe('a\n');
  });

  it('puts a blank line before a kept block whose neighbour changed', () => {
    const body = '# Head\nPara right under\n';
    const r = read(body);
    const out = writeDoc(replaced(r.doc, 0, schema.node('heading', { level: 2 }, schema.text('New'))), sourcesFor(r));
    // Its own space when the block before it is still the one it followed; a blank line when that one changed.
    expect(out).toBe('## New\n\nPara right under\n');
    const out2 = writeDoc(r.doc.copy(r.doc.content.replaceChild(0, paragraph('Plain'))), sourcesFor(r)) ?? '';
    expect(parseMarkdown(out2)).toEqual(parseMarkdown('Plain\n\nPara right under\n'));
  });
});

describe('a text that is edited as Markdown instead', () => {
  it('was changed by bounding to be parsed', () => {
    expect(readDoc(`${'> '.repeat(12)}deep`, schema)).toBeNull();
  });

  it('could not be read in time', () => {
    const long = Array.from({ length: 400 }, (_, i) => `Paragraph ${i} with some words in it.`).join('\n\n');
    expect(readDoc(long, schema, 0)).toBeNull();
  });
});

describe('a long document', () => {
  const section = (i: number) =>
    `## Section ${i}\n\nSome **text** with a [link](https://example.com/${i}), and more words after it to fill a line or two of prose.\n\nAnother paragraph of ordinary words, long enough to make the document long without making it complicated at all.\n\n`;

  it('reads and writes back 200,000 characters of ordinary Markdown exactly', () => {
    let body = '';
    for (let i = 0; body.length < 199_000; i++) body += section(i);
    body = body.slice(0, body.lastIndexOf('## Section'));
    let r: ReturnType<typeof readDoc> = null;
    let written = '';
    // With no time limit on reading: a busy machine would spend it.
    const ms = cpuTime(() => {
      r = readDoc(body, schema, Number.POSITIVE_INFINITY);
      if (r) written = writeDoc(r.doc, sourcesFor(r));
    });
    expect(r).not.toBeNull();
    expect(written).toBe(body);
    expect(ms).toBeLessThan(8000);
  });

  it('is edited as Markdown when it has more parts than the reader draws', () => {
    const body = Array.from({ length: 4000 }, (_, i) => `- item ${i} with *a* **few** \`marks\``).join('\n');
    expect(readDoc(body, schema, 5000)).toBeNull();
  });
});
