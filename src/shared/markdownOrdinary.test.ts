import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fromMarkdown } from 'mdast-util-from-markdown';
import { gfmFromMarkdown } from 'mdast-util-gfm';
import { gfm } from 'micromark-extension-gfm';
import { describe, expect, it, vi } from 'vitest';
import { NO_CLOCK_LIMIT } from '../../scripts/cpuTime.ts';
import { MAX_DOC } from './docs.ts';
import { blocksOfTree, boundMarkdown, parseMarkdown } from './markdown.ts';
import { seeded } from './seeded.ts';

// In a file of its own, beside markdown.test.ts: it takes seconds, and test files run side by side.

const upTo = (unit: (i: number) => string, size: number) => {
  let text = '';
  for (let i = 0; text.length < size; i++) text += unit(i);
  return text.slice(0, text.lastIndexOf('\n\n', size) + 1);
};

/** A project file as far as a document may go: the whole of it, or up to the last blank line within MAX_DOC. */
const withinLimit = (text: string): string =>
  text.length <= MAX_DOC ? text : text.slice(0, text.lastIndexOf('\n\n', MAX_DOC) + 1);

/** Ordinary documents, the project's own and made ones up to MAX_DOC, which must parse as the parser alone reads them. */
function ordinary(): [string, string][] {
  const root = join(__dirname, '../..');
  const fixtures = join(root, 'fixtures/published/canvas/docs');
  const files = [
    ...['README.md', 'SPEC.md', 'CLAUDE.md', 'docs/gaps.md'].map((f) => join(root, f)),
    ...readdirSync(fixtures)
      .filter((f) => f.endsWith('.md'))
      .map((f) => join(fixtures, f)),
  ];
  const section = (i: number) =>
    `## ${i}\n\nA paragraph about part ${i}, on two lines\nthat carries on here.\n\n- a ${i}\n- b\n  - c\n- d\n\n`;
  const lazy = (i: number) => `> A quote ${i} with *emphasis*\ncarried on lazily, without its marker,\n> and back.\n\n`;
  const change = (i: number) =>
    `## 1.${i}.0\n\n- Fixed \`parse()\` when [the file](https://x.test/${i}) is empty (#${i}).\n- Added **bold** options, see _notes_.\n  - Nested detail ${i}.\n\n`;
  const links = (i: number) =>
    `See [docs](https://x.test/a/${i}), [more](https://x.test/b), \`code ${i}\`, \`x.y()\` and <https://x.test/${i}>.\n\n`;
  const prose = 'Well, it’s (mostly) done: the “first” part; the second — maybe? Yes! #3, 50% & $4 / 2 = 2.';
  return [
    ...files.map((f): [string, string] => [f, withinLimit(readFileSync(f, 'utf8'))]),
    ['sections, 53 KB', upTo(section, 53_000)],
    ['sections, 200 KB', upTo(section, MAX_DOC)],
    ['sections, CRLF', upTo(section, MAX_DOC - 30_000).replace(/\n/g, '\r\n')],
    ['sections, CR', upTo(section, MAX_DOC).replace(/\n/g, '\r')],
    ['lazy quotes, 40 KB', upTo(lazy, 40_000)],
    ['changelog, 150 KB', upTo(change, 150_000)],
    ['2,000 short sections', Array.from({ length: 2000 }, (_, i) => `# Part ${i}\n\nShort text ${i}.\n`).join('\n')],
    ['links and code, 200 KB', upTo(links, MAX_DOC)],
    ['punctuated prose', Array.from({ length: 300 }, (_, i) => `${prose} ${i}`).join('\n')],
    // What reaches from one part of a document to another.
    [
      'definitions and footnotes far from their use',
      `See [the guide][Guide], [it] and a note[^n].\n\n${upTo(section, 30_000)}[guide]: https://x.test/g\n[It]: https://x.test/i\n\n[^n]: The note.\n`,
    ],
    [
      'a long fenced block with blank lines',
      `Intro\n\n\`\`\`md\n${upTo((i) => `Line ${i}\n\n- not a list ${i}\n\n`, 20_000)}\`\`\`\n\nAfter.\n`,
    ],
    ['a long HTML comment', `Intro\n\n<!--\n${upTo((i) => `Line ${i}\n\n`, 20_000)}-->\n\nAfter.\n`],
    [
      'definitions in a quote and a list, and labels that fold',
      `See [inq], [inl], [Straße], [two   words] and a note[^q].\n\n${upTo(section, 30_000)}> [inq]: https://x.test/q\n\n- [inl]: https://x.test/l\n\n[STRASSE]: https://x.test/s\n[Two\nWords]: https://x.test/w\n\n> [^q]: A note in a quote.\n\n${upTo(section, 10_000)}Again [inq], [inl], [straße], [TWO WORDS].\n`,
    ],
    ['a long loose list', upTo((i) => `- Item ${i}\n\n  More about item ${i}.\n\n`, 30_000)],
    ['a long numbered list', upTo((i) => `${i + 1}. Step ${i}\n\n`, 30_000)],
  ];
}

// Synchronous and CPU-bound: the clock's limit would only fail it on a busy machine (see NO_CLOCK_LIMIT).
vi.setConfig({ testTimeout: NO_CLOCK_LIMIT });

describe('bounding hostile Markdown: ordinary documents', () => {
  it('parses ordinary documents, large ones too, to the same tree as the parser alone', () => {
    for (const [name, text] of ordinary()) {
      expect(text.length, name).toBeLessThanOrEqual(MAX_DOC);
      // Line ends are read as \n, whichever were written.
      const plain = fromMarkdown(text.replace(/\r\n?/g, '\n'), {
        extensions: [gfm()],
        mdastExtensions: [gfmFromMarkdown()],
      });
      // With no time limit: this is about the tree, and a busy machine would spend a large one's budget.
      expect(parseMarkdown(text, Number.POSITIVE_INFINITY), name).toEqual(blocksOfTree(plain));
    }
    // About 10 s on a quiet machine, and several times that beside other work.
  });

  it('parses short texts, which skip the block pass, to the same tree as the parser alone', () => {
    const random = seeded(0x9e3779b9);
    const pieces = ['>', '-', '*', '_', '~', '[', ']', '`', '<', '|', '#', '1.', ' ', '\n', '\n\n', 'a', 'b c', '```'];
    const more = ['    ', '\\', '[x]: y', '[^n]', '[^n]: z', '---', '| a | b |\n| - | - |', '<!--', '- [ ] ', '**b**'];
    const all = [...pieces, ...more];
    let checked = 0;
    for (let n = 0; n < 3000; n++) {
      const text = Array.from({ length: 1 + Math.floor(random() * 24) }, () => all[Math.floor(random() * all.length)])
        .join('')
        .slice(0, 120);
      // Only what bounding leaves alone is the parser's to read as it is: the rest has markers past the cap.
      if (boundMarkdown(text) !== text) continue;
      const plain = fromMarkdown(text, { extensions: [gfm()], mdastExtensions: [gfmFromMarkdown()] });
      expect(parseMarkdown(text, Number.POSITIVE_INFINITY), JSON.stringify(text)).toEqual(blocksOfTree(plain));
      checked++;
    }
    expect(checked).toBeGreaterThan(2500);
  });
});
