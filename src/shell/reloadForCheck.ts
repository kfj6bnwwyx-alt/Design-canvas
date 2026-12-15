// A page that was never loaded again can't show an edit Claude applied (a static file server has no live reload), and
// then verification reads the old value. Before failing, the screen is reloaded once and looked at again, unless that
// would be unsafe; and a failure says whether the page was reloaded, so it isn't read as the edit not landing.

/** One thing wrong in one screen. */
export interface Finding {
  frameId: string;
  problem: string;
}

/** What verification may do to a screen's page, and what it knows of it. */
export interface Pages {
  /** How many times the page has loaded (`pageLoads.count`). */
  loads: (frameId: string) => number;
  /** Whether someone is working in the screen: a page in use is let be. */
  inUse: (frameId: string) => boolean;
  /** Load the page again, where it is. */
  reload: (frameId: string) => void;
}

/** How many times each screen's page had loaded when the check began. */
export function loadsOf(frameIds: readonly string[], pages: Pages): Map<string, number> {
  return new Map(frameIds.map((id) => [id, pages.loads(id)]));
}

const unloaded = (id: string, since: ReadonlyMap<string, number>, pages: Pages) => pages.loads(id) === since.get(id);

/**
 * Of the screens with something wrong, the ones to reload and the ones whose page hasn't loaded since the check began
 * but is left alone because someone is using it. A page that did load again (HMR's full reload, a live reload) already
 * had its chance to show the change, and is neither.
 */
export function toReload(
  findings: readonly Finding[],
  since: ReadonlyMap<string, number>,
  pages: Pages,
): { reload: string[]; kept: string[] } {
  const stale = [...new Set(findings.map((f) => f.frameId))].filter((id) => unloaded(id, since, pages));
  return { reload: stale.filter((id) => !pages.inUse(id)), kept: stale.filter((id) => pages.inUse(id)) };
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
  since: ReadonlyMap<string, number>,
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
}

/** The failure for what's still wrong, saying so when the page may simply not have loaded the change. */
export function failureReason(problems: readonly string[], { reloaded, kept }: Outcome): string {
  const notes = [
    reloaded && 'the page was reloaded after the apply and still shows this',
    kept &&
      "the page hasn't reloaded since the apply, and wasn't reloaded for the check because someone is using it: if the app needs a reload to show the change, reload the screen and send the edit again",
  ].filter(Boolean);
  return [problems.join('; '), ...notes.map((n) => `(${n})`)].join(' ');
}
