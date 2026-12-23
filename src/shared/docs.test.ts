import { describe, expect, it } from 'vitest';
import {
  docFile,
  docInfo,
  docSlug,
  docStampsChanged,
  docText,
  docTitle,
  isAutoSlug,
  isDocSlug,
  numberedSlug,
  parseDoc,
  parseDocInfo,
  parseDocList,
  parseDocStamps,
  parseOmitted,
  shouldRenameDoc,
  withoutOtherFrontmatter,
} from './docs.ts';

const FILE = `---
title: "Checkout: the brief"
about: /checkout, /cart, not a page
owner: Ana
---

# Why

Fewer steps.
`;

describe('parseDoc', () => {
  it('reads the title and pages from the frontmatter, and keeps what it doesn’t know', () => {
    expect(parseDoc(FILE)).toEqual({
      title: 'Checkout: the brief',
      about: ['/checkout', '/cart'],
      other: ['owner: Ana'],
      body: '# Why\n\nFewer steps.\n',
    });
  });

  it('takes a file with no frontmatter, or one never closed, as all body', () => {
    expect(parseDoc('# Hi\n')).toEqual({ title: '', about: [], other: [], body: '# Hi\n' });
    expect(parseDoc('---\ntitle: x\n# Hi').body).toBe('---\ntitle: x\n# Hi');
  });

  it('reads Windows line endings', () => {
    expect(parseDoc('---\r\ntitle: A\r\n---\r\nText')).toMatchObject({ title: 'A', body: 'Text' });
  });
});

describe('a file with Windows line endings', () => {
  const CRLF = '---\r\ntitle: A\r\nowner: Ana\r\n---\r\n\r\n# Why\r\n\r\nFewer steps.\r\n';

  it('keeps its body as it is and says what its line ends are', () => {
    expect(parseDoc(CRLF)).toMatchObject({ title: 'A', body: '# Why\r\n\r\nFewer steps.\r\n', eol: '\r\n' });
  });

  it('is written back as it was, head and body', () => {
    expect(docText(parseDoc(CRLF))).toBe(CRLF);
    expect(docText(parseDoc('Text\r\nmore\r\n'))).toBe('Text\r\nmore\r\n');
  });

  it('writes a new title with the same line ends', () => {
    expect(docText({ ...parseDoc(CRLF), title: 'B' })).toBe(CRLF.replace('title: A', 'title: B'));
  });

  it('says nothing of line ends for a file with plain ones, or with most of them plain', () => {
    expect(parseDoc('a\nb\r\n')).not.toHaveProperty('eol');
    expect(parseDoc('a\r\nb\r\nc\n')).toHaveProperty('eol', '\r\n');
  });
});

describe('a file with old Mac line endings', () => {
  const CR = '---\rtitle: A\rowner: Ana\r---\r\r# Why\r\rFewer steps.\r';

  it('is read and written back as it was, a new title with the same line ends', () => {
    expect(parseDoc(CR)).toMatchObject({ title: 'A', body: '# Why\r\rFewer steps.\r', eol: '\r' });
    expect(docText(parseDoc(CR))).toBe(CR);
    expect(docText({ ...parseDoc(CR), title: 'B' })).toBe(CR.replace('title: A', 'title: B'));
  });

  it('keeps the blank line before a body that starts with a line feed', () => {
    const body = '\nText';
    expect(parseDoc(docText({ ...parseDoc(CR), body })).body).toBe(body);
  });
});

describe('docText', () => {
  it('writes a file that reads back to the same parts', () => {
    const parts = parseDoc(FILE);
    expect(parseDoc(docText(parts))).toEqual(parts);
  });

  it('writes no frontmatter when there is nothing to put in it', () => {
    expect(docText({ title: ' ', about: [], other: [], body: 'Just text' })).toBe('Just text');
  });

  it('keeps a title on one line', () => {
    const text = docText({ title: 'One\ntwo: three', about: [], other: [], body: '' });
    expect(parseDoc(text).title).toBe('One two: three');
  });
});

describe('withoutOtherFrontmatter', () => {
  it('keeps the title and about lines and the body, and drops the rest of the head', () => {
    const out = withoutOtherFrontmatter(FILE);
    expect(out).not.toContain('owner');
    expect(parseDoc(out)).toMatchObject({ title: 'Checkout: the brief', about: ['/checkout', '/cart'], other: [] });
    expect(parseDoc(out).body).toBe(parseDoc(FILE).body);
  });

  it('leaves a file with nothing else in its head as it is', () => {
    const plain = '---\ntitle: A\n---\n\nBody';
    expect(withoutOtherFrontmatter(plain)).toBe(plain);
    expect(withoutOtherFrontmatter('No head here')).toBe('No head here');
  });

  it('drops a head that was only other keys', () => {
    expect(withoutOtherFrontmatter('---\nowner: Ana\n---\n\nBody')).toBe('Body');
  });
});

describe('docTitle', () => {
  it('is the title, else the first heading, else the file’s name', () => {
    expect(docTitle('brief', FILE)).toBe('Checkout: the brief');
    expect(docTitle('brief', 'Intro\n\n## The plan ##\n')).toBe('The plan');
    expect(docTitle('brief', 'Just text')).toBe('brief');
  });
});

describe('names and what the server says', () => {
  it('names a file like a draft', () => {
    expect(docSlug('Checkout: the brief!')).toBe('checkout-the-brief');
    expect(docSlug('···')).toBeNull();
    expect(isDocSlug('checkout-brief')).toBe(true);
    expect(isDocSlug('../secrets')).toBe(false);
    expect(docFile('brief')).toBe('.canvas/docs/brief.md');
  });

  it('reads a document back from untrusted JSON, working the title out again', () => {
    const doc = parseDocInfo({ slug: 'brief', text: FILE, updatedAt: '2026-12-01T12:00:00Z', title: 'Forged' });
    expect(doc).toEqual(docInfo('brief', FILE, '2026-12-01T12:00:00Z'));
    expect(doc?.title).toBe('Checkout: the brief');
    expect(parseDocInfo({ slug: '../x', text: '' })).toBeNull();
    expect(parseDocInfo({ slug: 'big', text: 'x'.repeat(200_001) })).toBeNull();
  });

  it('takes each document of a list once', () => {
    const list = [{ slug: 'a', text: 'A' }, { slug: 'a', text: 'again' }, 7, { slug: 'b', text: 'B' }];
    expect(parseDocList(list).map((d) => [d.slug, d.text])).toEqual([
      ['a', 'A'],
      ['b', 'B'],
    ]);
    expect(parseDocList('no')).toEqual([]);
  });
});

describe('names made from titles', () => {
  it('numbers a name within the length a name may have', () => {
    expect(numberedSlug('plan', 1)).toBe('plan');
    expect(numberedSlug('plan', 3)).toBe('plan-3');
    expect(numberedSlug('a'.repeat(60), 2)).toBe(`${'a'.repeat(58)}-2`);
  });

  it('tells a name made from a title, or a new document, from one given by hand', () => {
    expect(isAutoSlug('untitled', 'Untitled')).toBe(true);
    expect(isAutoSlug('untitled-4', 'Anything')).toBe(true);
    expect(isAutoSlug('pricing-brief', 'Pricing brief')).toBe(true);
    expect(isAutoSlug('pricing-brief-2', 'Pricing brief')).toBe(true);
    expect(isAutoSlug(`${'a'.repeat(58)}-2`, 'a'.repeat(70))).toBe(true);
    expect(isAutoSlug('my-notes', 'Pricing brief')).toBe(false);
    expect(isAutoSlug('pricing-brief-x', 'Pricing brief')).toBe(false);
    expect(isAutoSlug('untitled-notes', '')).toBe(false);
  });

  it('renames only a made-up name, and only to a different one', () => {
    expect(shouldRenameDoc('untitled', 'Untitled', 'Pricing brief')).toBe(true);
    expect(shouldRenameDoc('pricing-brief', 'Pricing brief', 'Pricing plan')).toBe(true);
    expect(shouldRenameDoc('pricing-brief', 'Pricing brief', 'Pricing  brief')).toBe(false);
    expect(shouldRenameDoc('pricing-brief-2', 'Old', 'Pricing brief')).toBe(false);
    expect(shouldRenameDoc('my-notes', 'Pricing brief', 'Pricing plan')).toBe(false);
    expect(shouldRenameDoc('untitled', 'Untitled', '!!!')).toBe(false);
  });
});

describe('the docs event', () => {
  it('reads the stamps from untrusted JSON, each slug once', () => {
    const data = {
      docs: [{ slug: 'a', updatedAt: '1' }, { slug: 'a', updatedAt: '2' }, { slug: '../x', updatedAt: '3' }, 4],
    };
    expect(parseDocStamps(data)).toEqual([{ slug: 'a', updatedAt: '1' }]);
    expect(parseDocStamps(null)).toEqual([]);
  });

  it('tells whether a list of stamps differs from the last one sent', () => {
    const a = [{ slug: 'a', updatedAt: '1' }];
    expect(docStampsChanged(a, [{ slug: 'a', updatedAt: '1' }])).toBe(false);
    expect(docStampsChanged(a, [{ slug: 'a', updatedAt: '2' }])).toBe(true);
    expect(docStampsChanged(a, [])).toBe(true);
    expect(docStampsChanged(null, [])).toBe(true);
  });
});

describe('the count of documents left out', () => {
  it('is a positive whole number, else none', () => {
    expect(parseOmitted({ omitted: 5 })).toBe(5);
    for (const bad of [{ omitted: -1 }, { omitted: 1.5 }, { omitted: '5' }, {}, null, 'x'])
      expect(parseOmitted(bad)).toBe(0);
  });
});
