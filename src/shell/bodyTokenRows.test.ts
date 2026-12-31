import { describe, expect, it } from 'vitest';
import { tokenDifferences } from '../model/tokenVerify.ts';
import type { LiveToken } from '../shared/tokens.ts';
import { scopeNote, tokenRows } from './tokenRows.ts';

const brand: LiveToken = {
  name: '--brand',
  value: '#222222',
  declared: '#111111',
  themes: [
    { selector: 'body', declared: '#222222', applies: true, body: true },
    { selector: 'body.night', declared: '#333333', applies: false, body: true },
  ],
};

describe('a row of a body token', () => {
  it('shows the body’s value and says the body declares it', () => {
    const [row] = tokenRows([brand], []);
    expect(row).toMatchObject({ value: '#222222', scope: 'body', onBody: true, alsoIn: ['body.night'] });
    expect(scopeNote(row)?.text).toBe('On body');
  });

  it('keeps a root reference to a body-declared token at what the root computes', () => {
    const link: LiveToken = { name: '--link', value: '#111111', declared: 'var(--brand)' };
    const rows = tokenRows([brand, link], []);
    expect(rows[1].value).toBe('#111111');
  });

  it('says a body rule that isn’t matched takes over when the body matches it', () => {
    const note = scopeNote({ alsoIn: ['body.night'], alsoOnBody: true });
    expect(note?.title).toContain('when the page’s body matches it');
    expect(note?.title).not.toContain('Theme menu');
  });
});

describe('verifying beside a body rule', () => {
  it('reads an edit of the body’s rule from that rule', () => {
    expect(tokenDifferences('--brand', '#222222', [brand], 'body')).toEqual([]);
    expect(tokenDifferences('--brand', '#ff0000', [brand], 'body')).toEqual([
      '--brand in body: wanted #ff0000, declared as #222222',
    ]);
  });

  it('reads an edit of the root’s declaration from the root’s text, not the body’s value', () => {
    expect(tokenDifferences('--brand', '#111111', [brand])).toEqual([]);
  });

  it('compares a reference in a body rule by value only while the rule is in force', () => {
    const night: LiveToken = {
      ...brand,
      value: '#333333',
      themes: [
        { selector: 'body', declared: 'var(--other)', applies: true, body: true },
        { selector: 'body.night', declared: '#333333', applies: true, body: true },
      ],
    };
    const other: LiveToken = { name: '--other', value: '#999999' };
    expect(tokenDifferences('--brand', 'var(--other)', [night, other], 'body')).toEqual([]);
  });
});
