// The list of the project's components, as the panel and `list_components` show it. A page is not a component, and
// what may be a page isn't said to be one.

import { type ComponentIndex, type ComponentList, mayBeAPage } from '../../src/shared/components.ts';

/** The most one list holds. */
const MAX_LISTED = 1000;

export function listOf({ components, complete }: ComponentIndex): ComponentList {
  const all = components.filter((c) => !c.page && !mayBeAPage(c));
  return {
    components: all.slice(0, MAX_LISTED).map(({ id, name, file, uses }) => ({
      id,
      name,
      file,
      uses: uses.length,
    })),
    complete,
    more: Math.max(0, all.length - MAX_LISTED),
  };
}
