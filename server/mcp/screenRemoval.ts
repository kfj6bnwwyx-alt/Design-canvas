// Which screens `remove_screen` takes off the board, and why it takes none: by their page (at one size or all), or one
// screen by the name `list_screens` gives it, which tells two screens of one page apart ("… · Laptop (2)").

import type { NamedThing } from '../../src/shared/names.ts';
import { samePage } from '../../src/shared/paths.ts';
import type { RemoveScreensRequest } from '../../src/shared/screenCommands.ts';

type Removal =
  | { why: string }
  /** What to tell the open canvas, and which of the reported screens that takes. */
  | { send: RemoveScreensRequest; takes: (n: NamedThing) => boolean };

const notFound = (what: string) => ({ why: `No screen ${what}. See list_screens.` });

function byName(screens: NamedThing[], name: string): Removal {
  const found = screens.find((n) => n.name === name);
  if (!found?.frameId) return notFound(`is named "${name}"`);
  if (found.variant) return { why: 'That screen is a variant. Variants stay.' };
  const { frameId, page } = found;
  return { send: { page, frameId }, takes: (n) => n.frameId === frameId };
}

function byPage(screens: NamedThing[], { page, device }: RemoveScreensRequest): Removal {
  if (!page) return { why: 'Say which screen: page or name.' };
  const takes = (n: NamedThing) => samePage(n.page, page) && (!device || n.device === device);
  if (!screens.some(takes)) return notFound(`shows ${page}${device ? ` at ${device}` : ''}`);
  return { send: { page, ...(device && { device }) }, takes };
}

export function planRemoval(screens: NamedThing[], r: RemoveScreensRequest): Removal {
  const plan = r.name ? byName(screens, r.name) : byPage(screens, r);
  if ('why' in plan) return plan;
  const found = screens.filter(plan.takes);
  if (found.some((n) => n.ready))
    return { why: 'Someone marked that screen ready for dev. Ask the user before removing it.' };
  if (found.length >= screens.length) return { why: "That's every screen on the board, and it has to keep one." };
  return plan;
}
