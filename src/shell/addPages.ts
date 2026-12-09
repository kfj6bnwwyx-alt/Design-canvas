// Working out which screens to add when someone adds several at once.

import { draftSlug } from '../shared/drafts.ts';
import { samePage } from '../shared/paths.ts';
import { MAX_SCREENS } from '../shared/proposal.ts';
import type { FrameModel } from './board.ts';

export interface NewScreen {
  path: string;
  device: string;
  name?: string;
}

/** Whether an ordinary screen (not a variant) shows `page`, at `device` when one's given. */
export const showsPage = (frames: FrameModel[], page: string, device?: string) =>
  frames.some((f) => !f.variant && samePage(f.path, page) && (!device || f.device === device));

/** The pages to offer, each saying whether it's on the board yet. */
export const pagesToOffer = (seen: string[], frames: FrameModel[]) =>
  seen.filter((page) => !draftSlug(page)).map((page) => ({ page, onBoard: showsPage(frames, page) }));

/** "/team-members/" reads as "Team members". Without a name, a screen's label says only its size. */
export function pageName(path: string): string {
  const last = path.split(/[?#]/)[0].split('/').filter(Boolean).pop();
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
      .map((device) => ({ path, device, name: pageName(path) })),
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
