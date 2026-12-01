// Dates the viewer prints. Times come from the board file, so anything that isn't one prints as nothing.

export function dateText(iso: string, locale?: string, timeZone?: string): string {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return '';
  return new Date(t).toLocaleDateString(locale, { year: 'numeric', month: 'short', day: 'numeric', timeZone });
}

/** "Published Dec 1, 2026", or nothing when the board has no time. */
export function publishedText(iso: string, locale?: string, timeZone?: string): string {
  const date = dateText(iso, locale, timeZone);
  return date && `Published ${date}`;
}

/** A saved picture's caption, so a picture isn't taken for the live page. */
export function savedText(iso: string, locale?: string, timeZone?: string): string {
  const date = dateText(iso, locale, timeZone);
  return date ? `Saved ${date}` : 'Saved picture';
}

/** What a picture's values are, so they aren't read as live: "Values saved with the picture, Dec 1, 2026. Not live." */
export function recordedText(iso: string, locale?: string, timeZone?: string): string {
  const date = dateText(iso, locale, timeZone);
  return `Values saved when the picture was taken${date ? `, ${date}` : ''}. They are not live.`;
}
