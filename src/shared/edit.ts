// The edit payload handed to the LLM. Mirrors "5. Edit payload" in SPEC.md.

export type Framework = 'react' | 'vue' | 'angular' | 'svelte' | 'html' | 'unknown';
export type CssFramework = 'tailwind' | 'bootstrap' | 'none';
export type EditStatus = 'pending' | 'applied' | 'failed';

export interface EditElement {
  /** `file:line` once source-mapping plugins exist (phase 4); null until then. */
  source: string | null;
  /** The app page (route) the element was on, e.g. `/settings`. */
  page: string;
  selector: string;
  classes: string;
  text: string;
  html: string;
}

export interface Change {
  /** A CSS property in phase 1; a utility group such as `padding` once scales exist. */
  prop: string;
  /** Raw CSS values in phase 1 (`16px`); framework classes later (`p-3`). */
  from: string;
  to: string;
  /**
   * Set when the change only applies at one viewport range, e.g. `Tablet`
   * with `(min-width: 768px) and (max-width: 1279px)`. Absent = all widths.
   * Phase 2 maps these onto the project's own breakpoints (`md:p-4`).
   */
  breakpoint?: string;
  media?: string;
}

export interface Edit {
  id: string;
  framework: Framework;
  css: CssFramework;
  element: EditElement;
  changes: Change[];
  status: EditStatus;
  /** Set by `mark_failed(id, reason)` in phase 3. */
  reason?: string;
}
