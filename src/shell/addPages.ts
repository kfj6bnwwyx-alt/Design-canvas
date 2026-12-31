// Working out which screens to add when someone adds several at once.

import type { FrameModel } from '../model/board.ts';
import { draftSlug } from '../shared/drafts.ts';
import type { PageSuggestion, SuggestionSource } from '../shared/pageSuggestions.ts';
import { isHashRoute, samePage } from '../shared/paths.ts';
import { MAX_SCREENS } from '../shared/proposal.ts';

export interface NewScreen {
  path: string;
  device: string;
  name?: string;
}

/** Whether an ordinary screen (not a variant) shows `page`, at `device` when one's given. */
export const showsPage = (frames: FrameModel[], page: string, device?: string) =>
  frames.some((f) => !f.variant && samePage(f.path, page) && (!device || f.device === device));

export interface OfferedPage {
  page: string;
  onBoard: boolean;
  /** Where a page the screens don't link to comes from; none for one they do. */
  from?: SuggestionSource;
}

/** The pages to offer: those the screens link to, then those the project names that they don't. */
export function pagesToOffer(seen: string[], frames: FrameModel[], named: PageSuggestion[] = []): OfferedPage[] {
  const linked = seen.filter((page) => !draftSlug(page));
  const rest = named.filter((s) => !draftSlug(s.path) && !linked.some((page) => samePage(page, s.path)));
  return [
    ...linked.map((page) => ({ page, onBoard: showsPage(frames, page) })),
    ...rest.map((s) => ({ page: s.path, onBoard: showsPage(frames, s.path), from: s.from })),
  ];
}

/** The offer, with the pages another part of the board asked for added where it lacks them. */
export const withAsked = (offered: OfferedPage[], frames: FrameModel[], asked: string[]): OfferedPage[] => [
  ...offered,
  ...asked
    .filter((page) => !offered.some((o) => samePage(o.page, page)))
    .map((page) => ({ page, onBoard: showsPage(frames, page) })),
];

/** "/team-members/" reads as "Team members". Without a name, a screen's label says only its size. */
export function newScreenName(path: string): string {
  // A hash route (`/#/orders`) is named by its route, not by the page it hangs on.
  const route = isHashRoute(path) ? path.slice(path.indexOf('#') + 1) : path;
  const last = route.split(/[?#]/)[0].split('/').filter(Boolean).pop();
  if (!last) return 'Home';
  let words = last;
  try {
    words = decodeURIComponent(last);
  } catch {
    // Not valid as an escape: it's fine as it is.
  }
  words = words
    .replace(/\.\w+$/, '')
    .replace(/[-_]+/g, ' ')
    .trim();
  return words ? words[0].toUpperCase() + words.slice(1) : 'Home';
}

/** Each page at each size, leaving out what's already on the board and whatever the board has no room for. */
export function screensToAdd(frames: FrameModel[], pages: string[], devices: string[]): NewScreen[] {
  const wanted = pages.flatMap((path) =>
    devices
      .filter((device) => !showsPage(frames, path, device))
      .map((device) => ({ path, device, name: newScreenName(path) })),
  );
  return wanted.slice(0, Math.max(0, MAX_SCREENS - frames.length));
}

/** A screen's page at the sizes it isn't shown at yet, under the same name. */
export function otherSizes(frame: FrameModel, frames: FrameModel[], devices: string[]): NewScreen[] {
  const wanted = devices
    .filter((device) => !showsPage(frames, frame.path, device))
    .map((device) => ({ path: frame.path, device, ...(frame.name && { name: frame.name }) }));
  return wanted.slice(0, Math.max(0, MAX_SCREENS - frames.length));
}
