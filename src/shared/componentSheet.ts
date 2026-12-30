// A component sheet (SPEC.md, "The component sheet"): which examples of the project's components one shows, what each
// is called, and the page they are on. Every name comes from the project's source, so it is shown as text. Pure.

import { MAX_COMPONENT_NAME, type Part } from './components.ts';
import { isObject, str } from './guards.ts';

/** One example of a component. */
export interface SheetCell {
  /** The component's id: `src/ui/Button.tsx#Button`. */
  id: string;
  /** What it is called on the sheet: its name, with its file where two have the one name. */
  component: string;
  /** The value of its first variant; null for a component with none. */
  row: string | null;
  /** `default`, or the one state that is on. */
  column: string;
  /** A value as it was read: one that is a number in the code is a string here. */
  props: Record<string, string | true>;
  /** The one that stands for the component on a sheet of them all. */
  each?: true;
  /** Not all of the component's props could be read, so it may take more than is given here. */
  unread?: true;
}

/** Some cells, and how many more there would be. */
export interface SheetCells {
  cells: SheetCell[];
  left: number;
}

/** What is read of a component for its cells. How it's used is only known where it was looked for. */
export interface SheetSource {
  id: string;
  name: string;
  parts: (Pick<Part, 'name' | 'kind' | 'values' | 'fallback'> & Partial<Pick<Part, 'used' | 'inCode' | 'unset'>>)[];
  unread: boolean;
}
type SheetPart = SheetSource['parts'][number];

/** How many examples a component's own sheet has, and how many components are on one of them all. */
export const MAX_CELLS = 40;
export const MAX_EACH = 100;

export const cellName = ({ component, row, column }: Pick<SheetCell, 'component' | 'row' | 'column'>): string =>
  [component, row, column].filter((part) => part !== null).join('/');

const timesUsed = (part: SheetPart, value: string): number => part.used?.find((u) => u.value === value)?.count ?? 0;

/** A variant's value where it isn't what makes the rows: none where the component does without. */
function atDefault(part: SheetPart): string | undefined {
  if (part.fallback !== undefined || part.unset) return undefined;
  const values = part.values ?? [];
  return part.used?.find((u) => values.includes(u.value))?.value ?? values[0];
}

interface Column {
  name: string;
  part: SheetPart | null;
}

const columnsOf = (parts: SheetPart[]): Column[] => [
  { name: 'default', part: null },
  // One that is on by itself would look the same turned on.
  ...parts
    .filter((p) => p.kind === 'state' && p.fallback !== 'true')
    .map((part) => ({ name: part.name === 'default' ? 'default on' : part.name, part })),
];

/** Whether a use is known, or may be, of a row or a column: what is worked out in code may be any. */
const isColumnUsed = ({ part }: Column) => !part || timesUsed(part, 'true') > 0 || !!part.inCode;
const isRowUsed = (part: SheetPart | undefined, value: string | null) =>
  !part || value === null || value === part.fallback || timesUsed(part, value) > 0;

/** `most` of them: the one that stands for all, then those used, then the first, all in the order they came. */
function cut(all: { cell: SheetCell; used: boolean }[], most: number): SheetCell[] {
  const rank = ({ cell, used }: (typeof all)[number]) => (cell.each ? 0 : used ? 1 : 2);
  const kept = new Set([...all].sort((a, b) => rank(a) - rank(b)).slice(0, most));
  return all.filter((one) => kept.has(one)).map((one) => one.cell);
}

/** One component in its variants, down, and its states, across. */
export function cellsOf(source: SheetSource, component = source.name): SheetCells {
  const variants = source.parts.filter((p) => p.kind === 'variant' && p.values?.length);
  const first = variants.at(0);
  const values = first?.values ?? [];
  const short = values.filter((v) => v.length <= MAX_COMPONENT_NAME);
  const rows: (string | null)[] = short.length ? short : [null];
  const stands = first?.fallback !== undefined && short.includes(first.fallback) ? first.fallback : rows[0];
  const others = Object.fromEntries(
    variants.slice(1).flatMap((p) => {
      const value = atDefault(p);
      return value === undefined ? [] : [[p.name, value]];
    }),
  );
  const columns = columnsOf(source.parts);
  const all = rows.flatMap((row) =>
    columns.map((column) => ({
      used: isRowUsed(first, row) && isColumnUsed(column),
      cell: {
        id: source.id,
        component,
        row,
        column: column.name,
        props: {
          ...(first && row !== null && { [first.name]: row }),
          ...others,
          ...(column.part && { [column.part.name]: true as const }),
        },
        ...(row === stands && !column.part && { each: true as const }),
        ...(source.unread && { unread: true as const }),
      },
    })),
  );
  const cells = cut(all, MAX_CELLS);
  return { cells, left: all.length - cells.length + (values.length - short.length) * columns.length };
}

/** What each component is called on a sheet: its name, with its file where another has the same. */
export function labelsOf(list: readonly { id: string; name: string }[]): Map<string, string> {
  const times = new Map<string, number>();
  for (const { name } of list) times.set(name, (times.get(name) ?? 0) + 1);
  return new Map(
    list.map(({ id, name }) => [id, times.get(name) === 1 ? name : `${name} (${id.slice(0, id.lastIndexOf('#'))})`]),
  );
}

/** One example of each component. */
export function oneOfEach(list: readonly SheetSource[], labels = labelsOf(list)): SheetCells {
  const shown = list.slice(0, MAX_EACH);
  const cells = shown.flatMap((one) => cellsOf(one, labels.get(one.id)).cells.filter((c) => c.each));
  return { cells, left: list.length - shown.length };
}

/** The page's two files, relative to the project. One page has every sheet's cells. */
export const SHEET_HTML = 'canvas-sheet.html';
export const SHEET_SCRIPT = 'src/canvas-sheet.tsx';
export const SHEET_FILES: readonly string[] = [SHEET_HTML, SHEET_SCRIPT];

/** What both start with, in a comment: a file of that name without it is someone's own. */
export const SHEET_MARK = 'Made for the canvas (visual-canvas)';

export const isSheetText = (text: string): boolean =>
  ['<!--', '//', '/*'].some((opens) => text.startsWith(`${opens} ${SHEET_MARK}`));

/** Whether a file of the project is one of the page's own. */
export const isSheetFile = (file: string, text: string): boolean => SHEET_FILES.includes(file) && isSheetText(text);

/** Where the page is, under the address the app is served at: for one component, or with one example of each. */
export const sheetPath = (base: string, component: string | null): string =>
  `${base}${SHEET_HTML}${component === null ? '' : `?show=${encodeURIComponent(component)}`}`;

/** A sheet to make, as the tab that asks says it: the server works out the rest from the project. */
export interface SheetAsk {
  /** What the tab knows its run by (`Turn.making`). */
  key: string;
  /** The component's id; null for one example of each. */
  component: string | null;
}

export interface SheetRequest extends SheetAsk {
  title: string;
  /** The examples that aren't on the page yet. */
  cells: SheetCell[];
  /** The page is there already, for these to be added to. */
  exists: boolean;
}

const KEY = /^[\w-]{1,40}$/;
const MAX_ID = 1000;

/** What was asked, from untrusted JSON, or null when it isn't whole. */
export function parseSheetAsk(v: unknown): SheetAsk | null {
  if (!isObject(v) || !str(v.key) || !KEY.test(v.key)) return null;
  const { key, component } = v;
  return component === null || (str(component) && component.length <= MAX_ID) ? { key, component } : null;
}

/** How a sheet can be shown: as Storybook's stories, on a page of the app's own dev server, or not at all. */
export type SheetWay = 'stories' | 'page' | 'none';

export const wayOf = (can: { stories: boolean; page: boolean }): SheetWay =>
  can.stories ? 'stories' : can.page ? 'page' : 'none';

/** The way there is, and why there can be no page where that is the project's own doing. */
export interface SheetCan {
  way: SheetWay;
  why: string | null;
}

/** A sheet as its page stands. */
export interface SheetPlan {
  title: string;
  path: string;
  /** How many examples it has, and how many more there would be. */
  cells: number;
  left: number;
  /** How many of them its page hasn't yet. */
  missing: number;
  /** Why it can have no page. */
  why: string | null;
}

/** What a sheet's page says of its cells, and what the canvas measured of them. */
export interface SheetRead {
  cells: number;
  shown: number;
  /** Those that haven't said yet. */
  waiting: number;
  /** Why the others don't show, the first of them. */
  failed: { cell: string; why: string }[];
}

export const MAX_FAILED = 50;
export const MAX_WHY = 200;
export const MAX_CELL_NAME = 300;
const MOST_CELLS = 100_000;

const isCount = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 0 && (v as number) <= MOST_CELLS;

/** Whether what a page says of its cells adds up. */
export const isSheetRead = (v: unknown): v is SheetRead =>
  isObject(v) &&
  isCount(v.cells) &&
  isCount(v.shown) &&
  isCount(v.waiting) &&
  Array.isArray(v.failed) &&
  v.failed.length <= MAX_FAILED &&
  v.failed.every((f) => isObject(f) && str(f.cell, MAX_CELL_NAME) && str(f.why, MAX_WHY)) &&
  v.shown + v.waiting + v.failed.length <= v.cells;

export const NEEDS_STORYBOOK = 'A sheet needs Storybook in this project.';
