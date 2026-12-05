// What a last-seen snapshot leaves out of a page's fields (SPEC.md, "Last-seen snapshots"). Fields are written empty:
// a framework mirrors what's typed into the markup (React into a controlled input's `value` and a textarea's text), so
// the markup's defaults can't be told apart from typing. A button's value is its label, and a checkbox, radio or
// select shows a choice rather than text, so those stay as the page shows them. Attributes named like a secret keep
// their name, so selectors on them still match, and lose their value.

/** Inputs whose value is their label. */
const BUTTON_INPUTS = new Set(['submit', 'button', 'reset', 'image']);
/** Whole words that make a name a secret's. */
const SECRET_WORDS = new Set([
  'token',
  'secret',
  'password',
  'passwd',
  'apikey',
  'csrf',
  'xsrf',
  'auth',
  'session',
  'nonce',
]);

/** A name's words, split on `-`, `_`, `:`, `.` and case changes: `data-apiKey` is data, api, key. */
const words = (name: string): string[] =>
  name
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .split(/[\s\-_:.]+/)
    .filter(Boolean);

/** Whether a name has a secret's word in it: `data-auth-token`, `csrf-param`, `api_key`, but not `author` or `footprint`. */
export function secretName(name: string): boolean {
  const w = words(name);
  return w.some((word, i) => SECRET_WORDS.has(word) || (word === 'api' && w[i + 1] === 'key'));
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
