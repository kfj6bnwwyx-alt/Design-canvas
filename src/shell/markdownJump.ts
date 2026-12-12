// A link within a document (`[text](#id)`): the reader scrolls to the heading or note that has the id. Ids are held in
// `data-md-id`, not as the page's own `id`, so two documents open at once on the board can each have an `intro`.

/** The element in `root` that has this id, if there is one. */
export function targetOf(root: Element, id: string): HTMLElement | null {
  for (const el of root.querySelectorAll<HTMLElement>('[data-md-id]')) if (el.dataset.mdId === id) return el;
  return null;
}

/** Scrolls to the id's element, within whatever scrolls it. False when there's none. */
export function jumpTo(root: Element | null, id: string): boolean {
  const target = root && targetOf(root, id);
  if (!target) return false;
  target.scrollIntoView({ block: 'start' });
  return true;
}

/** The id a `#id` address names. */
export const idOfHref = (href: string): string => href.slice(1);
