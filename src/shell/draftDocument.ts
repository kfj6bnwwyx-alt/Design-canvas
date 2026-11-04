const flat = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, ' ').trim();

/** Which of the file's children goes on as this one from the page: the same thing holding the same text, if it's there. */
function counterpart(kept: ChildNode[], from: number, node: ChildNode): number {
  const kind = kept.map((k, i) => (i >= from && k.nodeName === node.nodeName ? i : -1)).filter((i) => i >= 0);
  return kind.find((i) => kept[i].textContent === node.textContent) ?? kind[0] ?? -1;
}

/** Something the edit brought that the file doesn't have, like a line break. Nothing about how the page styled it. */
function bare(node: ChildNode, doc: Document): Node {
  if (node.nodeType === Node.TEXT_NODE) return doc.createTextNode(node.textContent ?? '');
  if (node.nodeType !== Node.ELEMENT_NODE) return doc.createComment(node.textContent ?? '');
  const el = doc.createElementNS((node as Element).namespaceURI, (node as Element).localName);
  el.append(...Array.from(node.childNodes, (child) => bare(child, doc)));
  return el;
}

/**
 * Give `el` the text and shape of what the page now shows, keeping the file's own nodes and so their attributes. The
 * page's are live: they carry previews, rewritten window units and the like, none of which is the file's.
 */
function takeText(el: Element, page: Element): void {
  const kept = Array.from(el.childNodes);
  let from = 0;
  const next = Array.from(page.childNodes, (node) => {
    const at = counterpart(kept, from, node);
    if (at < 0) return bare(node, el.ownerDocument);
    from = at + 1;
    const own = kept[at];
    if (own.nodeType === Node.ELEMENT_NODE) takeText(own as Element, node as Element);
    else own.textContent = node.textContent;
    return own;
  });
  el.replaceChildren(...next);
}

/** A doctype with its ids, which decide the mode the page renders in. */
function doctypeText({ name, publicId, systemId }: DocumentType): string {
  if (publicId) return `<!doctype ${name} PUBLIC "${publicId}"${systemId ? ` "${systemId}"` : ''}>`;
  return systemId ? `<!doctype ${name} SYSTEM "${systemId}">` : `<!doctype ${name}>`;
}

function topLevelText(node: ChildNode): string {
  if (node.nodeType === Node.DOCUMENT_TYPE_NODE) return doctypeText(node as DocumentType);
  if (node.nodeType === Node.COMMENT_NODE) return `<!--${node.textContent}-->`;
  return (node as Element).outerHTML;
}

/** Everything in the document, and not only `<html>`: a comment can sit outside it. */
const documentText = (doc: Document) => `${Array.from(doc.childNodes, topLevelText).join('\n')}\n`;

/**
 * The draft's source with one element's text changed, found by its position under `<body>`. `html` is that element's
 * content in the page, which only gives the new text and shape. Null when that element doesn't hold `text`: a script
 * built that part of the page, so it isn't in the file to change.
 */
export function withContent(source: string, path: number[], text: string, html: string): string | null {
  const doc = new DOMParser().parseFromString(source, 'text/html');
  let el: Element | undefined = doc.body;
  for (const i of path) el = el?.children[i];
  if (!el || flat(el.textContent) !== flat(text)) return null;
  // Parsed as the element's own content, as a `<td>` only means something in a `<tr>`. Nothing loads in this document.
  const page = el.cloneNode(false) as Element;
  page.innerHTML = html;
  takeText(el, page);
  return documentText(doc);
}
