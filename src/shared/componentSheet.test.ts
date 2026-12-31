import { describe, expect, it } from 'vitest';
import { pageToLoad } from '../../server/mcp/pagePath.ts';
import {
  ALL_PAGE,
  cellName,
  cellsOf,
  isSheetText,
  labelsOf,
  MAX_CELLS,
  MAX_EACH,
  oneOfEach,
  pagesOf,
  SHEET_MARK,
  sheetAt,
  sheetPath,
} from './componentSheet.ts';
import type { ComponentDetail, Part } from './components.ts';

const part = (name: string, kind: Part['kind'], more: Partial<Part> = {}): Part => ({
  name,
  kind,
  used: [],
  inCode: 0,
  unset: 0,
  ...more,
});
const detail = (parts: Part[], more: Partial<ComponentDetail> = {}): ComponentDetail => ({
  id: 'src/ui/Button.tsx#Button',
  name: 'Button',
  file: 'src/ui/Button.tsx',
  line: 1,
  end: 9,
  page: false,
  maybePage: false,
  uses: ['src/App.tsx'],
  about: null,
  parts,
  unread: false,
  partial: false,
  countable: 'yes',
  tokens: [],
  usedIn: [],
  ...more,
});
const variant = part('variant', 'variant', { values: ['primary', 'ghost', 'danger'], fallback: 'ghost' });
const states = [part('disabled', 'state'), part('loading', 'state', { fallback: 'false' })];
const names = (cells: { component: string; row: string | null; column: string }[]) => cells.map(cellName);

describe('cellsOf', () => {
  it('is every variant by the default and each state', () => {
    const { cells, left } = cellsOf(detail([variant, ...states]));
    expect(names(cells)).toEqual([
      'Button/primary/default',
      'Button/primary/disabled',
      'Button/primary/loading',
      'Button/ghost/default',
      'Button/ghost/disabled',
      'Button/ghost/loading',
      'Button/danger/default',
      'Button/danger/disabled',
      'Button/danger/loading',
    ]);
    expect(cells[1].props).toEqual({ variant: 'primary', disabled: true });
    expect(cells[0].id).toBe('src/ui/Button.tsx#Button');
    expect(left).toBe(0);
  });

  it('is one column without states, one row without variants, and one cell with neither', () => {
    expect(names(cellsOf(detail([variant])).cells)).toEqual([
      'Button/primary/default',
      'Button/ghost/default',
      'Button/danger/default',
    ]);
    expect(names(cellsOf(detail(states)).cells)).toEqual(['Button/default', 'Button/disabled', 'Button/loading']);
    expect(cellsOf(detail([part('label', 'content')])).cells).toEqual([
      { id: 'src/ui/Button.tsx#Button', component: 'Button', row: null, column: 'default', props: {}, each: true },
    ]);
  });

  it('shows a second variant at its default: left out where it has one, else the value most used', () => {
    const size = (more: Partial<Part>) => part('size', 'variant', { values: ['sm', 'lg'], ...more });
    const first = (more: Partial<Part>) => cellsOf(detail([variant, size(more)])).cells[0].props;
    expect(first({ fallback: 'sm' })).toEqual({ variant: 'primary' });
    expect(first({ unset: 2 })).toEqual({ variant: 'primary' });
    expect(first({ used: [{ value: 'lg', count: 3 }] })).toEqual({ variant: 'primary', size: 'lg' });
    expect(first({ used: [{ value: 'huge', count: 3 }] })).toEqual({ variant: 'primary', size: 'sm' });
  });

  it('gives no value of another variant that is too long to be a name', () => {
    const size = part('size', 'variant', {
      values: ['x'.repeat(5000), 'sm'],
      used: [{ value: 'x'.repeat(5000), count: 1 }],
    });
    expect(cellsOf(detail([variant, size])).cells[0].props).toEqual({ variant: 'primary', size: 'sm' });
  });

  it('leaves out a state that is on by default, which nothing here can turn off', () => {
    expect(names(cellsOf(detail([part('open', 'state', { fallback: 'true' })])).cells)).toEqual(['Button/default']);
  });

  it('marks the one cell that stands for the component, whatever is used', () => {
    const each = (parts: Part[]) => names(cellsOf(detail(parts)).cells.filter((c) => c.each));
    expect(each([variant, ...states])).toEqual(['Button/ghost/default']);
    expect(each([{ ...variant, fallback: undefined, used: [{ value: 'danger', count: 9 }] }])).toEqual([
      'Button/primary/default',
    ]);
  });

  it('keeps those used first where there are too many, then the first declared, in their own order, and says how many are left', () => {
    const values = Array.from({ length: 30 }, (_, i) => `v${i}`);
    const many = part('tone', 'variant', { values, fallback: 'v0', used: [{ value: 'v29', count: 4 }] });
    const busy = part('busy', 'state', { used: [{ value: 'true', count: 1 }] });
    const { cells, left } = cellsOf(detail([many, busy, part('odd', 'state')]));
    expect(cells).toHaveLength(MAX_CELLS);
    expect(left).toBe(90 - MAX_CELLS);
    expect(names(cells).slice(-2)).toEqual(['Button/v29/default', 'Button/v29/busy']);
    expect(names(cells)[0]).toBe('Button/v0/default');
    // The one that stands for the component is never among those left out.
    expect(cells.some((c) => c.each)).toBe(true);
  });

  it('marks one whose props could not all be read', () => {
    expect(cellsOf(detail([variant], { unread: true })).cells.every((c) => c.unread)).toBe(true);
    expect(cellsOf(detail([variant])).cells.some((c) => 'unread' in c)).toBe(false);
  });

  it('gives no cell a value or a name too long to be shown', () => {
    const { cells, left } = cellsOf(detail([part('tone', 'variant', { values: ['calm', 'x'.repeat(101)] })]));
    expect(names(cells)).toEqual(['Button/calm/default']);
    expect(left).toBe(1);
  });
});

describe('oneOfEach', () => {
  it('is the cell that stands for each, one of those of its own sheet', () => {
    const badge = detail([], { id: 'src/ui/Badge.tsx#Badge', name: 'Badge', file: 'src/ui/Badge.tsx' });
    const { cells, left } = oneOfEach([detail([variant, ...states]), badge]);
    expect(names(cells)).toEqual(['Button/ghost/default', 'Badge/default']);
    expect(left).toBe(0);
  });

  it('is cut at the most a sheet holds, and says how many are left', () => {
    const all = Array.from({ length: MAX_EACH + 5 }, (_, i) =>
      detail([], { id: `src/C${i}.tsx#C${i}`, name: `C${i}` }),
    );
    const { cells, left } = oneOfEach(all);
    expect([cells.length, left]).toEqual([MAX_EACH, 5]);
  });

  it('tells two of one name apart by their files', () => {
    const other = { id: 'src/old/Button.tsx#Button', name: 'Button', file: 'src/old/Button.tsx' };
    const labels = labelsOf([detail([]), other, { id: 'a.tsx#A', name: 'A', file: 'a.tsx' }]);
    expect([...labels.values()]).toEqual(['Button (src/ui/Button.tsx)', 'Button (src/old/Button.tsx)', 'A']);
    expect(names(oneOfEach([detail([]), detail([], other)]).cells)).toEqual([
      'Button (src/ui/Button.tsx)/default',
      'Button (src/old/Button.tsx)/default',
    ]);
  });
});

describe('the page', () => {
  it('is one for each sheet, at an address a run may open', () => {
    expect(sheetPath('/', ALL_PAGE)).toBe('/.canvas-sheet/index.html');
    expect(sheetPath('/shop/', 'Button')).toBe('/shop/.canvas-sheet/Button.html');
    expect(pageToLoad(true).safeParse(sheetPath('/shop/', 'Button')).success).toBe(true);
    expect(sheetAt('/shop/.canvas-sheet/Button.html')).toBe('Button');
    for (const other of ['/Button.html', '/xcanvas-sheet/Button.html', '/.canvas-sheet/sheet.tsx', '/orders'])
      expect(sheetAt(other)).toBeNull();
  });

  it('has a name a file and an address can have, which no other has whatever its case', () => {
    const labels = { a: 'Button', b: 'UrlInput', c: 'URLInput', d: 'Index', e: 'Card (src/[id]/Card.tsx)', f: 'Größe' };
    const pages = pagesOf(new Map(Object.entries(labels)));
    expect(pages.get('a')).toBe('Button');
    expect(pages.get('e')).toMatch(/^Card-src-id-Card-tsx--\w+$/);
    for (const page of pages.values()) expect(sheetAt(sheetPath('/', page))).toBe(page);
    const lower = [ALL_PAGE, ...pages.values()].map((page) => page.toLowerCase());
    expect(new Set(lower).size).toBe(7);
  });

  it('is the canvas’s only where it starts by saying so', () => {
    expect(isSheetText(`<!-- ${SHEET_MARK}: more. -->\n<!doctype html>`)).toBe(true);
    expect(isSheetText(`// ${SHEET_MARK}\nimport x`)).toBe(true);
    expect(isSheetText(`import x;\n// ${SHEET_MARK}`)).toBe(false);
    expect(isSheetText('')).toBe(false);
  });
});
