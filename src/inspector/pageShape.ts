// A page's rough shape (SPEC.md, "Last-seen snapshots"): how much text and how many elements and pictures it has, and
// how much of its text is error wording. A page that changed in the moments around an outage takes snapshots again
// without a reload only once it looks like its last good one (`looksLike`): about as big, and with no error wording it
// didn't have; a page that was left showing "Something went wrong" doesn't. One that grew or shrank a lot is told apart
// from an error page by what it says (`stillSays`): all its headings, and nothing new that announces trouble. Also how a
// blank page is told.

export interface PageShape {
  /** Characters of text, runs of space counted as one. */
  text: number;
  elements: number;
  /** Pictures, frames and fields: a page of only these isn't blank. */
  media: number;
  /** Phrases of error wording in the text. */
  errors: number;
  /** What its shown headings say, digits as `#` (a count in a title changes). */
  headings: string[];
  /** Shown things that announce trouble or waiting: `role="alert"` with words in it, `aria-busy`. */
  alerts: number;
}

/** Elements whose content isn't text the page shows. */
const NOT_SHOWN = new Set(['script', 'style', 'template', 'noscript']);
const MEDIA = new Set([
  'img',
  'svg',
  'canvas',
  'video',
  'picture',
  'iframe',
  'object',
  'embed',
  'input',
  'textarea',
  'select',
]);
/** What a page says when it can't reach its server or broke, longest first so each is counted once. */
const ERROR_WORDING =
  /network error|failed to (?:fetch|load)|something went wrong|internal server error|service unavailable|bad gateway|gateway time-?out|(?:could not|couldn['’]t|unable to|cannot|can['’]t) (?:connect|load|reach)|connection (?:refused|lost|failed|error)|try again|err_[a-z_]+|econnrefused|\berror\b/gi;
/** How much bigger or smaller than the good page a page may be and still look like it. */
const RATIO = 1.5;
/** Leeway on top, so a page of a few words isn't held to a few characters. */
const SLACK = { text: 24, elements: 6 };
/** Headings read, and how much of each. */
const MAX_HEADINGS = 50;
const HEADING_TEXT = 120;
const HEADINGS = 'h1, h2, h3, h4, h5, h6, [role="heading"]';

/** The shape of `doc`'s body and the open shadow roots in it, leaving out what `skip` says is the canvas's. */
export function pageShape(doc: Document, skip?: (el: Element) => boolean): PageShape {
  const shape: PageShape = { text: 0, elements: 0, media: 0, errors: 0, headings: [], alerts: 0 };
  const words: string[] = [];
  const stack: Node[] = doc.body ? [...doc.body.childNodes] : [];
  while (stack.length) {
    const node = stack.pop() as Node;
    if (node.nodeType === Node.TEXT_NODE) words.push(node.nodeValue ?? '');
    else if (node instanceof Element && shown(node, skip)) {
      shape.elements++;
      if (MEDIA.has(node.localName)) shape.media++;
      noteSaid(node, shape);
      stack.push(...node.childNodes);
      // What a component shows from its open shadow root, which the snapshot writes out too (pageSerialize.ts).
      if (node.shadowRoot) stack.push(...node.shadowRoot.childNodes);
    }
  }
  const text = words.map((w) => w.replace(/\s+/g, ' ').trim()).filter(Boolean);
  shape.text = text.reduce((n, w) => n + w.length, 0);
  shape.errors = text.reduce((n, w) => n + (w.match(ERROR_WORDING)?.length ?? 0), 0);
  return shape;
}

/** Seen by a person, where the browser can say. */
export const visible = (el: Element): boolean => el.checkVisibility?.({ visibilityProperty: true }) ?? true;

const words = (el: Element) => (el.textContent ?? '').replace(/\s+/g, ' ').trim();

function noteSaid(el: Element, shape: PageShape): void {
  if (el.matches('[aria-busy="true"]') && visible(el)) shape.alerts++;
  if (el.matches('[role="alert"]') && words(el) && visible(el)) shape.alerts++;
  if (shape.headings.length >= MAX_HEADINGS || !el.matches(HEADINGS) || !visible(el)) return;
  const said = words(el).replace(/\d+/g, '#').slice(0, HEADING_TEXT);
  if (said) shape.headings.push(said);
}

const shown = (el: Element, skip?: (el: Element) => boolean) => !NOT_SHOWN.has(el.localName) && !skip?.(el);

const near = (now: number, good: number, slack: number) => now <= good * RATIO + slack && good <= now * RATIO + slack;

/** Whether a page looks like its last good one: about as big, and no error wording it didn't have then. */
export function looksLike(now: PageShape, good: PageShape): boolean {
  return (
    near(now.text, good.text, SLACK.text) &&
    near(now.elements, good.elements, SLACK.elements) &&
    now.errors <= good.errors
  );
}

/**
 * Whether a page of another size than its good one is still that page working: it says every heading the good one said,
 * with no new error wording, alert or busy mark. A page that shrank needs two headings or more to say so, since the one
 * an error state leaves standing is often the layout's. A page with no headings says nothing to go by.
 */
export function stillSays(now: PageShape, good: PageShape): boolean {
  if (now.errors > good.errors || now.alerts > good.alerts || good.headings.length === 0) return false;
  const said = new Set(now.headings);
  if (!good.headings.every((h) => said.has(h))) return false;
  return good.headings.length > 1 || (now.text >= good.text && now.elements >= good.elements);
}

/** Nothing to see: no text and no pictures. */
export const blankShape = (s: PageShape): boolean => s.text === 0 && s.media === 0;
