// Which of two copies of a page's snapshot to keep when one of them was drawn sharper for a zoomed board (restingSharpen.ts).
// Another screen of that page and width may send a plain copy later, which would put the soft pictures back. The sharp
// copy stays only where that is certain: the plain one is, byte for byte, the plain copy the sharp one was drawn over, and
// the sharp one's page is that copy's but for the pictures. A page that changed in anything, pictures included, is kept.

import { createHash } from 'node:crypto';

/** A picture carried as data, which is all a sharper drawing differs in (imageShrink.ts writes these types). */
const DRAWN = /data:image\/(?:webp|png|jpeg|gif|avif);base64,[A-Za-z0-9+/=]+/g;

const apartFromPictures = (html: string) => html.replace(DRAWN, 'data:');
const hashOf = (html: string) => createHash('sha256').update(html).digest('hex');

export interface Copy {
  html: string;
  /** The hash of the plain copy this sharper one was drawn over, when it is known to be one of the same page. */
  plain?: string;
}

/** What to keep of an upload (`sharp` when its pictures were drawn for a zoom) over what is kept now. */
export function keptCopy(html: string, sharp: boolean, kept: Copy | null): Copy {
  if (!sharp) return kept?.plain === hashOf(html) ? kept : { html };
  if (!kept || apartFromPictures(kept.html) !== apartFromPictures(html)) return { html };
  return { html, plain: kept.plain ?? hashOf(kept.html) };
}
