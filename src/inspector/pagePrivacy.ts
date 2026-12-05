// What a last-seen snapshot leaves out of a page's fields (SPEC.md, "Last-seen snapshots"). Fields are written empty:
// a framework mirrors what's typed into the markup (React into a controlled input's `value` and a textarea's text), so
// the markup's defaults can't be told apart from typing. A button's value is its label, and a checkbox, radio or
// select shows a choice rather than text, so those stay as the page shows them; a `<button>`'s value isn't shown, so it
// goes. Attributes named like a secret keep their name, so selectors on them still match, and lose their value, as do
// framework state in attributes (`stateBlob`) and the query of an address in a `<meta>` (`metaContent`).

/** Inputs whose value is their label. */
const BUTTON_INPUTS = new Set(['submit', 'button', 'reset', 'image']);
/**
 * Found anywhere in a name, lowercased with its separators taken out: HTML lowercases attribute names, so
 * `data-accessToken` arrives as `data-accesstoken`. Too long to sit inside an ordinary word by chance.
 */
const SECRET_PARTS = [
  'token',
  'secret',
  'passw',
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
const SECRET_WORDS = new Set(['auth', 'session', 'sid']);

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
 * included, and other JSON past `MOST_STATE` is the same kind of thing. Nothing shows it, so a snapshot keeps none.
 */
export function stateBlob(name: string, value: string): boolean {
  const json = /^\s*[[{]/.test(value);
  return json && (name.toLowerCase() === 'data-page' || value.length > MOST_STATE);
}

/** An address in a `<meta>` (`og:image`), whole or from the root, without its query, where a signed link keeps its signature. */
export function metaContent(value: string): string {
  if (!/^(https?:\/\/|\/)\S*$/i.test(value)) return value;
  return value.replace(/[?#].*$/, '');
}

/** An element whose text is someone's typing: a textarea, or what's editable in place. */
export function typedText(el: Element): boolean {
  if (el.localName === 'textarea' || el.getAttribute('role') === 'textbox') return true;
  const editable = el.getAttribute('contenteditable');
  return editable !== null && editable.toLowerCase() !== 'false';
}

/** A field's attributes as a snapshot keeps them: empty, but for a button's label and what a choice shows now. */
export function fieldState(el: Element, list: Map<string, string>): void {
  if (el.localName === 'option') {
    choose(list, 'selected', (el as HTMLOptionElement).selected);
    return;
  }
  if (el.localName === 'button') list.delete('value');
  if (el.localName !== 'input') return;
  const type = (el.getAttribute('type') ?? '').toLowerCase();
  if (type === 'checkbox' || type === 'radio') choose(list, 'checked', (el as HTMLInputElement).checked);
  if (!BUTTON_INPUTS.has(type) || secretName(el.getAttribute('name') ?? '')) list.delete('value');
}

function choose(list: Map<string, string>, name: string, on: boolean): void {
  if (on) list.set(name, '');
  else list.delete(name);
}

/** `<meta name="csrf-token" content="…">` and the like. */
export const secretMeta = (el: Element) =>
  ['name', 'property', 'http-equiv', 'itemprop'].some((a) => secretName(el.getAttribute(a) ?? ''));
