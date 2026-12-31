// Readable, copyable names for screens and elements (SPEC.md section 1b):
// paste one into Claude and the canvas MCP server's resolve_name finds it.

import { deviceOf, type FrameModel, sizeOf } from '../model/board.ts';
import { type EditPages, NO_ROUTES } from '../model/editPages.ts';
import type { TrackedEdit } from '../model/edits.ts';
import type { Size } from '../model/viewport.ts';
import type { NamedThing } from '../shared/names.ts';
import { isMasked } from '../shared/privacy.ts';
import { recordedUnder } from '../shared/privateSelectors.ts';
import type { ElementSelection, Selection } from './selection.ts';

export type { NamedThing };

const MAX_SHORT = 32;

function short(text: string, fallback: string): string {
  const t = text.trim().replace(/\s+/g, ' ');
  if (!t) return fallback;
  return t.length > MAX_SHORT ? `${t.slice(0, MAX_SHORT - 1).trimEnd()}…` : t;
}

/**
 * `Dashboard · /orders · Tablet`, starting with the name people gave it, else
 * the page's title (a variant adds its name: `Dashboard · Roomy · /orders · Tablet`).
 */
export function screenName(frame: FrameModel, title: string | undefined): string {
  const variant = frame.variant ? ` · ${frame.variant.name}` : '';
  return `${short(frame.name || (title ?? ''), 'Screen')}${variant} · ${frame.path} · ${deviceOf(frame).name}`;
}

/** `Recent orders · /orders · Tablet`: the element's text (or tag and first class), page and device. */
export function elementName(text: string, tag: string, classes: string, page: string, device: string): string {
  return `${elementLabel(text, tag, classes)} · ${page} · ${device}`;
}

/** What an element is called without its page: its text, or its tag and first class. Short enough for a list row. */
export function elementLabel(text: string, tag: string, classes: string): string {
  const first = classes.split(/\s+/).find(Boolean);
  // One marked private says nothing but blocks, which are no name.
  return short(isMasked(text) ? '' : text, tag + (first ? `.${first}` : ''));
}

/** The text to name an element by where a person reads it; `text` alone finds it again. */
export const shownText = (el: { text: string; shown?: string }): string => el.shown ?? el.text;

/** The tag an element's html starts with. */
export const tagOf = (html: string): string => /^<(\w+)/.exec(html)?.[1] ?? 'element';

/**
 * The names with each screen's height on the board now: the height its page was fitted to, or the one set, or its
 * device's. Kept apart from `nameIndex` so that a page growing doesn't make every name new, only what is reported.
 */
export function withHeights(names: NamedThing[], frames: FrameModel[], sizes: Record<string, Size>): NamedThing[] {
  const byId = new Map(frames.map((f) => [f.id, f]));
  return names.map((n) => {
    const frame = n.kind === 'screen' && n.frameId ? byId.get(n.frameId) : undefined;
    return frame ? { ...n, height: Math.round(sizeOf(frame, sizes).height) } : n;
  });
}

/** Each set of sizes as a number from 1, in the order the sets first appear on the board; a set of one is no set. */
export function setNumbers(frames: FrameModel[]): Map<string, number> {
  const members = new Map<string, number>();
  for (const f of frames) if (f.sizeSet) members.set(f.sizeSet, (members.get(f.sizeSet) ?? 0) + 1);
  const numbers = new Map<string, number>();
  for (const f of frames) {
    const shared = f.sizeSet !== undefined && (members.get(f.sizeSet) ?? 0) > 1;
    if (f.sizeSet && shared && !numbers.has(f.sizeSet)) numbers.set(f.sizeSet, numbers.size + 1);
  }
  return numbers;
}

/**
 * Every name worth resolving: the screens, the selected element and each
 * edited element. Repeated names get ` (2)`, ` (3)` so each points at one thing.
 */
export function nameIndex(
  frames: FrameModel[],
  titles: Record<string, string>,
  selected: ElementSelection | null,
  edits: TrackedEdit[],
  pages: EditPages = NO_ROUTES,
): NamedThing[] {
  const sets = setNumbers(frames);
  const routed = (page: string) => {
    const route = pages.routeOf(page);
    return route === null ? {} : { route };
  };
  const things: NamedThing[] = frames.map((f) => ({
    name: screenName(f, titles[f.id]),
    kind: 'screen',
    page: f.path,
    device: deviceOf(f).name,
    frameId: f.id,
    ...routed(f.path),
    ...(f.ready && { ready: true }),
    ...(f.variant && { variant: true }),
    ...(f.sizeSet && sets.has(f.sizeSet) && { set: sets.get(f.sizeSet) }),
  }));
  const deviceIn = (frameId: string) => {
    const f = frames.find((x) => x.id === frameId);
    return f ? deviceOf(f).name : 'Any';
  };
  for (const t of edits) {
    // A token's edit is about no element, so there is nothing on a page for resolve_name to point at.
    if (!t.edit.element) continue;
    const { text, selector, page, classes } = t.edit.element;
    const tag = tagOf(t.edit.element.html);
    things.push({
      name: elementName(text, tag, classes, page, deviceIn(t.frameId)),
      kind: 'element',
      page,
      device: deviceIn(t.frameId),
      frameId: frames.some((f) => f.id === t.frameId) ? t.frameId : undefined,
      selector,
      text,
      ...recordedUnder(t.edit.element),
      editId: t.edit.id,
    });
  }
  if (selected && !edits.some((t) => t.elementId === selected.el.id)) {
    const { el } = selected;
    things.push({
      name: selectedName(selected, frames),
      kind: 'element',
      page: el.page,
      device: deviceIn(selected.frameId),
      frameId: selected.frameId,
      selector: el.selector,
      text: el.text,
      ...recordedUnder(el),
    });
  }
  const seen = new Map<string, number>();
  return things.map((t) => {
    const n = (seen.get(t.name) ?? 0) + 1;
    seen.set(t.name, n);
    return n === 1 ? t : { ...t, name: `${t.name} (${n})` };
  });
}

/** The selected element's name, as the panel shows it. */
function selectedName({ frameId, el }: ElementSelection, frames: FrameModel[]): string {
  const f = frames.find((x) => x.id === frameId);
  return elementName(el.text, el.tag, el.classes, el.page, f ? deviceOf(f).name : 'Any');
}

/** The readable name of what's selected, when it's something with one. */
export function selectionName(selection: Selection | null, names: NamedThing[], frames: FrameModel[]): string {
  if (selection?.kind === 'element') {
    const { selector, page } = selection.el;
    const named = names.find((n) => n.kind === 'element' && n.selector === selector && n.page === page);
    return named?.name ?? selectedName(selection, frames);
  }
  if (selection?.kind === 'frame') {
    return names.find((n) => n.kind === 'screen' && n.frameId === selection.id)?.name ?? '';
  }
  return '';
}
