// Several versions of a page, one per variant: starting one, and choosing between them.
import type { EditPages } from './editPages.ts';
import { onPage, type TrackedEdit } from './edits.ts';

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
  inSource: (t: TrackedEdit) => boolean = () => false,
  pages?: EditPages,
): TrackedEdit[] {
  // Only what the source previews: not edits already in the source (the variant's page shows those anyway).
  return edits
    .filter((t) => t.group === sourceGroup && onPage(t, page, pages) && !t.notChosen && !inSource(t))
    .map((t) => {
      const elementId = `${t.elementId}~${variantId}`;
      const { notChosen: _, ...rest } = t;
      return { ...rest, frameId: variantId, group: variantId, elementId, edit: { ...t.edit, id: idFor(elementId) } };
    });
}

/** Bring a page's versions back into play (the chosen variant was discarded). */
export function unchoose(edits: TrackedEdit[], page: string, pages?: EditPages): TrackedEdit[] {
  return edits.map((t) => {
    if (!t.notChosen || !onPage(t, page, pages)) return t;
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
  inSource: (t: TrackedEdit) => boolean = () => false,
  pages?: EditPages,
): Set<string> {
  // In play: neither set aside as not chosen nor already in the source.
  // A token's edit is on no page, and is no version of anything.
  const live = edits.filter((t) => !t.notChosen && !inSource(t) && t.edit.element);
  const out = new Set<string>();
  for (const t of live) {
    const page = t.edit.element?.page ?? '';
    const groups = new Set(live.filter((e) => onPage(e, page, pages)).map((e) => e.group));
    if (groups.size > 1) out.add(t.edit.id);
  }
  return out;
}

/** Mark one group's edits on a page as the chosen version, every other group's on that page as not chosen. */
export function chooseVersion(
  edits: TrackedEdit[],
  group: string,
  page: string,
  inSource: (t: TrackedEdit) => boolean = () => false,
  pages?: EditPages,
): TrackedEdit[] {
  return edits.map((t) => {
    // Edits already in the source aren't a version to choose between.
    if (!onPage(t, page, pages) || inSource(t)) return t;
    const { notChosen: _, ...rest } = t;
    return t.group === group ? rest : { ...rest, notChosen: true };
  });
}
