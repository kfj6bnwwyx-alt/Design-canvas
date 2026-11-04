// Several versions of a page, one per variant: starting one, and choosing between them.
import type { TrackedEdit } from './edits.ts';

/**
 * Copies of the edits `source` shows (its group, on its page) for a new
 * variant, so it starts as the same version and only later differences count.
 * Copies get their own ids; their element ids are synthetic until the
 * variant's page reports its own (findEdit matches them by selector meanwhile).
 */
export function forkEdits(
  edits: TrackedEdit[],
  sourceGroup: string,
  page: string,
  variantId: string,
  idFor: (elementId: string) => string,
  samePage: (a: string, b: string) => boolean,
  inSource: (t: TrackedEdit) => boolean = () => false,
): TrackedEdit[] {
  // Only what the source previews: not edits already in the source (the variant's page shows those anyway).
  return edits
    .filter((t) => t.group === sourceGroup && samePage(t.edit.element.page, page) && !t.notChosen && !inSource(t))
    .map((t) => {
      const elementId = `${t.elementId}~${variantId}`;
      const { notChosen: _, ...rest } = t;
      return { ...rest, frameId: variantId, group: variantId, elementId, edit: { ...t.edit, id: idFor(elementId) } };
    });
}

/** Bring a page's versions back into play (the chosen variant was discarded). */
export function unchoose(
  edits: TrackedEdit[],
  page: string,
  samePage: (a: string, b: string) => boolean,
): TrackedEdit[] {
  return edits.map((t) => {
    if (!t.notChosen || !samePage(t.edit.element.page, page)) return t;
    const { notChosen: _, ...rest } = t;
    return rest;
  });
}

/**
 * Edit ids on pages with more than one version (edits from the ordinary
 * screens and a variant, or several variants) where none has been chosen:
 * sending them all would ask Claude for two versions of the same thing.
 */
export function undecided(
  edits: TrackedEdit[],
  samePage: (a: string, b: string) => boolean,
  inSource: (t: TrackedEdit) => boolean = () => false,
): Set<string> {
  // In play: neither set aside as not chosen nor already in the source.
  const live = edits.filter((t) => !t.notChosen && !inSource(t));
  const out = new Set<string>();
  for (const t of live) {
    const page = t.edit.element.page;
    const groups = new Set(live.filter((e) => samePage(e.edit.element.page, page)).map((e) => e.group));
    if (groups.size > 1) out.add(t.edit.id);
  }
  return out;
}

/** Mark one group's edits on a page as the chosen version, every other group's on that page as not chosen. */
export function chooseVersion(
  edits: TrackedEdit[],
  group: string,
  page: string,
  samePage: (a: string, b: string) => boolean,
  inSource: (t: TrackedEdit) => boolean = () => false,
): TrackedEdit[] {
  return edits.map((t) => {
    // Edits already in the source aren't a version to choose between.
    if (!samePage(t.edit.element.page, page) || inSource(t)) return t;
    const { notChosen: _, ...rest } = t;
    return t.group === group ? rest : { ...rest, notChosen: true };
  });
}
