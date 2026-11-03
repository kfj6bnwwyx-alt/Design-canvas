const flat = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, ' ').trim();

/**
 * The draft's source with new content in one element, found by its position under `<body>`. Null when that element
 * doesn't hold `text`: a script built that part of the page, so it isn't in the file to change.
 */
export function withContent(source: string, path: number[], text: string, html: string): string | null {
  const doc = new DOMParser().parseFromString(source, 'text/html');
  let el: Element | undefined = doc.body;
  for (const i of path) el = el?.children[i];
  if (!el || flat(el.textContent) !== flat(text)) return null;
  el.innerHTML = html;
  const doctype = doc.doctype ? `<!doctype ${doc.doctype.name}>\n` : '';
  return `${doctype}${doc.documentElement.outerHTML}\n`;
}
