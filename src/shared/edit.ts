// The edit payload handed to the LLM. Mirrors "5. Edit payload" in SPEC.md.

import type { RecordedUnder } from './privateSelectors.ts';
import type { SimilarReach } from './similar.ts';

export type Framework = 'react' | 'vue' | 'angular' | 'svelte' | 'html' | 'unknown';
export type CssFramework = 'tailwind' | 'bootstrap' | 'none';
/**
 * `pending`: sent, waiting for Claude. `applied`: Claude says it changed the
 * source (a claim). `verified`: the canvas re-measured the element and it
 * matches. `failed`: Claude couldn't apply it, or the measurement didn't match.
 */
export type EditStatus = 'pending' | 'applied' | 'verified' | 'failed';

export interface EditElement extends RecordedUnder {
  /**
   * Where the page says the element is written (`src/Card.tsx:12:5`, at the tag's `<`), in a project whose dev build
   * marks its elements (SPEC.md section 4); null in any other. A hint to open and confirm: the page is not trusted.
   */
  source: string | null;
  /** The same for the nearest element around it that says, for one that doesn't itself. */
  sourceWithin?: string;
  /** The app page (route) the element was on, e.g. `/settings`. */
  page: string;
  selector: string;
  classes: string;
  text: string;
  html: string;
  /** Elements on the page with the same tag and classes (1 = only this one): more suggests a shared component. */
  similar?: number;
  /** The param route `page` is one address of (`/orders/:id`), where the project's code names one. */
  route?: string;
  /** Other addresses of that route on the board that have the element too, ten at most. */
  alsoOn?: string[];
}

export interface Change {
  /** The CSS property changed, e.g. `padding-top`. */
  prop: string;
  /**
   * With a CSS framework, the class that sets the property today (`pt-2`, or
   * a broader `py-3` / `p-6`), else the computed CSS value (`12px`).
   */
  from: string;
  /** The class for the new value (`pt-4`, `md:max-xl:pt-4`, `pt-[13.5px]`), or a CSS value without a framework. */
  to: string;
  /** Set when `to` is off the framework's scale (an arbitrary value): a warning for review, never a block. */
  offScale?: true;
  /**
   * The design token `to` uses (`--surface`), when the value was chosen as one: write the token to source, not what
   * it comes to. With no CSS framework `to` is `var(--surface)`; with one it is the class or arbitrary form for it.
   * A token is never `offScale`.
   */
  token?: string;
  /**
   * The token the property's value came from before this change (`--surface`: the page declared it as `var(--surface)`),
   * as the canvas read it from the page. Absent when it came from no one token. With no `token` beside it, the change
   * replaces a token with a literal value, which is warned about, never blocked.
   */
  fromToken?: string;
  /**
   * Set on an all-widths change when a class under a width variant (`md:p-6`) sets the property at the width of the
   * screen the change was made in, so the page shows that class's value there and `from` (the base class) is not what
   * the person saw. The change is to the base class, which does not show in a screen where the variant applies.
   */
  overriddenBy?: string;
  /**
   * Set when the change only applies at one viewport range, e.g. `Tablet`
   * with `(min-width: 768px) and (max-width: 1279px)`. Absent = all widths.
   * With Tailwind, `to` already carries the matching prefix (`md:max-xl:`).
   */
  breakpoint?: string;
  media?: string;
}

/** A version of the page that wasn't chosen: what it changed, sent along as context and never to be applied. */
export interface RejectedVersion {
  /** `Original`, or the variant's name. */
  variant: string;
  selector: string;
  changes: Change[];
}

/** What a token edit is about: a CSS custom property's own value, not an element. */
export interface TokenTarget {
  /** The custom property, e.g. `--brand`. */
  name: string;
  /**
   * The selector of the theme rule whose declaration this changes (`.dark`, `[data-theme="dark"]`), when the page also
   * declares the token under one that was in force; absent for the base declaration, on the root.
   */
  selector?: string;
  /** The project files whose rules declare it (relative paths), when the canvas could tell: where to change it. */
  declaredIn?: string[];
  /**
   * The conditions of the media queries (`(min-width: 768px)`) under which the page declares the token again, with
   * another value at those widths. For Claude to know: the change is to the declaration it names, never to those.
   */
  media?: string[];
  /**
   * What the page computed the token to when the edit began, where the change's `from` is the declaration's own text
   * (`var(--blue-500)`): the value that was on screen, for telling the two apart.
   */
  computed?: string;
  /**
   * The project doesn't declare this token yet: Claude adds it, as the base declaration. The change's `from` is empty,
   * and `declaredIn` holds the one file to add it to, when the canvas could tell.
   */
  added?: true;
}

/**
 * What every edit has. An edit is about one element (`ElementEdit`) or about one design token (`TokenEdit`): the two
 * never share a field, so a consumer that wants an element has to ask which it has.
 */
interface EditBase {
  id: string;
  framework: Framework;
  css: CssFramework;
  /**
   * An element edit's changes, one per property and scope. A token edit has exactly one, whose `prop` is the token's
   * name and whose `from` and `to` are its values (the same CSS text, never classes).
   */
  changes: Change[];
  status: EditStatus;
  /**
   * Why it failed: from `mark_failed(id, reason)`, or the measured difference after verification. Also on a verified
   * or failed edit the person decided by hand (its element was gone), saying which.
   */
  reason?: string;
  /** What Claude says it changed, from `mark_applied(id, note)`, e.g. `src/Card.tsx:12 py-3 → pt-4 pb-3`. */
  note?: string;
  /** The variant this edit came from (SPEC.md section 8), when the user chose one of several versions. */
  variant?: string;
  /**
   * The comment thread it answers, for an edit Claude suggested there (suggest_edits).
   * The canvas resolves the thread once every sent edit it became is verified.
   */
  thread?: string;
  /**
   * The other versions of this page that were turned down when this one was chosen (SPEC.md section 8), so Claude can see
   * what was passed over. Context only: none of it is to be applied.
   */
  rejected?: RejectedVersion[];
  /** When the server took it as sent (ms since the epoch), set by the server: how long `pending` has lasted. */
  sentAt?: number;
}

/**
 * The component an element is written in, and how far the change goes: `every` changes the component's own file, `one`
 * only the place this one is used. On an edit only where the component is certain.
 */
export interface ComponentReach {
  name: string;
  /** The component's file, relative to the project. */
  file: string;
  /** The line the component starts on. */
  line: number;
  /** Its last line, where known. Both are as they were when the edit was made. */
  end?: number;
  reach: 'every' | 'one';
  /**
   * A guess at where this one is used: where the nearest element around the component that is written in a file using it
   * is (`src/pages/Home.tsx:12:5`). The use itself has no mark.
   */
  usedIn?: string;
  /** A guess that it is one of several the page draws from a single use, as the rows of a list are. */
  inList?: true;
}

export interface ElementEdit extends EditBase {
  element: EditElement;
  componentReach?: ComponentReach;
  /**
   * How many elements like it the board's screens show, as *Show similar* last counted it; absent when it hasn't for this
   * element. Unlike `element.similar` it goes by structure too, and covers every page on the board.
   */
  similar?: SimilarReach;
  token?: undefined;
}

/** A change to a design token's declaration, board-wide: for Claude to change where it is declared, never an element. */
export interface TokenEdit extends EditBase {
  token: TokenTarget;
  element?: undefined;
  similar?: undefined;
  componentReach?: undefined;
}

export type Edit = ElementEdit | TokenEdit;

export const isTokenEdit = (e: Edit): e is TokenEdit => e.token !== undefined;

/** Every status, for checking input from the shell or Claude. */
export const EDIT_STATUSES: readonly EditStatus[] = ['pending', 'applied', 'verified', 'failed'];
