import { expect, it, vi } from 'vitest';
import { cpuTime, NO_CLOCK_LIMIT } from '../scripts/cpuTime.ts';
import { disarmedDraft } from './draftHtml.ts';
import { publishedDraft } from './publish/draftPage.ts';
import { inspectableSnapshot, readerScript, type SnapshotInspector } from './snapshotPage.ts';
import { disarmedSnapshot, snapshotPage } from './snapshots.ts';

vi.setConfig({ testTimeout: NO_CLOCK_LIMIT });

const script = readerScript('1');
if (!script) throw new Error('the test inspector must be a script');
const inspector: SnapshotInspector = { script, board: 'http://localhost:4410' };

const MB = 1024 * 1024;
/** So many of a piece, after a comment that makes the page as long as one may be: its length says nothing of its tags. */
const padded = (length: number, piece: string, times: number) => {
  let n = 0;
  const body = piece.repeat(times).replace(/@/g, () => String(n++));
  return `<!doctype html><!--${' '.repeat(length - body.length)}-->${body}`;
};

const hostile: [string, string, number][] = [
  ['marks opened again in each paragraph', '<p><i a@><b c@>', 800],
  ['a mark for each paragraph', '<b a@><p>x', 2000],
];

it.each(hostile)('gives the whole of a page one share, however often it is parsed: %s', (_name, piece, times) => {
  const draft = padded(2 * MB, piece, times);
  const page = padded(4 * MB, piece, times);
  let shown: string[] = [];
  expect(cpuTime(() => shown.push(disarmedDraft(draft)))).toBeLessThan(2000);
  expect(cpuTime(() => shown.push(publishedDraft(draft)))).toBeLessThan(2000);
  expect(cpuTime(() => shown.push(snapshotPage(page, inspector).body))).toBeLessThan(2500);
  for (const html of shown) expect(html).toContain('be shown');
  shown = [];
  expect(inspectableSnapshot(page, inspector)).toBeNull();
});

/** A page as large as may be, of ordinary markup: so many rows, and the rest its stylesheet. */
const honest = (length: number, rows: number) => {
  const row = '<tr class="row"><td data-id="1"><a href="/orders/1"><b>Name</b></a><td><input value=a></tr>';
  const body = `<body><table>${row.repeat(rows)}</table>`;
  return `<!doctype html><title>Orders</title><style>${'.a{color:red}'.repeat((length - body.length) / 13)}</style>${body}`;
};

it('still opens an ordinary draft of 2 MB and a snapshot of 4 MB with as many tags as each may have', () => {
  const draft = honest(2 * MB, 2200);
  const page = honest(4 * MB, 4400);
  for (const html of [disarmedDraft(draft), publishedDraft(draft)]) expect(html.length).toBeGreaterThan(1.9 * MB);
  const shown = snapshotPage(page, inspector);
  expect([shown.inspected, shown.body.length > 3.9 * MB]).toEqual([true, true]);
  expect(disarmedSnapshot(page).length).toBeGreaterThan(3.9 * MB);
});

const old: [string, (n: number) => string][] = [
  ['a style on each', (n) => `<p><b style="mso-${n}">text</p>`],
  ['a font on each', (n) => `<p><font size=${n % 7} color=${n % 9}>text`],
  ['an id on each', (n) => `<div><b id=${n}>text</div>`],
];
it.each(old)('still opens a short page of old markup, its marks left open: %s', (_name, line) => {
  const page = Array.from({ length: 300 }, (_, i) => line(i)).join('');
  for (const html of [disarmedDraft(page), publishedDraft(page), snapshotPage(page, inspector).body]) {
    expect(html).toContain('text');
    expect(html).not.toContain('be shown');
  }
});

it('says of a page it refuses what is true of it', () => {
  const page = padded(100_000, '<p><i a@><b c@>', 2000);
  for (const html of [disarmedDraft(page), publishedDraft(page), snapshotPage(page, inspector).body])
    expect(html).toContain('left open or deep inside each other');
});

it('never throws, wherever in the page’s passes the time runs out', () => {
  const page = honest(200_000, 1000);
  for (let after = 0; after < 40; after++) {
    let asked = 0;
    const cpu = vi
      .spyOn(process, 'threadCpuUsage')
      .mockImplementation(() => ({ user: asked++ > after ? 1e12 : 0, system: 0 }));
    const shown = [disarmedDraft(page), publishedDraft(page), snapshotPage(page, inspector).body];
    cpu.mockRestore();
    for (const html of shown) expect(html).toMatch(/be shown|<table>/);
  }
});
