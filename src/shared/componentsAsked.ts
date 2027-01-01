// What a page's own dev build can say of its components beyond where each element is written (SPEC.md section 4, "Source
// mapping"): which elements each instance of one drew. The canvas asks by an event on the document, and an adapter's
// part in the page, if there is one, answers at once by calling `answer`. Nothing in it is of any framework, nothing is
// put on the page or given to a component, and nothing may need it: with no answer all is as without. The answer is a
// page's, so it's untrusted, and read by src/inspector/toldInstances.ts alone. It only counts and outlines: it never
// says where anything is written.

/** The event's type, dispatched on `document`. It doesn't bubble. */
export const COMPONENTS_ASKED = 'canvas-components-asked';

/** The event's `detail`. */
export interface ComponentsAsked {
  /** The component's file, as a source place names one: relative to the project's folder, with `/`. */
  file: string;
  /** Its name in that file. */
  name: string;
  /** Called before the event is over. Null: this page's build can answer such questions, but doesn't know this one. */
  answer: (drawn: ComponentsDrawn | null) => void;
}

export interface ComponentsDrawn {
  /**
   * For each instance on the page, what it drew outermost, in order: elements and text nodes, none inside another, and
   * none at all for one that draws nothing. An instance in another is one of its own.
   */
  instances: Node[][];
  /** Not all of the page was looked through. */
  more?: boolean;
  /** Some may be another component's: the code has one thing under two names. */
  unsure?: boolean;
}
