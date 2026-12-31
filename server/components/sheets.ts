// Component sheets, as the project stands: how one can be shown, which examples it has, and what its page is still
// without (SPEC.md "The component sheet"). The page is Claude's to write; nothing here writes.

import fs from 'node:fs/promises';
import path from 'node:path';
import {
  ALL_PAGE,
  type AskedCell,
  cellName,
  cellsOf,
  isSheetText,
  isWhole,
  labelsOf,
  MAX_WHY,
  NEEDS_STORYBOOK,
  oneOfEach,
  pageFile,
  pagesOf,
  SHEET_FOLDER,
  SHEET_SCRIPT,
  type SheetAsk,
  type SheetCan,
  type SheetCells,
  type SheetPlan,
  type SheetRequest,
  sheetPath,
} from '../../src/shared/componentSheet.ts';
import { gitIgnores } from '../detect/gitignore.ts';
import { readOwnFile } from '../ownFile.ts';
import type { StoryRead } from '../stories.ts';
import type { ComponentReader } from './componentReader.ts';
import { listable } from './listOf.ts';
import { sheetPlace } from './sheetBuild.ts';
import { entriesIn, goneFrom, isFrom, type SheetEntry } from './sheetEntries.ts';
import type { NotServed } from './sheetServer.ts';

const MAX_SHEET = 2 * 1024 * 1024;
/** The most that is asked for at once, in characters. What is left stays missing, to be asked for next. */
const MAX_ASKED = 100_000;

/** What the canvas knows of the app it shows. */
export interface SheetHost {
  stories: () => Promise<StoryRead>;
  /** Why it wouldn't serve a page of the project; a null `why` where it is no dev server on this machine. */
  whyNotServed: (base: string) => Promise<NotServed | { why: null } | null>;
}

/** Why there can be no page: null where that goes without saying. */
type NoPage = { why: string | null; again?: true };

/** The script, '' where it is to be made, and whether the page that was asked about is there. */
interface OnDisk {
  base: string;
  script: string;
  paged: boolean;
}

interface Whole extends SheetPlan {
  all: AskedCell[];
  request: Omit<SheetRequest, 'key' | 'component'>;
}

/** A component and what its options are drawn of. */
export interface Examples {
  name: string;
  file: string;
  path: string;
  cells: AskedCell[];
}

/** As many from the start as there is room for. */
function within<T>(list: T[], room: number): T[] {
  let used = 0;
  const past = list.findIndex((one) => {
    used += JSON.stringify(one).length + 1;
    return used > room;
  });
  return past < 0 ? list : list.slice(0, past);
}

const fileOf = (id: string): string => id.slice(0, id.lastIndexOf('#'));

/** Whether an example is in the script as the project has it now: drawn from its own file, and marked as it should be. */
function isWritten(cell: AskedCell, entries: SheetEntry[]): boolean {
  const own = entries.filter((e) => e.name === cell.name);
  return (
    own.length > 0 &&
    own.every(
      (e) =>
        e.component === cell.component &&
        e.page === cell.page &&
        e.unread === !!cell.unread &&
        isFrom(e, fileOf(cell.id)),
    )
  );
}

/** What keeps the script from running, in a sentence: Vite serves none of it with one of its files gone. */
function brokenBy(gone: string[], entries: SheetEntry[]): string | null {
  if (!gone.length) return null;
  const whose = entries.find((e) => e.file === gone[0])?.component;
  const more = gone.length > 1 ? `, and ${gone.length - 1} more of its files are gone` : '';
  return `The sheet’s page can’t open: ${whose ? `${whose} is no longer at ${gone[0]}` : `${gone[0]} is gone`}${more}.`.slice(
    0,
    MAX_WHY,
  );
}

export class ComponentSheets {
  constructor(
    private readonly root: string,
    private readonly reader: Pick<ComponentReader, 'project' | 'detail' | 'sources'>,
    private readonly host: SheetHost,
  ) {}

  async way(): Promise<SheetCan> {
    const { storybook, why } = await this.host.stories();
    if (storybook) return { way: 'stories', why: null };
    if (storybook === null) {
      return {
        way: 'none',
        why: `The canvas couldn’t read the app’s stories: ${why ?? 'it didn’t answer'}.`,
        again: true,
      };
    }
    const page = await this.page(null);
    return 'why' in page ? { way: 'none', ...page } : { way: 'page', why: null };
  }

  /** What a sheet of one component, or of one example of each, would have; null for one that isn't there. */
  async plan(component: string | null): Promise<SheetPlan | null> {
    const whole = await this.whole(component);
    if (!whole) return null;
    const { request: _, all: __, ...plan } = whole;
    return plan;
  }

  /** Every example of a component, for drawing options of it, and where its sheet is or would be; null for one that isn't there. */
  async examples(component: string): Promise<Examples | null> {
    const [detail, whole] = [await this.reader.detail(component), await this.whole(component)];
    if (!detail || !whole) return null;
    return { name: detail.name, file: detail.file, path: whole.path, cells: within(whole.all, MAX_ASKED) };
  }

  /** The component whose own sheet a page is, by the page's name (`sheetAt`); null where it is none's now. */
  async componentOf(page: string): Promise<string | null> {
    const { index } = await this.reader.project();
    return [...pagesOf(labelsOf(listable(index)))].find(([, name]) => name === page)?.[0] ?? null;
  }

  /** What Claude is asked for, or why it can't be. */
  async request({ key, component }: SheetAsk): Promise<SheetRequest | string> {
    const whole = await this.whole(component);
    if (!whole) return 'That component isn’t in the project.';
    if (whole.why !== null) return whole.why;
    return isWhole(whole) ? 'The sheet already has all of these.' : { key, component, ...whole.request };
  }

  private async whole(component: string | null): Promise<Whole | null> {
    const { index } = await this.reader.project();
    const labels = labelsOf(listable(index));
    const label = component === null ? null : labels.get(component);
    if (label === undefined) return null;
    const found = await this.cells(component, label, labels);
    if (!found) return null;
    const pages = pagesOf(labels);
    const cells = found.cells.map((cell) => ({ name: cellName(cell), page: pages.get(cell.id) ?? '', ...cell }));
    const page = (component === null ? ALL_PAGE : pages.get(component)) ?? '';
    const on = await this.page(page);
    const there = 'why' in on ? { base: '/', script: '', paged: false } : on;
    const entries = entriesIn(there.script);
    const gone = await goneFrom(this.root, there.script);
    const missing = cells.filter((cell) => !isWritten(cell, entries));
    const out = this.toTakeOut(entries, { cells, missing, label, labels, gone });
    const title = label === null ? 'Component sheet' : `${label} sheet`;
    const where = { title, path: sheetPath(there.base, page) };
    const asked = within(missing, MAX_ASKED);
    return {
      ...where,
      all: cells,
      cells: cells.length,
      names: cells.map((cell) => cell.name),
      left: found.left,
      missing: missing.length,
      out: out.length,
      broken: brokenBy(gone, entries),
      paged: there.paged,
      newFolder: !('why' in on) && (await this.isNewFolder()),
      why: 'why' in on ? (on.why ?? NEEDS_STORYBOOK) : null,
      request: {
        ...where,
        page,
        cells: asked,
        out: within(out, MAX_ASKED / 4),
        exists: there.script !== '',
        paged: there.paged,
      },
    };
  }

  /** The names of the examples the project no longer has: of no component of its, of a file that is gone, or no longer one of this one's. */
  private toTakeOut(
    entries: SheetEntry[],
    is: { cells: AskedCell[]; missing: AskedCell[]; label: string | null; labels: Map<string, string>; gone: string[] },
  ): string[] {
    const known = new Set(is.labels.values());
    const [wanted, rewritten] = [is.cells, is.missing].map((cells) => new Set(cells.map((cell) => cell.name)));
    const isOut = ({ name, component, file }: SheetEntry) =>
      !known.has(component) ||
      (file !== null && is.gone.includes(file)) ||
      (component === is.label && !wanted.has(name));
    return [...new Set(entries.filter((e) => isOut(e) && !rewritten.has(e.name)).map((e) => e.name))];
  }

  private async cells(
    id: string | null,
    label: string | null,
    labels: Map<string, string>,
  ): Promise<SheetCells | null> {
    if (id === null) return oneOfEach(await this.reader.sources(), labels);
    const detail = await this.reader.detail(id);
    return detail && cellsOf(detail, label ?? undefined);
  }

  /** Where a page is or would be, and what is there; or why there can't be one. With null, only whether there can. */
  private async page(page: string | null): Promise<OnDisk | NoPage> {
    const place = await sheetPlace(this.root);
    if ('why' in place) return place;
    const { index, takesSheet } = await this.reader.project();
    if (takesSheet.length) {
      return {
        why: `${takesSheet[0]} may take in the hidden folder ${SHEET_FOLDER}, so a sheet would ship with the app.`,
      };
    }
    if (!index.complete) {
      return { why: 'Not all of this project’s source could be read, so the canvas can’t tell what its build takes.' };
    }
    const there = await this.onDisk(page);
    if ('foreign' in there) {
      return { why: `${there.foreign} is already in the project and isn’t the canvas’s, so it is left alone.` };
    }
    return (await this.host.whyNotServed(place.base)) ?? { base: place.base, ...there };
  }

  private async onDisk(page: string | null): Promise<Omit<OnDisk, 'base'> | { foreign: string }> {
    const folder = await fs.lstat(path.join(this.root, SHEET_FOLDER)).catch(() => null);
    if (folder && !folder.isDirectory()) return { foreign: SHEET_FOLDER };
    const files = [SHEET_SCRIPT, ...(page === null ? [] : [pageFile(page)])];
    const texts = await Promise.all(files.map((file) => this.textOf(file)));
    const foreign = files.find((_, i) => texts[i] !== null && !isSheetText(texts[i]));
    return foreign !== undefined ? { foreign } : { script: texts[0] ?? '', paged: typeof texts[1] === 'string' };
  }

  /** Whether writing a page adds a folder that git would take in, by the project's own .gitignore. */
  private async isNewFolder(): Promise<boolean> {
    const isThere = await fs.lstat(path.join(this.root, SHEET_FOLDER)).catch(() => null);
    if (isThere) return false;
    const ignored = await readOwnFile(this.root, path.join(this.root, '.gitignore')).catch(() => null);
    return !gitIgnores(ignored ?? '')(SHEET_FOLDER, true);
  }

  /** Null for no file. One that can't be read as the project's own (a link, one too large) is someone's own: ''. */
  private async textOf(file: string): Promise<string | null> {
    const at = path.join(this.root, file);
    const isThere = await fs.lstat(at).then(
      () => true,
      () => false,
    );
    return isThere ? ((await readOwnFile(this.root, at, MAX_SHEET).catch(() => null)) ?? '') : null;
  }
}
