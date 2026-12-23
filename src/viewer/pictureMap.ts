// The file of elements beside a saved picture (shared/elementMap.ts), fetched when it's first wanted, once per screen.
// The file is untrusted: it goes through `parseElementMap`, and one that is missing, unreadable or empty leaves the
// picture as it was, a picture with nothing recorded to inspect.

import { firstChildOf, mapOmitted, parentOf, parseElementMap } from '../shared/elementMap.ts';
import type { ElementSnapshot } from '../shared/protocol.ts';

export type MapState = 'idle' | 'loading' | 'ready' | 'missing';

/** Reads a file's JSON; throws when it can't. */
export type ReadJson = (url: string) => Promise<unknown>;

/** The browser's: the address is relative to the page, as the picture's is. */
async function fetchJson(url: string): Promise<unknown> {
  const res = await fetch(url, { credentials: 'omit', referrerPolicy: 'no-referrer' });
  if (!res.ok) throw new Error(`${res.status}`);
  return res.json();
}

interface Entry {
  state: MapState;
  elements: ElementSnapshot[] | null;
  /** The file says it has no room for some of what was on the picture. */
  cut?: boolean;
  pending: Promise<ElementSnapshot[] | null> | null;
}

/** What each screen's file came to, and a way to hear about a change. */
export class MapLoader {
  private readonly entries = new Map<string, Entry>();
  private readonly listeners = new Set<() => void>();
  private changes = 0;

  constructor(private readonly read: ReadJson = fetchJson) {}

  state(screen: string): MapState {
    return this.entries.get(screen)?.state ?? 'idle';
  }

  elements(screen: string): ElementSnapshot[] | null {
    return this.entries.get(screen)?.elements ?? null;
  }

  /** Whether the screen's file left elements out; false until it's read. */
  cut(screen: string): boolean {
    return !!this.entries.get(screen)?.cut;
  }

  /** Reads the screen's file the first time; every later ask gets that answer. Null when there's nothing to inspect. */
  load(screen: string, url: string | undefined): Promise<ElementSnapshot[] | null> {
    const had = this.entries.get(screen);
    if (had) return had.pending ?? Promise.resolve(had.elements);
    const entry: Entry = { state: url ? 'loading' : 'missing', elements: null, pending: null };
    this.entries.set(screen, entry);
    if (!url) return Promise.resolve(null);
    entry.pending = this.fetch(entry, url);
    this.changed();
    return entry.pending;
  }

  private async fetch(entry: Entry, url: string): Promise<ElementSnapshot[] | null> {
    const parsed = await this.read(url).then(
      (data) => {
        entry.cut = mapOmitted(data) > 0;
        return parseElementMap(data);
      },
      () => null,
    );
    entry.elements = parsed?.length ? parsed : null;
    entry.state = entry.elements ? 'ready' : 'missing';
    entry.pending = null;
    this.changed();
    return entry.elements;
  }

  private changed(): void {
    this.changes++;
    for (const l of this.listeners) l();
  }

  /** For `useSyncExternalStore`. */
  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  /** Changes so far: a new number whenever any screen's state moves. */
  version = (): number => this.changes;
}

/** `false` once a picture's file turned out unusable; `undefined` while that isn't known. */
export const recordedOf = (state: MapState): boolean | undefined => (state === 'missing' ? false : undefined);

/** The element the panel's Parent or First child button goes to, or null when there isn't one. */
export function walkTo(
  elements: ElementSnapshot[],
  from: ElementSnapshot,
  to: 'select-parent' | 'select-child',
): ElementSnapshot | null {
  return to === 'select-parent' ? parentOf(elements, from) : firstChildOf(elements, from);
}

/** What a click on a picture waits through: which click it was, and what was picked or started then. */
export interface PickMoment {
  turn: number;
  tool: string;
  element: unknown;
  draft: unknown;
}

/**
 * Whether a click on a picture still counts once its file has come: it's the latest click, the tool is still the one
 * it was made with, and nothing was picked or started meanwhile, in a page or on another picture.
 */
export const pickStands = (then: PickMoment, now: PickMoment, tool: string): boolean =>
  now.turn === then.turn && now.tool === tool && now.element === then.element && now.draft === then.draft;
