// *Edit component* on a component's page: on to one instance on the board, with a change going to every one, or else the
// form that adds the pages that use it.

import type { ComponentDetail } from '../shared/components.ts';

/** The pages that use the component, as far as their files name one: a route with a param is no address. */
export const pagesUsing = ({ usedIn }: Pick<ComponentDetail, 'usedIn'>): string[] => [
  ...new Set(usedIn.flatMap((u) => (u.route && !u.route.includes(':') && !u.route.includes('*') ? [u.route] : []))),
];

/** What the button does, or null where there is nothing to go to and no page to add. */
export function editComponent(
  detail: Pick<ComponentDetail, 'usedIn'>,
  go: (() => void) | null,
  addPages: (pages: string[]) => void,
  everyNext: () => void,
): (() => void) | null {
  if (go) {
    return () => {
      everyNext();
      go();
    };
  }
  const pages = pagesUsing(detail);
  return pages.length ? () => addPages(pages) : null;
}
