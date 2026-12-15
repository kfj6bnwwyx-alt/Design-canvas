// How many times each screen's page has said hello: one per load of a document in it. Verification (`reloadForCheck.ts`)
// compares the count before and after an edit was marked applied to tell a page that took the change in from one that
// was never loaded again, as behind a static file server with no live reload.

const loads = new Map<string, number>();

export const pageLoads = {
  /** A page in this screen said hello. */
  note: (frameId: string) => void loads.set(frameId, (loads.get(frameId) ?? 0) + 1),
  count: (frameId: string) => loads.get(frameId) ?? 0,
};
