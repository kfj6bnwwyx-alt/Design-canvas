// Classes a framework puts on an element and takes off again as the page runs. A selector built from one stops finding
// its element the moment the person types in a field or follows a link, so they are left out of selectors, names and
// the count of elements alike. The `classes` an edit carries stay the page's own.

const ANGULAR =
  /^ng-(untouched|touched|pristine|dirty|valid|invalid|pending|submitted|star-inserted|animating|trigger.*|tns-c.*)$/;
const VUE_ROUTER = /^router-link(-exact)?-active$/;
/** The steps of a Vue transition, which are on an element for a moment: `v-enter-active`, `fade-leave-to`. */
const TRANSITION_STEP = /-(enter|leave)-(from|active|to)$/;

/** Whether a class is one a framework toggles itself rather than one the project wrote. */
export const isStateClass = (name: string): boolean =>
  ANGULAR.test(name) || VUE_ROUTER.test(name) || TRANSITION_STEP.test(name);

/** A class attribute's names without the state ones, in order. */
export const stableClassNames = (classes: string): string[] =>
  classes.split(/\s+/).filter((c) => c && !isStateClass(c));
