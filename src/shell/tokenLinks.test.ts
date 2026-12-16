import { describe, expect, it } from 'vitest';
import { linkChoices, linkProblem, offersLink } from './tokenLinks.ts';
import type { TokenRow } from './tokenRows.ts';

const row = (name: string, value: string, group: TokenRow['group'], more: Partial<TokenRow> = {}): TokenRow => ({
  name,
  value,
  original: value,
  group,
  edited: false,
  ...more,
});

const rows = [
  row('--brand', '#1f6feb', 'colors'),
  row('--danger', '#d12f2f', 'colors'),
  row('--pad', '16px', 'sizes'),
  row('--gap', '8px', 'sizes'),
  row('--shadow', '0 1px 2px black', 'sizes'),
  row('--font', 'Georgia, serif', 'other'),
];

describe('offersLink', () => {
  it('is for a literal colour or one-number size, not text or a token already pointing elsewhere', () => {
    expect(offersLink(rows[0])).toBe(true);
    expect(offersLink(rows[2])).toBe(true);
    expect(offersLink(rows[4])).toBe(false);
    expect(offersLink(rows[5])).toBe(false);
    expect(offersLink(row('--link', '#1f6feb', 'colors', { pointsAt: '--brand' }))).toBe(false);
  });
});

describe('linkChoices', () => {
  it('offers tokens of the same kind, without the row’s own', () => {
    expect(linkChoices(rows[0], rows).map((c) => c.name)).toEqual(['--danger']);
    expect(linkChoices(rows[2], rows).map((c) => c.name)).toEqual(['--gap']);
  });
});

describe('linkProblem', () => {
  it('takes a name or a var() of one, and refuses a value', () => {
    expect(linkProblem(' --brand ')).toBeNull();
    expect(linkProblem('var(--brand)')).toBeNull();
    expect(linkProblem('#ff0000')).toBe('Type a token’s name, as --name.');
  });
});
