// A page that was never loaded again can't show an edit Claude applied (a static file server has no live reload), and
// then verification reads the old value. Before failing, the screen is reloaded once and looked at again, unless that
// would be unsafe; and a failure says whether the page was reloaded, so it isn't read as the edit not landing.

/** One thing wrong in one screen. */
export interface Finding {
  frameId: string;
  problem: string;
  /** The screen is on another address of the edit's param route: this one (siblingChecks.ts). */
  sibling?: string;
  /** The property that differs, and what the page has for it. */
  prop?: string;
  got?: string;
  /** The page answered that the element isn't on it. */
  missing?: true;
  /** A class under a variant holds the property in that screen, so the change can't be seen there. */
  hidden?: true;
}

/** What verification may do to a screen's page, and what it knows of it. */
export interface Pages {
  /** How many times the page has loaded (`pageLoads.count`). */
  loads: (frameId: string) => number;
  /**
   * How many times the page has changed its own stylesheets (`styleChanges.count`): a hot update swaps one with no new
   * hello. Absent where nothing is known of it, and then a page is told from the loads alone.
   */
  styles?: (frameId: string) => number;
  /**
   * Whether the page took a hot update of the code since a time (`CodeChanges.tookUpdate`), staying as it was. Absent
   * where nothing is known of the code.
   */
  tookUpdate?: (frameId: string, since: number) => boolean;
  /**
   * Whether the page has loaded again by itself after the code changed since a time, and had the element as it went.
   * Absent where nothing is known of the code.
   */
  leftWith?: (frameId: string, elementId: string, since: number) => boolean;
  /** Ask the screens to look at their stylesheets, which not every change announces, and settle once they have. */
  refresh?: (frameIds: readonly string[]) => Promise<void>;
  /** Whether someone is working in the screen: a page in use is let be. */
  inUse: (frameId: string) => boolean;
  /** Load the page again, where it is. */
  reload: (frameId: string) => void;
}

/** What a screen's page had done when the check began: how often it loaded, and how often its styles changed. */
export interface Seen {
  loads: number;
  styles: number;
}

/** What each screen's page had done when the check began. */
export function loadsOf(frameIds: readonly string[], pages: Pages): Map<string, Seen> {
  return new Map(frameIds.map((id) => [id, { loads: pages.loads(id), styles: pages.styles?.(id) ?? 0 }]));
}

const loaded = (id: string, since: ReadonlyMap<string, Seen>, pages: Pages) => pages.loads(id) !== since.get(id)?.loads;
const restyled = (id: string, since: ReadonlyMap<string, Seen>, pages: Pages) =>
  (pages.styles?.(id) ?? 0) !== (since.get(id)?.styles ?? 0);
/** Whether the page has had no chance since the check began to show a change: no load, and no stylesheet swapped. */
const unloaded = (id: string, since: ReadonlyMap<string, Seen>, pages: Pages) =>
  !loaded(id, since, pages) && !restyled(id, since, pages);

/**
 * Of the screens with something wrong, the ones to reload and the ones whose page hasn't loaded since the check began
 * but is left alone because someone is using it. A page that did load again (HMR's full reload, a live reload) already
 * had its chance to show the change, and is neither; nor is one whose stylesheets were swapped since (a hot style
 * update, no new hello), which is `updated` if it didn't also load; nor one that took a hot update of the code since
 * the edit was `sentAt` (a component drawn again), which is `hot`. A page drawing by itself took nothing.
 */
export function toReload(
  findings: readonly Finding[],
  since: ReadonlyMap<string, Seen>,
  pages: Pages,
  sentAt = Number.POSITIVE_INFINITY,
): { reload: string[]; kept: string[]; updated: string[]; hot: string[] } {
  const wrong = [...new Set(findings.map((f) => f.frameId))];
  const still = wrong.filter((id) => unloaded(id, since, pages));
  const hot = still.filter((id) => pages.tookUpdate?.(id, sentAt));
  const stale = still.filter((id) => !hot.includes(id));
  return {
    hot,
    reload: stale.filter((id) => !pages.inUse(id)),
    kept: stale.filter((id) => pages.inUse(id)),
    updated: wrong.filter((id) => !loaded(id, since, pages) && restyled(id, since, pages)),
  };
}

/** How long after a reloaded page says hello to keep looking for the element while it draws, and the most to wait in all. */
const LOOK_AFTER_LOAD = 2000;
const RELOAD_FOR = 8000;

/**
 * Whether to stop looking at screens that were reloaded: once each has loaded and had `LOOK_AFTER_LOAD` ms to draw, or
 * when `RELOAD_FOR` ms have passed since this was made. Ask it after each look.
 */
export function afterReload(
  frameIds: readonly string[],
  since: ReadonlyMap<string, Seen>,
  pages: Pages,
  now: () => number = () => Date.now(),
): () => boolean {
  const began = now();
  let loadedAt: number | null = null;
  return () => {
    const at = now();
    if (loadedAt === null && frameIds.every((id) => !unloaded(id, since, pages))) loadedAt = at;
    return at - began > RELOAD_FOR || (loadedAt !== null && at - loadedAt >= LOOK_AFTER_LOAD);
  };
}

/** What was done about the pages that hadn't loaded since the edit was applied. */
export interface Outcome {
  reloaded: boolean;
  kept: boolean;
  /** A stylesheet was swapped since the check began, and the page still shows this. */
  updated?: boolean;
  /** The page took a hot update of the code since the edit was sent, and still shows this. */
  hot?: boolean;
}

/** The failure for what's still wrong, saying so when the page may simply not have loaded the change. */
export function failureReason(problems: readonly string[], { reloaded, kept, updated, hot }: Outcome): string {
  const notes = [
    updated && 'the page took a stylesheet update after the apply and still shows this',
    hot && 'the page took a hot update of the code after the edit was sent and still shows this',
    reloaded && 'the page was reloaded after the apply and still shows this',
    kept &&
      "the page hasn't reloaded since the apply, and wasn't reloaded for the check because someone is using it: if the app needs a reload to show the change, reload the screen and send the edit again",
  ].filter(Boolean);
  return [problems.join('; '), ...notes.map((n) => `(${n})`)].join(' ');
}
