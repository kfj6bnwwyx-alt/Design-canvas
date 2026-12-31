/**
 * `npx tsx scripts/trySheet.ts <copy> [--port <n>] [--components <folder>] [--no-build] [--picture <file.png>]`: how
 * many of a project's components show by themselves on a component sheet. The measurement of step 5's first task
 * (docs/plan-components-step-5-trial.md).
 *
 * `<copy>` is a copy of a Vite project, never the project itself, with a sheet written in it by hand:
 * `.canvas-sheet/index.html`, whose cells are `data-canvas-cell="<component>"`, with `data-canvas-cell-error` on one that threw. The
 * copy's own Vite serves it, on this machine only; the browser is kept from every other address. Then the project's
 * own build (`npm run build`, to `dist`) is run and its output is searched for anything of the sheet. `--components` is
 * where the project's components are read, for a copy of it without the sheet: a page that shows them all makes them
 * read as what may be pages.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { type Browser, chromium, type Page } from '@playwright/test';
import { ComponentReader } from '../server/components/componentReader.ts';
import { type Env, freePorts, run, startUntil, stopAndWait } from './packRun.ts';

const SHEET = '.canvas-sheet/index.html';
/** What a build's output would hold if the sheet were in it. */
const OF_THE_SHEET = /canvas-sheet|data-canvas-cell/;
/** How long the page is given to draw everything, once it has loaded. */
const SETTLES = 3000;

interface Cell {
  name: string;
  /** What it threw, or null. */
  why: string | null;
  /** Something in it takes up room inside the cell and isn't hidden. */
  drawn: boolean;
}

/**
 * Read in the page, so it has no function with a name of its own: tsx would wrap one in a helper the page hasn't got.
 * `drawn` leaves out what lies outside the cell, which cuts it off.
 */
function readCells(): Cell[] {
  return [...document.querySelectorAll('[data-canvas-cell]')].map((cell) => {
    const room = cell.getBoundingClientRect();
    return {
      name: cell.getAttribute('data-canvas-cell') ?? '',
      why: cell.getAttribute('data-canvas-cell-error'),
      drawn: [...cell.querySelectorAll('*')].some((el) => {
        const box = el.getBoundingClientRect();
        const wide = Math.min(room.right, box.right) - Math.max(room.left, box.left);
        const tall = Math.min(room.bottom, box.bottom) - Math.max(room.top, box.top);
        return wide >= 1 && tall >= 1 && el.checkVisibility({ opacityProperty: true, visibilityProperty: true });
      }),
    };
  });
}

/** Nothing of this shell's environment that could name a setting or a key. */
const env: Env = { PATH: process.env.PATH, TMPDIR: process.env.TMPDIR, NO_COLOR: '1' };

async function openSheet(browser: Browser, address: string): Promise<{ page: Page; refused: Set<string> }> {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const refused = new Set<string>();
  const own = new URL(address).host;
  await page.route(
    (url) => /^https?:$/.test(url.protocol) && url.host !== own,
    (route) => {
      refused.add(new URL(route.request().url()).host);
      return route.abort();
    },
  );
  await page.goto(address);
  await page.locator('[data-canvas-cell]').first().waitFor({ state: 'attached' });
  await page.waitForTimeout(SETTLES);
  return { page, refused };
}

async function cellsOf(copy: string, port: number, picture: string | undefined): Promise<Cell[]> {
  const vite = path.join(copy, 'node_modules/.bin/vite');
  const args = ['--host', '127.0.0.1', '--port', String(port), '--strictPort'];
  const server = await startUntil(vite, args, { cwd: copy, env }, /Local:/);
  const browser = await chromium.launch({ channel: 'chrome' });
  try {
    const { page, refused } = await openSheet(browser, `http://127.0.0.1:${port}/${SHEET}`);
    const cells = await page.evaluate(readCells);
    if (picture) await page.screenshot({ path: picture, fullPage: true });
    if (refused.size) process.stdout.write(`kept from ${refused.size} other address(es)\n`);
    return cells;
  } finally {
    await browser.close();
    await server.stop();
  }
}

async function filesIn(folder: string): Promise<string[]> {
  const entries = await fs.readdir(folder, { recursive: true, withFileTypes: true });
  return entries.filter((e) => e.isFile()).map((e) => path.join(e.parentPath, e.name));
}

/** The files the project's own build wrote that hold anything of the sheet, relative to the output. */
async function leftInBuild(copy: string): Promise<{ files: number; holding: string[] }> {
  const out = path.join(copy, 'dist');
  await fs.rm(out, { recursive: true, force: true });
  await run('npm', ['run', 'build'], { cwd: copy, env });
  const files = await filesIn(out);
  const holds = async (file: string) => OF_THE_SHEET.test(file) || OF_THE_SHEET.test(await fs.readFile(file, 'latin1'));
  const held = await Promise.all(files.map(holds));
  return { files: files.length, holding: files.filter((_, i) => held[i]).map((f) => path.relative(out, f)) };
}

async function componentsOf(folder: string): Promise<string[]> {
  const { components, complete, more } = await new ComponentReader(folder, () => 1).list();
  if (!complete || more) process.stdout.write('not every component could be read\n');
  return components.map((c) => c.name);
}

function say(cells: Cell[], components: string[]): void {
  const threw = cells.filter((c) => c.why !== null);
  const shows = cells.filter((c) => c.why === null && c.drawn);
  const empty = cells.filter((c) => c.why === null && !c.drawn);
  const without = components.filter((name) => !cells.some((c) => c.name === name));
  process.stdout.write(`components ${components.length}, cells ${cells.length}\n`);
  process.stdout.write(`show ${shows.length}, threw ${threw.length}, empty ${empty.length}\n`);
  for (const { name, why } of threw) process.stdout.write(`  threw: ${name}: ${why}\n`);
  for (const { name } of empty) process.stdout.write(`  empty: ${name}\n`);
  for (const name of without) process.stdout.write(`  no cell: ${name}\n`);
}

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    port: { type: 'string' },
    components: { type: 'string' },
    'no-build': { type: 'boolean', default: false },
    picture: { type: 'string' },
  },
});
const [given] = positionals;
if (!given) throw new Error('Say which copy: npx tsx scripts/trySheet.ts <copy>');
const copy = path.resolve(given);
try {
  const components = await componentsOf(path.resolve(values.components ?? copy));
  const port = values.port ? Number(values.port) : (await freePorts(1))[0];
  say(await cellsOf(copy, port, values.picture), components);
  if (!values['no-build']) {
    const { files, holding } = await leftInBuild(copy);
    process.stdout.write(`build: ${files} files, ${holding.length} hold something of the sheet\n`);
    for (const file of holding) process.stdout.write(`  ${file}\n`);
  }
} finally {
  await stopAndWait();
}
