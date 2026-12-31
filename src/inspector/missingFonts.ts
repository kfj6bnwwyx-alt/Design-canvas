// The fonts a page asks for that didn't load, whose words other letters stand in for: a draft is served from another
// origin than the app, so a font's own site may refuse it. A browser says so of a face only once something uses it.

import { draftSlug } from '../shared/drafts.ts';
import { MAX_FONT_NAME, MAX_MISSING_FONTS } from '../shared/placeLook.ts';
import type { InspectorMessage } from '../shared/protocol.ts';
import { normalFace } from './fontFaces.ts';

type Face = Pick<FontFace, 'family' | 'weight' | 'style' | 'status'>;

const hasWords = (el: Element): boolean =>
  [...el.childNodes].some((node) => node.nodeType === Node.TEXT_NODE && !!node.nodeValue?.trim());

const plain = ({ family, weight, style }: Face) => normalFace({ family, weight, style, range: '' });
const covers = (range: string, weight: number): boolean => {
  const [from, to = from] = range.split(' ').map(Number);
  return weight >= from && weight <= to;
};
const isGone = ({ status }: Face): boolean => status === 'error' || status === 'loading';

/** The face an element's words are to be in, where that isn't there: its family as written, and the weight. */
function missingOf(el: Element, faces: readonly Face[]): string | null {
  const cs = getComputedStyle(el);
  const { weight, style } = plain({ family: '', weight: cs.fontWeight, style: cs.fontStyle, status: 'loaded' });
  for (const written of cs.fontFamily.split(',')) {
    const { family } = plain({ family: written, weight: '', style: '', status: 'loaded' });
    const own = faces.filter((face) => plain(face).family === family);
    if (!own.length) continue;
    const exact = own.filter((face) => plain(face).style === style && covers(plain(face).weight, Number(weight)));
    // Of a weight there is no face of, the nearest stands in: which one that is isn't worked out.
    const isMissing = exact.length
      ? exact.some(isGone)
      : own.every((face) => isGone(face) || face.status === 'unloaded');
    return isMissing && own.some(isGone)
      ? `${written.trim().replace(/^["']|["']$/g, '')} ${weight}`.slice(0, MAX_FONT_NAME)
      : null;
  }
  return null;
}

/** The page's own faces; none where the browser doesn't say. */
const pageFaces = (): Face[] => (document.fonts ? [...document.fonts] : []);

/** The fonts that these elements' own words are to be in and that aren't there, each once, as `Inter 700`. */
export function missingFonts(els: Iterable<Element>, faces: readonly Face[] = pageFaces()): string[] {
  if (!faces.some(isGone)) return [];
  const found = new Set<string>();
  for (const el of els) {
    if (found.size >= MAX_MISSING_FONTS) break;
    const name = hasWords(el) ? missingOf(el, faces) : null;
    if (name) found.add(name);
  }
  return [...found];
}

/** Have a draft's screen say which fonts it is drawn without. Any other page is drawn as its own site has it. */
export function tellMissingFonts(
  send: (msg: InspectorMessage) => void,
  path = location.pathname,
  fonts: FontFaceSet | undefined = document.fonts,
): void {
  if (!fonts || draftSlug(path) === null) return;
  let told = '';
  const look = () => {
    const failed = [...fonts].filter(({ status }) => status !== 'loading');
    const names = missingFonts(document.body.querySelectorAll('*'), failed);
    if (names.join() === told) return;
    told = names.join();
    send({ type: 'fonts-missing', fonts: names });
  };
  fonts.addEventListener('loadingdone', look);
  fonts.addEventListener('loadingerror', look);
  look();
}
