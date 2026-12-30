import { describe, expect, it } from 'vitest';
import { isRaw, usersOf } from './tokenLayers.ts';
import { choicesOf, tokenRows } from './tokenRows.ts';

const rows = tokenRows(
  [
    { name: '--action', value: '#cd6f49', declared: 'var(--clay-500)' },
    { name: '--button', value: '#cd6f49', declared: 'var(--action)' },
    { name: '--clay-500', value: '#cd6f49', declared: '#cd6f49' },
    { name: '--space', value: '4px', declared: '4px' },
    { name: '--wide', value: '8px', declared: 'calc(var(--space) * 2)' },
    { name: '--a', value: '', declared: 'var(--b)' },
    { name: '--b', value: '', declared: 'var(--a)' },
  ],
  [],
);
const row = (name: string) => rows.find((r) => r.name === name) as (typeof rows)[number];

describe('token layers', () => {
  it('names what points at each token, one step only', () => {
    const users = usersOf(rows);
    expect(users.get('--clay-500')).toEqual(['--action']);
    expect(users.get('--action')).toEqual(['--button']);
    expect(users.has('--button')).toBe(false);
  });

  it('takes for raw only what is pointed at and points at and follows nothing', () => {
    expect(rows.filter(isRaw).map((r) => r.name)).toEqual(['--clay-500']);
  });

  it('is done with two tokens that point at each other, and takes neither for raw', () => {
    expect(isRaw(row('--a'))).toBe(false);
    expect(isRaw(row('--b'))).toBe(false);
  });

  it('gives the fields what each choice points at and what points at it', () => {
    const colors = choicesOf(rows).colors;
    expect(colors.find((c) => c.name === '--action')).toMatchObject({ pointsAt: '--clay-500', usedBy: ['--button'] });
    expect(colors.find((c) => c.name === '--clay-500')).toMatchObject({ usedBy: ['--action'] });
  });

  it('gives a part’s token neither, though it hides a page’s of the same name', () => {
    const [mine] = choicesOf(rows, [{ name: '--clay-500', selector: '.card', declared: '#000', color: '#000' }]).colors;
    expect(mine).toEqual({ name: '--clay-500', value: '#000', part: '.card' });
  });
});
