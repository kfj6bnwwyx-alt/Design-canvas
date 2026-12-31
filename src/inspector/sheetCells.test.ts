// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { InspectorMessage } from '../shared/protocol.ts';
import { READING } from '../shared/viewMessages.ts';
import { parseInspectorMessage } from '../shell/inspectorParse.ts';
import { readSheet, SheetCells } from './sheetCells.ts';

const cell = (name: string, attributes = 'data-canvas-cell-ready', inside = '<b>1</b>') =>
  `<div data-canvas-cell="${name}" ${attributes}>${inside}</div>`;
/** Whether a cell shows is measured, which this page can't be: one with something in it does. */
const shows = (box: Element) => box.childElementCount > 0;
const read = (html: string) => {
  document.body.innerHTML = html;
  return readSheet(document, shows);
};

describe('readSheet', () => {
  it('counts a cell as showing only when it is ready and something in it shows', () => {
    expect(read(cell('Button/default') + cell('Badge/default'))).toEqual({
      cells: 2,
      shown: 2,
      waiting: 0,
      failed: [],
    });
    expect(read(cell('Button/default', '') + cell('Badge/default'))).toMatchObject({
      shown: 1,
      waiting: 1,
      failed: [],
    });
  });

  it('gives each that failed with what it says', () => {
    const { shown, failed } = read(
      cell('A/default', 'data-canvas-cell-error="No router"') +
        cell('B/default', 'data-canvas-cell-ready data-canvas-cell-empty="It draws nothing as it opens here."', '') +
        cell('C/default', 'data-canvas-cell-ready', '') +
        // A page can say it is empty of what shows, and the other way round: neither counts as showing.
        cell('D/default', 'data-canvas-cell-ready data-canvas-cell-empty="Elsewhere."'),
    );
    expect(shown).toBe(0);
    expect(failed).toEqual([
      { cell: 'A/default', why: 'No router' },
      { cell: 'B/default', why: 'It draws nothing as it opens here.' },
      { cell: 'C/default', why: 'Nothing of it shows.' },
      { cell: 'D/default', why: 'Elsewhere.' },
    ]);
  });

  it('cuts what a page says, and lists no more than fifty, though all are counted', () => {
    const long = cell('n'.repeat(500), `data-canvas-cell-error="${'x'.repeat(900)}"`);
    const { cells, failed } = read(long.repeat(60));
    expect([cells, failed.length]).toEqual([60, 50]);
    expect([failed[0].cell.length, failed[0].why.length]).toEqual([300, 200]);
  });
});

describe('SheetCells', () => {
  let cells: SheetCells | null = null;
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    cells?.stop();
    vi.useRealTimers();
  });
  const start = (path: string) => {
    const told: InspectorMessage[] = [];
    cells = new SheetCells((msg) => told.push(msg), path, shows);
    return told;
  };

  it('tells a sheet’s page once the page has cells, and again only when something changed', async () => {
    document.body.innerHTML = '';
    const told = start('/shop/.canvas-sheet/Button.html');
    await vi.advanceTimersByTimeAsync(1000);
    expect(told).toEqual([]);
    document.body.innerHTML = cell('Button/default', '');
    await vi.advanceTimersByTimeAsync(1000);
    document.body.append(document.createElement('i'));
    await vi.advanceTimersByTimeAsync(1000);
    expect(told).toEqual([{ type: 'sheet-cells', sheet: { cells: 1, shown: 0, waiting: 1, failed: [] } }]);
    document.querySelector('[data-canvas-cell]')?.setAttribute('data-canvas-cell-ready', '');
    await vi.advanceTimersByTimeAsync(1000);
    expect(told.at(-1)).toEqual({ type: 'sheet-cells', sheet: { cells: 1, shown: 1, waiting: 0, failed: [] } });
    expect(told).toHaveLength(2);
  });

  it('says so of a page that has had no cell for a while, as when Vite can’t serve its script', async () => {
    document.body.innerHTML = '<vite-error-overlay></vite-error-overlay>';
    const told = start('/.canvas-sheet/index.html');
    await vi.advanceTimersByTimeAsync(7000);
    expect(told).toEqual([]);
    await vi.advanceTimersByTimeAsync(2000);
    const none = { cells: 0, shown: 0, waiting: 0, failed: [] };
    expect(told).toEqual([{ type: 'sheet-cells', sheet: none }]);
    document.body.innerHTML = cell('Button/default');
    await vi.advanceTimersByTimeAsync(1000);
    expect(told.at(-1)).toMatchObject({ sheet: { cells: 1, shown: 1 } });
  });

  it('looks at no other page', async () => {
    document.body.innerHTML = cell('Button/default');
    const told = start('/orders');
    await vi.advanceTimersByTimeAsync(5000);
    expect(told).toEqual([]);
  });
});

describe('what the board takes of it', () => {
  const sheet = { cells: 2, shown: 1, waiting: 0, failed: [{ cell: 'A/default', why: 'No.' }] };
  const said = { type: 'sheet-cells', sheet };

  it('is a count that adds up, and words that are cut', () => {
    expect(parseInspectorMessage(said)).toEqual(said);
    for (const bad of [
      { cells: 1e9 },
      { shown: 2 },
      { shown: -1 },
      { failed: [{ cell: 'A' }] },
      { failed: [{ cell: 'A', why: 'x'.repeat(201) }] },
      { failed: 'all' },
    ])
      expect(parseInspectorMessage({ ...said, sheet: { ...sheet, ...bad } }), JSON.stringify(bad)).toBeNull();
  });

  it('is never asked of a published board’s pages', () => {
    expect(READING.has('sheet-cells' as never)).toBe(false);
  });
});
