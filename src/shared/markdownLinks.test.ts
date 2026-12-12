import { describe, expect, it } from 'vitest';
import { headingId, type MdBlock, type MdInline, parseDocument, parseMarkdown, safeFragment } from './markdown.ts';

const ids = (blocks: MdBlock[]) => blocks.flatMap((b) => (b.t === 'heading' ? [b.id] : []));
const links = (blocks: MdBlock[]) => {
  const found: string[] = [];
  const walk = (nodes: MdInline[]) => {
    for (const n of nodes) {
      if (n.t === 'link') found.push(n.href);
      if ('children' in n) walk(n.children);
    }
  };
  for (const b of blocks) if (b.t === 'paragraph') walk(b.children);
  return found;
};

describe('heading ids', () => {
  it('are made as GitHub makes them, and are each their own', () => {
    expect(ids(parseDocument("# What's new?\n\n## Steps\n\n## Steps\n\n## Steps\n\n### Ünïcode  and `code`"))).toEqual([
      'whats-new',
      'steps',
      'steps-1',
      'steps-2',
      'ünïcode--and-code',
    ]);
  });

  it('skip one a heading has already taken, and name a heading with nothing to make one from', () => {
    const taken = new Set<string>();
    expect([headingId(taken, 'a'), headingId(taken, 'a-1'), headingId(taken, 'a'), headingId(taken, '!!')]).toEqual([
      'a',
      'a-1',
      'a-2',
      'section',
    ]);
  });

  it('are bounded', () => {
    const [id] = ids(parseDocument(`# ${'long '.repeat(100)}`));
    expect(id?.length).toBeLessThanOrEqual(80);
  });

  it('are left off what the editor reads, which sees one block at a time', () => {
    expect(ids(parseMarkdown('# A\n\n# A'))).toEqual([undefined, undefined]);
  });
});

describe('links within a document', () => {
  it('keeps #id, decoded and lowercased, in a document being shown', () => {
    expect(links(parseDocument('[a](#Steps) [b](#what%27s-new) [c](https://x.test)'))).toEqual([
      '#steps',
      "#what's-new",
      'https://x.test/',
    ]);
  });

  it('keeps no other kind of address, and none at all for what the editor reads', () => {
    expect(links(parseDocument('[a](#) [b](#a b) [c](javascript:alert(1)) [d](/path) [e](#%E0%A4%A)'))).toEqual([]);
    expect(links(parseMarkdown('[a](#steps)'))).toEqual([]);
  });

  it('refuses an id that is too long, or has a space or control character', () => {
    expect(safeFragment(`#${'a'.repeat(81)}`)).toBeNull();
    expect(safeFragment('#a%20b')).toBeNull();
    expect(safeFragment('#a\tb')).toBeNull();
    expect(safeFragment('#a')).toBe('#a');
    expect(safeFragment('steps')).toBeNull();
  });
});
