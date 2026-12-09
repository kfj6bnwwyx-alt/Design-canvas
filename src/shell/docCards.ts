// What a document's card and its reader show of the file.

import { type DocInfo, docFile, parseDoc } from '../shared/docs.ts';

/** The most of a document a card renders: it shows only its start, clipped, so the rest needn't be laid out. */
export const PREVIEW_CHARS = 3000;

const FIRST_HEADING = /^[ \t]*#{1,6}[ \t]+(.+?)[ \t]*#*[ \t]*(?:\n|$)/;

/** The body without a first heading that only repeats the title shown above it. */
export function withoutTitleHeading(body: string, title: string): string {
  const lead = body.replace(/^\s*\n/, '');
  const heading = FIRST_HEADING.exec(lead);
  return heading && heading[1].trim() === title.trim() ? lead.slice(heading[0].length).replace(/^\s*\n/, '') : body;
}

/** The start of a document's text for its card. */
export function previewOf(info: DocInfo): string {
  return withoutTitleHeading(parseDoc(info.text).body, info.title).slice(0, PREVIEW_CHARS);
}

/** A card's footer: the pages it's about, or else where its file is. A published document has these too. */
export function footerOf(slug: string, info: Pick<DocInfo, 'about'> | undefined): string {
  if (info?.about.length) return `About ${info.about.join(', ')}`;
  return docFile(slug);
}
