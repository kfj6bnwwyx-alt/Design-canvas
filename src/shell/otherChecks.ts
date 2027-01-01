// Reading the other instances of a component in the screens: before Claude applies a change to one use, so that what
// else changed can be told, and after the check of any change to a component (otherInstances.ts says what it comes to).

import { deviceOf, type FrameModel } from '../model/board.ts';
import { type EditPages, NO_ROUTES } from '../model/editPages.ts';
import { onPage, type TrackedEdit } from '../model/edits.ts';
import { reachPlace } from '../shared/componentReach.ts';
import { type ComponentDetail, tagsWritten } from '../shared/components.ts';
import { draftSlug } from '../shared/drafts.ts';
import {
  besideIt,
  differing,
  expectedOn,
  heldOn,
  judged,
  type Moves,
  movesOf,
  notCompared,
  type OthersSay,
  type ScreenOthers,
  saidOfEvery,
  saidOfOne,
  type Written,
} from './otherInstances.ts';
import type { MeasureAt, OthersMeasured } from './otherReads.ts';

export type { OthersSay } from './otherInstances.ts';

export interface OthersDeps {
  frames: readonly FrameModel[];
  connected: Record<string, boolean>;
  /** Which addresses are one page for edits. */
  routes?: EditPages;
  /** Whether a screen's page said it has none of them: at rest, it has nothing to compare. */
  hasNone?: (t: TrackedEdit, f: FrameModel) => boolean;
  /** Ask a screen; null where it doesn't answer. */
  ask: (frameId: string, msg: Omit<MeasureAt, 'type' | 'requestId'>) => Promise<OthersMeasured | null>;
  /** The component as the code has it now, for where an edit moved its lines. */
  detail?: (id: string) => Promise<ComponentDetail | 'gone' | null>;
  /** Whether an edit is in the source and checked. */
  inSource?: (t: TrackedEdit) => boolean;
  /** The files written since the edit was sent; null where they aren't all known. */
  filesSince?: (t: TrackedEdit) => string[] | null;
}

/** One screen's answer: null where it gave none, and `live` false where it couldn't be asked. */
interface Read {
  frame: FrameModel;
  live: boolean;
  said: OthersMeasured | null;
}

const tagOf = (html: string): string | null => /^<([a-z][a-z0-9-]*)/i.exec(html)?.[1]?.toLowerCase() ?? null;

/** What a screen's reading is kept by: at another page or size it is another. */
const keyOf = (f: FrameModel): string => JSON.stringify([f.id, f.path, deviceOf(f).name]);

/** The screens an edit's others may show in: its group's, but no draft, which no component of the project is in. */
const screensOf = (t: TrackedEdit, { frames, connected, hasNone }: OthersDeps): FrameModel[] =>
  frames.filter(
    (f) =>
      (t.group ? f.id === t.group : !f.variant) &&
      draftSlug(f.path) === null &&
      (connected[f.id] || !hasNone?.(t, f)) &&
      Object.keys(expectedOn(t, f)).length > 0,
  );

/** How to ask one screen about them, or null for an edit with no place or no tag. */
function askOf(t: TrackedEdit, f: FrameModel, edits: readonly TrackedEdit[], deps: OthersDeps) {
  const { element } = t.edit;
  const place = reachPlace(t.edit);
  const tag = element && tagOf(element.html);
  if (!element || place === null || !tag) return null;
  const routes = deps.routes ?? NO_ROUTES;
  const anchor = ({ edit }: TrackedEdit) => {
    const { selector, text, html } = edit.element as NonNullable<typeof element>;
    return { selector, text, html };
  };
  const owns = besideIt(t, edits, 'one').filter((e) => onPage(e, f.path, routes));
  return {
    place,
    tag,
    html: element.html,
    want: expectedOn(t, f),
    ...(onPage(t, f.path, routes) && { not: anchor(t) }),
    ...(owns.length && { owns: owns.slice(0, MAX_OWNS).map(anchor) }),
  };
}

/** The most elements with a change of their own a screen is told of. */
export const MAX_OWNS = 50;

type Asking = NonNullable<ReturnType<typeof askOf>>;

async function readAll(
  t: TrackedEdit,
  edits: readonly TrackedEdit[],
  deps: OthersDeps,
  more: Partial<Asking> & Pick<MeasureAt, 'range'> = {},
): Promise<Read[]> {
  return Promise.all(
    screensOf(t, deps).map(async (frame) => {
      const live = !!deps.connected[frame.id];
      const asked = live ? askOf(t, frame, edits, deps) : null;
      return { frame, live, said: asked && (await deps.ask(frame.id, { ...asked, ...more })) };
    }),
  );
}

/** The same after it was applied: where the edited element is written now is what its others are found by. */
async function readAfter(t: TrackedEdit, edits: readonly TrackedEdit[], deps: OthersDeps, range?: MeasureAt['range']) {
  const reads = await readAll(t, edits, deps, range && { range });
  const now = reads.find((r) => r.said?.at)?.said?.at;
  return now && now !== reachPlace(t.edit) ? readAll(t, edits, deps, { place: now }) : reads;
}

const screens = (n: number): string => `${n} screen${n === 1 ? '' : 's'}`;

/** Why some of the others weren't compared, from what the screens said of them. */
function whyNot(reads: Read[]): string[] {
  const live = reads.filter((r) => r.live);
  const silent = live.filter((r) => !r.said).length;
  const asleep = reads.length - live.length;
  return [
    ...(silent ? [`${screens(silent)} didn’t answer`] : []),
    ...(asleep ? [`${screens(asleep)} ${asleep === 1 ? 'wasn’t' : 'weren’t'} live`] : []),
    ...(live.some((r) => r.said?.lost) ? ['their line moved, and which is theirs now isn’t certain'] : []),
    ...(live.some((r) => r.said?.more) ? ['only the first 50 on a page are'] : []),
  ];
}

/** How often a screen that doesn't answer is asked how the others are before an edit is applied. */
const TRIES = 3;

interface Taken {
  key: string;
  screens: Map<string, Promise<OthersMeasured | null>>;
}

/** How the others are before an edit is applied, kept by edit and screen until it is judged. */
export class Baselines {
  private readonly taken = new Map<string, Taken>();

  /**
   * Read each screen once for each thing asked for, as it comes: one that connects later, or shows another page, is read
   * then. An edit that isn't judged by them is let go.
   */
  note(t: TrackedEdit, edits: readonly TrackedEdit[], deps: OthersDeps): void {
    if (judged(t, edits, deps.inSource) !== 'one') return void this.taken.delete(t.edit.id);
    const taken = this.takenFor(t, this.keyFor(t, edits, deps));
    for (const frame of screensOf(t, deps)) {
      const key = keyOf(frame);
      const asked = deps.connected[frame.id] && !taken.screens.has(key) && askOf(t, frame, edits, deps);
      if (asked)
        taken.screens.set(
          key,
          this.read(taken, key, () => deps.ask(frame.id, asked)),
        );
    }
  }

  /** What each screen said, by `keyOf`. */
  async of(t: TrackedEdit, edits: readonly TrackedEdit[], deps: OthersDeps): Promise<Map<string, OthersMeasured>> {
    const taken = this.taken.get(t.edit.id);
    const found = new Map<string, OthersMeasured>();
    if (taken?.key !== this.keyFor(t, edits, deps)) return found;
    for (const [key, reading] of taken.screens) {
      const said = await reading;
      if (said) found.set(key, said);
    }
    return found;
  }

  private takenFor(t: TrackedEdit, key: string): Taken {
    const had = this.taken.get(t.edit.id);
    if (had?.key === key) return had;
    const taken: Taken = { key, screens: new Map() };
    this.taken.set(t.edit.id, taken);
    return taken;
  }

  /** What is asked for and of what, and which changes to every one the others had taken when they were read. */
  private keyFor(t: TrackedEdit, edits: readonly TrackedEdit[], { inSource = () => false }: OthersDeps): string {
    const done = besideIt(t, edits, 'every').filter(inSource);
    return JSON.stringify([
      t.edit.changes,
      t.edit.element?.selector,
      reachPlace(t.edit),
      done.map((e) => [e.edit.id, e.edit.changes]),
    ]);
  }

  /** One that never answers is forgotten, so that the next look asks it again. */
  private async read(
    taken: Taken,
    key: string,
    ask: () => Promise<OthersMeasured | null>,
  ): Promise<OthersMeasured | null> {
    for (let n = 0; n < TRIES; n++) {
      const said = await ask();
      if (said) return said;
    }
    taken.screens.delete(key);
    return null;
  }
}

/** How long screens that haven't taken the change yet are given before others are said to differ. */
const SETTLE_FOR = 3000;
const AGAIN = 500;
/** The same before the others are said to have stayed as they were. */
const STAYED_FOR = 1000;

const pause = () => new Promise((r) => setTimeout(r, AGAIN));

/** Look until `done`, or until the time is up. */
async function until<T>(ms: number, look: () => Promise<T>, done: (seen: T) => boolean): Promise<T> {
  const end = Date.now() + ms;
  for (;;) {
    const seen = await look();
    if (done(seen) || Date.now() >= end) return seen;
    await pause();
  }
}

interface Looking {
  t: TrackedEdit;
  edits: readonly TrackedEdit[];
  deps: OthersDeps;
  detail: ComponentDetail | null;
}

const rangeOf = ({ detail }: Looking): MeasureAt['range'] =>
  detail ? { file: detail.file, from: detail.line, to: detail.end } : undefined;

/** What one screen's answer says of the others under a change to every one. */
function ofEvery({ t, edits, deps }: Looking, { frame, said }: Read): ScreenOthers {
  // Another change of the same for every one, not yet in the source, is previewed on them.
  const previewed = besideIt(t, edits, 'every').some((e) => !deps.inSource?.(e));
  return {
    want: expectedOn(t, frame),
    instances: said?.instances ?? [],
    ...(!previewed && { was: heldOn(t, frame) }),
    ...(onPage(t, frame.path, NO_ROUTES) && { shown: true }),
  };
}

async function lookAtEvery(l: Looking): Promise<OthersSay> {
  const { t, edits, deps } = l;
  const seen = await until(
    SETTLE_FOR,
    async () => {
      const reads = await readAfter(t, edits, deps, rangeOf(l));
      return differing(
        reads.map((r) => ofEvery(l, r)),
        whyNot(reads),
      );
    },
    (d) => d.differ === 0,
  );
  return saidOfEvery(seen);
}

/** What became of the others in all the screens, and why some can't be told of. */
function movesIn(t: TrackedEdit, reads: Read[], before: Map<string, OthersMeasured>) {
  const all: Moves = { compared: 0, changed: [], strayed: [], had: 0, own: 0 };
  const why = new Set(whyNot(reads));
  for (const { frame, said } of reads) {
    if (!said || said.lost) continue;
    const was = before.get(keyOf(frame));
    // With none there now there is nothing to say of how they were.
    if (!was && said.instances.length) why.add('how they were before isn’t known');
    const moves = was && movesOf(expectedOn(t, frame), was.instances, said.instances);
    if (moves === null) why.add('there are more or fewer of them than before');
    if (!moves) continue;
    all.compared += moves.compared;
    all.had += moves.had;
    all.own += moves.own;
    all.changed.push(...moves.changed);
    all.strayed.push(...moves.strayed);
  }
  return { all, why: [...why] };
}

/** Where a change to one was written, as far as that is certain: the files are heard of a moment after they change. */
async function writtenFor({ t, deps, detail }: Looking, reads: Read[]): Promise<Written> {
  const usedIn = reads.find((r) => r.said?.usedIn)?.said?.usedIn;
  const file = t.edit.componentReach?.file;
  const files = await until(
    STAYED_FOR,
    async () => deps.filesSince?.(t) ?? null,
    (f) => f === null || f.length > 0,
  );
  const alone = !!files?.length && files.every((f) => f === file);
  // Of a component written once in all the code, every other is that same use.
  const several = !!detail && !detail.partial && !detail.usedInside && tagsWritten(detail) > 1;
  const certain = alone && several;
  return { ...(usedIn && { usedIn }), ...(certain && { only: file }) };
}

async function lookAtOne(l: Looking, baselines: Baselines): Promise<OthersSay> {
  const { t, edits, deps } = l;
  const before = await baselines.of(t, edits, deps);
  const { reads, all, why } = await until(
    STAYED_FOR,
    async () => {
      const found = await readAfter(t, edits, deps, rangeOf(l));
      return { reads: found, ...movesIn(t, found, before) };
    },
    (seen) =>
      (seen.all.changed.length > 0 && !seen.all.strayed.length) || !seen.reads.some((r) => r.said?.instances.length),
  );
  const written = all.changed.length || all.strayed.length ? await writtenFor(l, reads) : {};
  return saidOfOne(t.edit.componentReach?.name ?? '', all, why, written);
}

export async function lookAtOthers(
  t: TrackedEdit,
  edits: readonly TrackedEdit[],
  baselines: Baselines,
  deps: OthersDeps,
): Promise<OthersSay> {
  const how = judged(t, edits, deps.inSource);
  const reach = t.edit.componentReach;
  if (!how || !reach) return {};
  if (typeof how === 'object') return { note: notCompared({ why: [how.why], compared: 0 }) };
  const now = (await deps.detail?.(`${reach.file}#${reach.name}`)) ?? null;
  const l: Looking = { t, edits, deps, detail: now === 'gone' ? null : now };
  return how === 'every' ? lookAtEvery(l) : lookAtOne(l, baselines);
}
