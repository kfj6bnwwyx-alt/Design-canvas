import { describe, expect, it } from 'vitest';
import type { FrameModel } from '../model/board.ts';
import type { ComponentDetail, ListedComponent, Part } from '../shared/components.ts';
import {
  componentsList,
  copyName,
  describePrompt,
  filesText,
  screenFor,
  sections,
  usedText,
} from './componentsList.ts';

const one = (name: string, uses: number, file = `src/${name}.tsx`): ListedComponent => ({
  id: `${file}#${name}`,
  name,
  file,
  uses,
});

const part = (name: string, kind: Part['kind'], more: Partial<Part> = {}): Part => ({
  name,
  kind,
  used: [],
  inCode: 0,
  unset: 0,
  ...more,
});

const detail = (parts: Part[], tokens: string[] = []): ComponentDetail => ({
  ...one('Button', 1, 'src/ui/Button.tsx'),
  line: 1,
  end: 2,
  page: false,
  maybePage: false,
  uses: ['src/App.tsx'],
  about: null,
  parts,
  unread: false,
  partial: false,
  countable: 'yes',
  tokens,
  usedIn: [],
});

describe('componentsList', () => {
  const list = [one('Card', 2), one('Button', 14), one('Avatar', 2), one('Row', 1, 'src/table/Row.tsx')];

  it('orders by uses, then name', () => {
    expect(componentsList(list, '').map((c) => c.name)).toEqual(['Button', 'Avatar', 'Card', 'Row']);
  });

  it('matches on name and file, whatever the case', () => {
    expect(componentsList(list, ' ca ').map((c) => c.name)).toEqual(['Card']);
    expect(componentsList(list, 'table/').map((c) => c.name)).toEqual(['Row']);
    expect(componentsList(list, 'zzz')).toEqual([]);
  });

  it('says how many files use each', () => {
    expect([filesText(14), filesText(1), filesText(0)]).toEqual([
      'Used in 14 files',
      'Used in 1 file',
      'No uses found',
    ]);
    expect([filesText(2, false), filesText(0, false)]).toEqual(['Used in at least 2 files', 'No uses found']);
  });
});

describe('sections', () => {
  it('has only the parts there are, in the plan’s order', () => {
    const d = detail(
      [part('onClick', 'other'), part('icon', 'slot'), part('variant', 'variant'), part('disabled', 'state')],
      ['--accent'],
    );
    expect(sections(d).map((s) => s.title)).toEqual(['Variants', 'States', 'Slots', 'Tokens', 'Other props']);
    expect(sections(detail([]))).toEqual([]);
    expect(sections(detail([part('label', 'content')])).map((s) => s.title)).toEqual(['Content']);
  });

  it('advises over four slots', () => {
    const slots = (n: number) => sections(detail(Array.from({ length: n }, (_, i) => part(`s${i}`, 'slot'))));
    expect(slots(4)[0].advice).toBeUndefined();
    expect(slots(5)[0].advice).toBe('Many slots. It may be easier as two components.');
  });
});

describe('usedText', () => {
  it('counts the values written, what code works out, and what is left to its start', () => {
    const used = [
      { value: 'primary', count: 8 },
      { value: 'ghost', count: 3 },
    ];
    expect(usedText(part('variant', 'variant', { used, inCode: 2 }))).toBe('primary ×8, ghost ×3, set in code ×2');
    expect(usedText(part('variant', 'variant', { unset: 4 }))).toBe('');
  });
});

describe('screenFor', () => {
  const frames = [
    { id: 'v', path: '/orders/7', variant: { name: 'B' } },
    { id: 'a', path: '/' },
    { id: 'b', path: '/orders/7' },
  ] as unknown as FrameModel[];

  it('finds the screen of a page’s address, a route’s param included, an ordinary one first', () => {
    expect(screenFor('/', frames)).toBe('a');
    expect(screenFor('/orders/:id', frames)).toBe('b');
    expect(screenFor('/orders/7', frames)).toBe('b');
    expect(screenFor('/settings', frames)).toBeNull();
    expect(screenFor(undefined, frames)).toBeNull();
  });
});

describe('the words that leave the page', () => {
  it('copies a name with its file', () => {
    expect(copyName({ name: 'Button', file: 'src/ui/Button.tsx' })).toBe('Button · src/ui/Button.tsx');
  });

  it('quotes a name and a file from the project in what Claude is asked', () => {
    const asked = describePrompt({ name: 'Button', file: 'a\n".tsx' });
    expect(asked).toContain('"Button"');
    expect(asked).toContain('"a\\n\\".tsx"');
  });
});
