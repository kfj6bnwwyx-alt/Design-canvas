// Reading the other instances of a component in the screens: before Claude applies a change to one place, so that what
// else changed can be told, and after the check of any change to a component (otherInstances.ts says what it comes to).

import { reachPlace } from '../shared/componentReach.ts';
import type { ComponentDetail } from '../shared/components.ts';
import type { FrameModel } from './board.ts';
import { type EditPages, NO_ROUTES } from './editPages.ts';
import { onPage, type TrackedEdit } from './edits.ts';
import {
  changedToo,
  changedTooReason,
  differing,
  expectedOn,
  type Instance,
  judged,
  othersNote,
} from './otherInstances.ts';
import type { MeasureAt, OthersMeasured } from './otherReads.ts';

export interface OthersDeps {
  frames: readonly FrameModel[];
  connected: Record<string, boolean>;
  /** Which addresses are one page for edits. */
  routes?: EditPages;
  /** Ask a screen; null where it doesn't answer. */
  ask: (frameId: string, msg: Omit<MeasureAt, 'type' | 'requestId'>) => Promise<OthersMeasured | null>;
  /** The component as the code has it now, for where an edit moved its lines. */
  detail?: (id: string) => Promise<ComponentDetail | 'gone' | null>;
}

type Reads = Map<string, Instance[]>;

const tagOf = (html: string): string | null => /^<([a-z][a-z0-9-]*)/i.exec(html)?.[1]?.toLowerCase() ?? null;

async function rangeOf(t: TrackedEdit, { detail }: OthersDeps) {
  const reach = t.edit.componentReach;
  if (!detail || !reach) return undefined;
  const now = await detail(`${reach.file}#${reach.name}`);
  return now && now !== 'gone' ? { file: now.file, from: now.line, to: now.end } : undefined;
}

/** What each screen of the edit's group has at the element's place, the element itself left out. */
async function readOthers(t: TrackedEdit, deps: OthersDeps, range?: MeasureAt['range']): Promise<Reads> {
  const { element } = t.edit;
  const place = reachPlace(t.edit);
  const tag = element && tagOf(element.html);
  if (!element || place === null || !tag) return new Map();
  const { selector, text, html } = element;
  const shown = deps.frames.filter((f) => deps.connected[f.id] && (t.group ? f.id === t.group : !f.variant));
  const asked = shown.map(async (f) => {
    const want = expectedOn(t, f);
    if (!Object.keys(want).length) return null;
    const here = onPage(t, f.path, deps.routes ?? NO_ROUTES);
    const said = await deps.ask(f.id, {
      place,
      tag,
      want,
      ...(range && { range }),
      ...(here && { not: { selector, text, html } }),
    });
    return said && ([f.id, said.instances] as const);
  });
  return new Map((await Promise.all(asked)).filter((read) => read !== null));
}

/** How the others are before an edit is applied, kept by edit until it is judged. */
export class Baselines {
  private readonly taken = new Map<string, { key: string; reads: Promise<Reads> }>();

  /** Read them once for each thing asked for; an edit that isn't judged by them is let go. */
  note(t: TrackedEdit, edits: readonly TrackedEdit[], deps: OthersDeps): void {
    if (judged(t, edits) !== 'one') return void this.taken.delete(t.edit.id);
    const key = JSON.stringify(t.edit.changes);
    if (this.taken.get(t.edit.id)?.key === key) return;
    this.taken.set(t.edit.id, { key, reads: readOthers(t, deps) });
  }

  of(t: TrackedEdit): Promise<Reads> | null {
    const had = this.taken.get(t.edit.id);
    return had && had.key === JSON.stringify(t.edit.changes) ? had.reads : null;
  }
}

/** What the others add to the check of an edit that landed: a note, or why it failed after all. */
export interface OthersSay {
  note?: string;
  failed?: string;
}

/** How long screens that haven't taken the change yet are given before others are said to differ. */
const SETTLE_FOR = 3000;
const AGAIN = 500;

async function saidOfEvery(t: TrackedEdit, deps: OthersDeps, range: MeasureAt['range']): Promise<OthersSay> {
  const until = Date.now() + SETTLE_FOR;
  for (;;) {
    const reads = await readOthers(t, deps, range);
    const others = differing(
      [...reads].map(([id, instances]) => ({
        want: expectedOn(t, deps.frames.find((f) => f.id === id) as FrameModel),
        instances,
      })),
    );
    const note = othersNote(others);
    if (!note || Date.now() >= until) return note ? { note } : {};
    await new Promise((r) => setTimeout(r, AGAIN));
  }
}

async function saidOfOne(t: TrackedEdit, deps: OthersDeps, before: Promise<Reads> | null, range: MeasureAt['range']) {
  if (!before) return {};
  const [was, now] = [await before, await readOthers(t, deps, range)];
  let changed = 0;
  for (const [id, after] of now) {
    const frame = deps.frames.find((f) => f.id === id);
    const had = was.get(id);
    if (frame && had) changed += changedToo(expectedOn(t, frame), had, after);
  }
  return changed ? { failed: changedTooReason(changed) } : {};
}

export async function lookAtOthers(
  t: TrackedEdit,
  edits: readonly TrackedEdit[],
  baselines: Baselines,
  deps: OthersDeps,
): Promise<OthersSay> {
  const reach = judged(t, edits);
  if (!reach) return {};
  const range = await rangeOf(t, deps);
  return reach === 'every' ? saidOfEvery(t, deps, range) : saidOfOne(t, deps, baselines.of(t), range);
}
