// Component sheets, as the project stands: how one can be shown, which examples it has, and which of them its page
// hasn't yet (SPEC.md "The component sheet"). The page is Claude's to write; nothing here writes.

import fs from 'node:fs/promises';
import path from 'node:path';
import {
  cellName,
  cellsOf,
  isSheetText,
  labelsOf,
  NEEDS_STORYBOOK,
  oneOfEach,
  SHEET_FILES,
  SHEET_SCRIPT,
  type SheetAsk,
  type SheetCan,
  type SheetCells,
  type SheetPlan,
  type SheetRequest,
  sheetPath,
  wayOf,
} from '../../src/shared/componentSheet.ts';
import type { Story } from '../../src/shared/stories.ts';
import { readOwnFile } from '../ownFile.ts';
import type { ComponentReader } from './componentReader.ts';
import { listable } from './listOf.ts';
import { sheetPlace } from './sheetBuild.ts';

const MAX_SHEET = 2 * 1024 * 1024;

/** What is at the page's paths: its script's text, '' where it is to be made whole, or the file that is someone's own. */
type OnDisk = { script: string } | { foreign: string };

/** What a sheet of `component` has, by the files as they are. */
interface Whole extends SheetPlan {
  request: Omit<SheetRequest, 'key' | 'component'>;
}

const isWritten = (script: string, name: string): boolean =>
  [JSON.stringify(name), `'${name}'`, `\`${name}\``].some((quoted) => script.includes(quoted));

export class ComponentSheets {
  constructor(
    private readonly root: string,
    private readonly reader: Pick<ComponentReader, 'project' | 'detail' | 'sources'>,
    private readonly stories: () => Promise<Story[]>,
    /** The screens show a dev server on this machine, which serves what is written here. */
    private readonly local: boolean,
  ) {}

  async way(): Promise<SheetCan> {
    if ((await this.stories()).length) return { way: wayOf({ stories: true, page: false }), why: null };
    const page = await this.page();
    return { way: wayOf({ stories: false, page: 'base' in page }), why: 'why' in page ? page.why : null };
  }

  /** What a sheet of one component, or of one example of each, would have; null for one that isn't there. */
  async plan(component: string | null): Promise<SheetPlan | null> {
    const whole = await this.whole(component);
    if (!whole) return null;
    const { request: _, ...plan } = whole;
    return plan;
  }

  /** What Claude is asked for, or why it can't be. */
  async request({ key, component }: SheetAsk): Promise<SheetRequest | string> {
    const whole = await this.whole(component);
    if (!whole) return 'That component isn’t in the project.';
    if (whole.why !== null) return whole.why;
    return whole.missing ? { key, component, ...whole.request } : 'The sheet already has all of these.';
  }

  private async whole(component: string | null): Promise<Whole | null> {
    const { index } = await this.reader.project();
    const labels = labelsOf(listable(index));
    const label = component === null ? null : labels.get(component);
    if (label === undefined) return null;
    const found = await this.cells(component, label, labels);
    if (!found) return null;
    const page = await this.page();
    const script = 'why' in page ? '' : page.script;
    const missing = found.cells.filter((cell) => !isWritten(script, cellName(cell)));
    const title = label === null ? 'Component sheet' : `${label} sheet`;
    return {
      title,
      path: sheetPath('why' in page ? '/' : page.base, label),
      cells: found.cells.length,
      left: found.left,
      missing: missing.length,
      why: 'why' in page ? (page.why ?? NEEDS_STORYBOOK) : null,
      request: { title, cells: missing, exists: script !== '' },
    };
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

  /** The page: where it is or would be, and its script; or why there can't be one, null where that goes without saying. */
  private async page(): Promise<{ base: string; script: string } | { why: string | null }> {
    const place = this.local ? await sheetPlace(this.root) : { why: null };
    if ('why' in place) return place;
    const { index, takesSheet } = await this.reader.project();
    if (takesSheet.length) {
      return { why: `${takesSheet[0]} takes in every script by a pattern, so a sheet would ship with the app.` };
    }
    if (!index.complete) {
      return { why: 'Not all of this project’s source could be read, so the canvas can’t tell what its build takes.' };
    }
    const there = await this.onDisk();
    if ('script' in there) return { base: place.base, script: there.script };
    return { why: `${there.foreign} is already in the project and isn’t the canvas’s, so it is left alone.` };
  }

  private async onDisk(): Promise<OnDisk> {
    const texts = await Promise.all(SHEET_FILES.map((file) => this.textOf(file)));
    const foreign = SHEET_FILES.find((_, i) => texts[i] !== null && !isSheetText(texts[i]));
    if (foreign !== undefined) return { foreign };
    return { script: texts.includes(null) ? '' : (texts[SHEET_FILES.indexOf(SHEET_SCRIPT)] ?? '') };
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
