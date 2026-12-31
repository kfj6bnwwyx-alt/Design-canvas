// What a page marks private, and what is a secret by its name: the one rule for every place the canvas copies a page
// out to (SPEC.md, "What is left out of a copy of a page"). The snapshots' writer, the selection and comment anchors, a
// picture's element map, the publisher and the server's own check all go by this file, so none of them can differ.
// Only text and names in here: finding what is marked is the DOM's part (src/inspector/pagePrivate.ts) and the
// server's (server/privateHtml.ts).

/** The marks, as selectors: the canvas's own, then those of session recorders (PostHog, FullStory, Hotjar, Sentry, rrweb, LogRocket's `data-private`). */
export const PRIVATE_MARKS = [
  '[data-canvas-private]',
  '[data-private]',
  '[data-sl="mask"]',
  '.ph-no-capture',
  '.fs-mask',
  '.fs-exclude',
  '[data-hj-suppress]',
  '.sentry-mask',
  '.sentry-block',
  '[data-rrweb-ignore]',
  '.rr-block',
] as const;

/** The attribute a masked element is given: a copy's own rules go by it, and a copy of a copy is masked again. */
export const MASKED = 'data-canvas-masked';

/** Leaves backgrounds, and the pictures of masks, borders and lists, out of what is masked: a stylesheet still names them. */
export const MASKED_CSS =
  `[${MASKED}],[${MASKED}] *,[${MASKED}]::before,[${MASKED}]::after,[${MASKED}] *::before,[${MASKED}] *::after{` +
  'background-image:none!important;mask-image:none!important;border-image-source:none!important;' +
  'list-style-image:none!important}';

/** The attributes marks are made of, for telling a mark with no selector engine. */
const MARK_ATTRIBUTES = new Set([
  'data-canvas-private',
  'data-private',
  'data-hj-suppress',
  'data-rrweb-ignore',
  MASKED,
]);
const MARK_CLASSES = new Set(PRIVATE_MARKS.filter((m) => m.startsWith('.')).map((m) => m.slice(1)));

/** Whether an element with these attributes carries a mark, or was masked already. */
export function hasPrivateMark(attributes: Iterable<{ name: string; value: string }>): boolean {
  for (const { name, value } of attributes) {
    if (MARK_ATTRIBUTES.has(name) || (name === 'data-sl' && value === 'mask')) return true;
    if (name === 'class' && value.split(/\s+/).some((c) => MARK_CLASSES.has(c))) return true;
  }
  return false;
}

const BLOCK = '█';

/** The text with each character but a space as a block: the same length, so the layout is about the same. */
export const maskText = (text: string): string => text.replace(/\S/g, BLOCK);

/** Whether a text is nothing but blocks: there is nothing in it to call an element by. */
export const isMasked = (text: string): boolean => text.includes(BLOCK) && /^[█…\s]*$/.test(text);

/* ------------------------------------------------------------------ secrets by name */

/**
 * Found anywhere in a name, lowercased with its separators taken out: HTML lowercases attribute names, so
 * `data-accessToken` arrives as `data-accesstoken`. Too long to sit inside an ordinary word by chance.
 */
const SECRET_PARTS = [
  'token',
  'secret',
  'passw',
  'passcode',
  'apikey',
  'csrf',
  'xsrf',
  'nonce',
  'jwt',
  'privatekey',
  'sessionid',
  'sessionkey',
  'authoriz',
  'credential',
  'bearer',
  'accesskey',
  'signature',
  'email',
];
/** Only as whole words: `author` and `sessions` are ordinary. */
const SECRET_WORDS = new Set(['auth', 'session', 'sid', 'otp', 'hmac', 'ssn', 'cvv', 'cvc', 'iban', 'phone']);

/** Whether a name is a secret's: `data-auth-token`, `data-csrftoken`, `data-jwt`, `api_key`, but not `data-author`. */
export function secretName(name: string): boolean {
  const lower = name.toLowerCase();
  const joined = lower.replace(/[\s\-_:.]+/g, '');
  if (SECRET_PARTS.some((part) => joined.includes(part))) return true;
  return lower.split(/[\s\-_:.]+/).some((word) => SECRET_WORDS.has(word));
}

/** Past this, a JSON attribute is state a framework keeps, not something the page shows. */
const MOST_STATE = 1000;

/**
 * A framework's page state in an attribute: Inertia's `data-page` holds every prop the page got, a user's details
 * included, and other JSON past `MOST_STATE` is the same kind of thing. Shorter JSON is one when a key in it is named
 * like a secret. Nothing shows it, so no copy keeps any.
 */
export function stateBlob(name: string, value: string): boolean {
  if (!/^\s*[[{]/.test(value)) return false;
  if (name.toLowerCase() === 'data-page' || value.length > MOST_STATE) return true;
  return [...value.matchAll(/["']([^"']{1,80})["']\s*:/g)].some(([, key]) => secretName(key));
}

/** An address in a `<meta>` (`og:image`), whole or from the root, without its query, where a signed link keeps its signature. */
export function metaContent(value: string): string {
  if (!/^(https?:\/\/|\/)\S*$/i.test(value)) return value;
  return value.replace(/[?#].*$/, '');
}

/**
 * What only an address calls a one-time or signing value, beside the names of `secretName`: elsewhere they are a
 * component's own words (`data-state="open"`, `data-pin`).
 */
const SECRET_KEYS = new Set(['code', 'sig', 'invite', 'state', 'pin']);
const secretKey = (key: string) => secretName(key) || SECRET_KEYS.has(key.toLowerCase());

/** Which of a query's values go. `bare` is a part with no `=`, a value as often as a name (`?abc123`). */
interface Drops {
  key: (key: string) => boolean;
  bare?: boolean;
}

/** A query's text (no `?`) with the values of the names `drop` says left out, and every name kept. */
const withoutValues = (query: string, drop: Drops): string =>
  query
    .split('&')
    .filter((pair) => !drop.bare || pair.includes('='))
    .map((pair) => {
      const [key] = pair.split('=', 1);
      return pair.includes('=') && drop.key(plain(key)) ? `${key}=` : pair;
    })
    .join('&');
const asQuery = (query: string) => (query ? `?${query}` : '');

function plain(key: string): string {
  try {
    return decodeURIComponent(key);
  } catch {
    return key;
  }
}

/** An address with the values dropped from its query, and from a query or a list of values in its hash. */
function dropped(address: string, drop: Drops): string {
  const [, path, query, hash] = /^([^?#]*)(\?[^#]*)?(#.*)?$/s.exec(address) ?? [];
  if (path === undefined) return address;
  const inHash = /^#([^?]*)\?(.*)$/s.exec(hash ?? '');
  const values = inHash ? `#${inHash[1]}${asQuery(withoutValues(inHash[2], drop))}` : hashValues(hash ?? '', drop);
  return path + asQuery(withoutValues(query?.slice(1) ?? '', drop)) + values;
}

/** A hash that is a list of values itself (`#access_token=…&state=…`), and not a route or a plain anchor. */
const hashValues = (hash: string, drop: Drops): string =>
  hash.includes('=') ? `#${withoutValues(hash.slice(1), drop)}` : hash;

/** An address without the values its query names like a secret: a reset link's `token`, a signed link's `sig`. */
export const withoutSecretQuery = (address: string): string => dropped(address, { key: secretKey });

/** What a Storybook's address says which story it is by: without them it is no page at all. */
const STORY_KEYS = new Set(['id', 'viewMode']);

/**
 * A page's address as others are given it: the path, the names in its query with their values left out (what a page
 * was asked for: a customer, a search, an invitation), and a hash that is a route. The names stay, so a reader can tell
 * the filtered page from the plain one. A story's address keeps what says which story it is.
 */
export function publicPage(page: string): string {
  const story = /^\/iframe\.html\?/.test(page);
  return dropped(page, { key: (key) => !(story && STORY_KEYS.has(key)), bare: true });
}

/* ------------------------------------------------------------------ attributes of what isn't marked */

/** Addresses a person follows, whose query may hold a one-time value. A picture's is left: it is needed to show it. */
const FOLLOWED = new Set(['href', 'action', 'formaction', 'cite', 'ping', 'xlink:href']);

/** An attribute's value as a copy of the page may have it, for an element that isn't marked: a secret's is emptied. */
export function openValue(name: string, value: string): string {
  if (secretName(name) || stateBlob(name, value)) return '';
  return FOLLOWED.has(name.toLowerCase()) ? withoutSecretQuery(value) : value;
}

/** A secret-named value in any address inside a value: a signed picture's `src`, one of a `srcset`, one in a style. */
const withoutSignatures = (value: string): string =>
  value.replace(/([?&#;])([\w.%[\]-]{1,80})=([^&#\s"'),;]+)/g, (all, before, key) =>
    secretKey(plain(key)) ? `${before}${key}=` : all,
  );

/** Inputs whose value is their label. */
const BUTTON_INPUTS = new Set(['submit', 'button', 'reset', 'image']);

/**
 * Whether a field's `value` is left out of a copy: what is typed, chosen or hidden in it, but not a button's label.
 * `of` gives the element's own attributes.
 */
export function valueLeftOut(tag: string, of: (name: string) => string | null | undefined): boolean {
  if (tag === 'button') return true;
  if (tag !== 'input') return false;
  return !BUTTON_INPUTS.has((of('type') ?? '').toLowerCase()) || secretName(of('name') ?? '');
}

/** A copied field's other places for its value: any `data-*` that says it again, and every one of a field never seen. */
export function saysValue(of: (name: string) => string | null | undefined, typed = '') {
  const said = new Set([of('value'), typed].filter(Boolean));
  const unseen = of('type')?.toLowerCase() === 'hidden' || secretName(of('name') ?? '');
  return (name: string, value: string): boolean => {
    const again = name.startsWith('data-') && value !== '';
    return again && (unseen || said.has(value) || /(^|-)(initial|default|value|raw)(-|$)/.test(name.slice(5)));
  };
}

type Attribute = { name: string; value: string };
const NAMED_BY = ['name', 'property', 'http-equiv', 'itemprop'];

/** Whether a `<meta>` is a secret's: `<meta name="csrf-token" content="…">`. */
export const secretMeta = (of: (name: string) => string | null | undefined): boolean =>
  NAMED_BY.some((a) => secretName(of(a) ?? ''));

/**
 * The attributes of an element that isn't marked, as others are given them: secrets, what is in a field and what says
 * it again emptied, a `<meta>`'s secret too. `typed` is what the field holds now. An element described by itself has no
 * need of its picture, so with `alone` a signed address says no signature either.
 */
export function openAttributes<T extends Attribute>(tag: string, attributes: T[], typed = '', alone = false): T[] {
  const of = (name: string) => attributes.find((a) => a.name === name)?.value;
  const field = valueLeftOut(tag, of) || tag === 'textarea';
  const again = field ? saysValue(of, typed) : () => false;
  const value = ({ name, value: v }: Attribute): string => {
    if ((field && name === 'value') || again(name, v)) return '';
    if (tag === 'meta' && name === 'content') return secretMeta(of) ? '' : metaContent(v);
    const open = openValue(name, v);
    return alone ? withoutSignatures(open) : open;
  };
  return attributes.map((a) => ({ ...a, value: value(a) }));
}

/* ------------------------------------------------------------------ attributes of what is marked */

const LENGTH = /^[\d.]{1,12}(px|%)?$/i;
const COUNT = /^\d{1,6}$/;
const NUMBERS = /^-?[\d.]{1,12}([\s,]+-?[\d.]{1,12}){3}$/;
const oneOf =
  (...words: string[]) =>
  (value: string) =>
    words.includes(value.toLowerCase());
const matching = (shape: RegExp) => (value: string) => shape.test(value.trim());

const INPUT_TYPES = oneOf(
  ...'text hidden search tel url email password date month week time datetime-local number range color'.split(' '),
  ...'checkbox radio file submit image reset button'.split(' '),
);

/**
 * All that a marked element, and what is in it, keeps of its attributes: what the page's layout needs, each held to
 * values that can't say anything else. Whatever isn't here goes: an attribute nobody thought of is left out, not kept.
 *
 * - `class`: the stylesheet gives the block its look by it (`quietClasses` takes out one with a text or address in it).
 * - `style`: layout properties only, in numbers and keywords (`layoutStyle`).
 * - `width`, `height`, `rows`, `cols`, `size`, `colspan`, `rowspan`, `span`, `viewBox`, `cellpadding`, `cellspacing`,
 *   `border`: sizes, as numbers.
 * - `type`: an input's own kinds, since a box to tick is not laid out as a line of text, and `hidden` isn't at all.
 * - `multiple`, `hidden`, `open`: whether a list is a box, and whether a part shows, with no value kept.
 * - `dir`, `align`, `valign`, `nowrap`, `wrap`: which way it is laid out, from the few words each has.
 * - `slot`, and a `<slot>`'s `name`: where a component puts a child. A name in a component's own code.
 */
const KEPT: Record<string, (value: string) => boolean> = {
  width: matching(LENGTH),
  height: matching(LENGTH),
  rows: matching(COUNT),
  cols: matching(COUNT),
  size: matching(COUNT),
  colspan: matching(COUNT),
  rowspan: matching(COUNT),
  span: matching(COUNT),
  cellpadding: matching(COUNT),
  cellspacing: matching(COUNT),
  border: matching(COUNT),
  viewbox: matching(NUMBERS),
  type: INPUT_TYPES,
  dir: oneOf('ltr', 'rtl', 'auto'),
  align: oneOf('left', 'right', 'center', 'justify'),
  valign: oneOf('top', 'middle', 'bottom', 'baseline'),
  wrap: oneOf('hard', 'soft', 'off'),
  slot: matching(/^[a-z][a-z-]{0,30}$/),
};
const FLAGS = new Set(['multiple', 'hidden', 'open', 'nowrap', MASKED]);

/** An attribute's value as something marked keeps it, or null where it keeps none. The same again for what it gives. */
export function keptUnderMark(tag: string, name: string, value: string): string | null {
  const lower = name.toLowerCase();
  if (FLAGS.has(lower)) return '';
  if (lower === 'class') return quietClasses(value) || null;
  if (lower === 'style') return layoutStyle(value) || null;
  const ok = lower === 'name' && tag === 'slot' ? KEPT.slot : Object.hasOwn(KEPT, lower) ? KEPT[lower] : null;
  return ok?.(value) ? value : null;
}

/** What a class says in its own brackets is a size and nothing else: `w-[40px]`, not `bg-[/jane.png]` or `[--n:jane]`. */
const quietBrackets = (c: string): boolean => {
  const [, before, inside] = /^([^[\]]*)\[([^[\]]*)\]$/.exec(c) ?? [];
  return inside !== undefined && before !== '' && layoutValue(inside.replaceAll('_', ' '));
};

/** Classes without those that hold a text or an address of their own (`bg-[url(/jane.png)]`, `before:content-['Jane']`). */
export const quietClasses = (value: string): string =>
  value
    .split(/\s+/)
    .filter((c) => c && !/["'<>]/.test(c) && (!c.includes('[') || quietBrackets(c)))
    .join(' ');

/** The properties that place and size a box. None of them paints or says anything. */
const LAYOUT = new RegExp(
  `^(${[
    'display|position|top|right|bottom|left|inset(-(block|inline)(-(start|end))?)?|float|clear|box-sizing|z-index',
    '(min-|max-)?(width|height|inline-size|block-size)|aspect-ratio|overflow(-[xy])?|visibility|vertical-align',
    '(margin|padding)(-(top|right|bottom|left|(block|inline)(-(start|end))?))?',
    'border(-(top|right|bottom|left))?-(width|style)|border(-(top|bottom)-(left|right))?-radius',
    'flex(-(grow|shrink|basis|direction|wrap|flow))?|order|(align|justify|place)-(content|items|self)|(row-|column-)?gap',
    'grid(-(auto-(rows|columns|flow)|template-(rows|columns)|row|column|(row|column)-(start|end)))?|columns|column-count',
    'font-size|line-height|letter-spacing|word-spacing|text-align|text-indent|white-space|table-layout|transform',
  ].join('|')})$`,
);

/** The words those properties may have. A custom name (a grid line's, a font's) is in none of them, so it goes. */
const LAYOUT_WORDS = new Set(
  [
    'none auto normal inherit initial unset revert block inline inline-block flex inline-flex grid inline-grid contents',
    'flow-root table inline-table table-row table-cell table-row-group table-header-group table-footer-group list-item',
    'table-column table-column-group table-caption static relative absolute fixed sticky left right top bottom center',
    'middle baseline sub super text-top text-bottom both border-box content-box hidden visible scroll clip collapse',
    'min-content max-content fit-content stretch start end flex-start flex-end self-start self-end space-between',
    'space-around space-evenly row column row-reverse column-reverse wrap nowrap wrap-reverse dense span auto-fill',
    'auto-fit solid dashed dotted double groove ridge inset outset justify pre pre-wrap pre-line break-spaces small',
    'medium large thin thick calc min max clamp minmax repeat translate translatex translatey translate3d scale scalex',
    'scaley rotate matrix matrix3d important first last safe unsafe',
  ].flatMap((words) => words.split(' ')),
);
const UNITS =
  /^(px|r?em|%|v[hwib]|vmin|vmax|[sdl]v[hw]|ch|ex|cap|ic|r?lh|cq[whib]|cqmin|cqmax|pt|pc|cm|mm|in|q|fr|deg|rad|turn)$/;

/** Numbers with their units, the words above, and what joins them: nothing that can be read as anything else. */
function layoutValue(value: string): boolean {
  if (value.length > 300 || !/^[\w\s.,()+*/%!-]+$/.test(value)) return false;
  return (value.toLowerCase().match(/[a-z][a-z\d-]*|-?\.?\d[\d.]*(e-?\d+)?[a-z%]*|-{2,}|_/g) ?? []).every((part) => {
    const unit = /^-?\.?\d[\d.]*(?:e-?\d+)?([a-z%]*)$/.exec(part)?.[1];
    return unit === undefined ? LAYOUT_WORDS.has(part) : unit === '' || UNITS.test(unit);
  });
}

/** An inline style's layout and nothing more: no custom property, colour, picture, `content` or name. */
export function layoutStyle(css: string): string {
  return css
    .split(';')
    .flatMap((part) => {
      const at = part.indexOf(':');
      const prop = part.slice(0, at).trim().toLowerCase();
      const value = part.slice(at + 1).trim();
      return at > 0 && LAYOUT.test(prop) && layoutValue(value) ? [`${prop}:${value}`] : [];
    })
    .join(';');
}

/* ------------------------------------------------------------------ an element's markup, as others are given it */

/** All that finding an element again asks of its markup: its tag and classes, and whether it was marked. */
export function openingTag(html: string): string {
  const tag = /^<([a-z][\w-]*)/i.exec(html)?.[1];
  if (!tag) return '';
  const masked = saysPrivate(html);
  const classes = masked ? '' : (/^<[^>]*?\sclass="([^"<>]*)"/.exec(html)?.[1] ?? '');
  return `<${tag}${classes ? ` class="${classes}"` : ''}${masked ? ` ${MASKED}` : ''}>`;
}

/** Whether an element's markup says that it is private: its opening tag was masked, or carries a mark. */
export function saysPrivate(html: string): boolean {
  const open = /^<[a-z][\w-]*((?:\s+[^\s=>"']+(?:="[^"]*")?)*)/i.exec(html)?.[1] ?? '';
  const attributes = [...open.matchAll(/([^\s=>"']+)(?:="([^"]*)")?/g)];
  return hasPrivateMark(attributes.map(([, name, value]) => ({ name: name.toLowerCase(), value: value ?? '' })));
}

/** Every attribute, then every class, a selector says, on whatever level: `div.ph-no-capture > [data-sl="mask"]`. */
function saidIn(selector: string): { name: string; value: string }[] {
  const ATTRIBUTE = /\[\s*([^\s[\]=~|^$*]+)\s*(?:[~|^$*]?=\s*(?:"([^"]*)"|'([^']*)'|([^\]]*)))?[^\]]*\]/g;
  const attributes = [...selector.matchAll(ATTRIBUTE)].map(([, name, a, b, c]) => ({
    name: name.toLowerCase(),
    value: a ?? b ?? c ?? '',
  }));
  const classes = [...selector.replace(ATTRIBUTE, '').matchAll(/\.((?:\\.|[\w-])+)/g)].map((m) => m[1]);
  return [...attributes, { name: 'class', value: classes.join(' ') }];
}

/**
 * Whether what was recorded of an element says that it, or something it is in, carries a mark: its selector names what
 * it is in, down to the element itself. No `.canvas/private.json` is needed to tell, so this holds with none.
 */
export const recordedUnderMark = (el: { selector?: string; classes?: string; html?: string }): boolean =>
  saysPrivate(el.html ?? '') ||
  hasPrivateMark([...saidIn(el.selector ?? ''), { name: 'class', value: el.classes ?? '' }]);

/** What the canvas says of what it masked, wherever Claude is given it. */
export const PRIVATE_NOTE =
  'Blocks (█) and data-canvas-masked stand for what the page marks private: it was left out on purpose. Find the ' +
  'element by its tag, its classes and its place, and don’t ask the page or the person for what it says.';

/* ------------------------------------------------------------------ a picture of a page */

/** What is private in a page, covered while its picture is taken (src/inspector/coverPrivate.ts). */
export interface PrivateCover {
  /** How many marked parts of the page are covered. */
  count: number;
  /** How many fields are drawn with nothing in them. */
  fields: number;
  /** Whether there is anything to cover, shown or not. */
  any: boolean;
  /** Whether nothing marked can be seen, what the page has added since included. */
  holds(): boolean;
  /** Put the page back as it was. */
  off(): void;
}

/** Which fields a picture has nothing in: every one, as a snapshot, or only a password's and those named like a secret. */
export type EmptyFields = 'all' | 'secret';

/** What a picture's private parts are covered by, and which of the elements looked for are private themselves. */
export interface Covered extends PrivateCover {
  found: boolean[];
}
