// The list of the project's components, as the panel and `list_components` show it. A page is not a component, and
// what may be a page isn't said to be one.

import {
  type ComponentIndex,
  type ComponentInfo,
  type ComponentList,
  mayBeAPage,
} from '../../src/shared/components.ts';

/** The most one list holds. */
const MAX_LISTED = 1000;

/** Every component that is one for the list, however many. */
export const listable = ({ components }: ComponentIndex): ComponentInfo[] =>
  components.filter((c) => !c.page && !mayBeAPage(c));

export function listOf(index: ComponentIndex): ComponentList {
  const all = listable(index);
  return {
    components: all.slice(0, MAX_LISTED).map(({ id, name, file, uses }) => ({
      id,
      name,
      file,
      uses: uses.length,
    })),
    complete: index.complete,
    more: Math.max(0, all.length - MAX_LISTED),
  };
}
