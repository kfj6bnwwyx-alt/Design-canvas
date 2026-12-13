// Claiming the cards a board is asked to place. Claude's new documents are announced to every open tab, and each tab
// claims a request from the server before placing its card: the server gives each to the first to claim it, so two
// tabs make one card between them. Nothing it answers is trusted.

import type { DocPlacement } from '../shared/docPlacement.ts';
import { isObject } from '../shared/guards.ts';

const CLAIM = '/__canvas/api/doc-cards/claim';

/** The ids a claim's answer says were won; none if it can't be read. */
export function wonIds(answer: unknown): Set<string> {
  const won = isObject(answer) && Array.isArray(answer.won) ? answer.won : [];
  return new Set(won.filter((id): id is string => typeof id === 'string'));
}

/**
 * Of these requests, the ones this tab may place. A request with no id is the tab's own to place. If the server can't
 * be asked, none: a request nobody claimed stays queued there, and a card that's missing is on the outline's list,
 * where a second card would be one to delete.
 */
export async function claimPlacements(placements: DocPlacement[], post: typeof fetch = fetch): Promise<DocPlacement[]> {
  const ids = placements.flatMap((p) => (p.id ? [p.id] : []));
  if (!ids.length) return placements;
  try {
    const res = await post(CLAIM, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ ids }),
    });
    if (!res.ok) return placements.filter((p) => !p.id);
    const won = wonIds(await res.json().catch(() => null));
    return placements.filter((p) => !p.id || won.has(p.id));
  } catch {
    return placements.filter((p) => !p.id);
  }
}
