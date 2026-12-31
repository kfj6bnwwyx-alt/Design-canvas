// What a last-seen snapshot leaves out of a page's fields (SPEC.md, "Last-seen snapshots"). Fields are written empty:
// a framework mirrors what's typed into the markup (React into a controlled input's `value` and a textarea's text), so
// the markup's defaults can't be told apart from typing. A button's value is its label, and a checkbox, radio or
// select shows a choice rather than text, so those stay as the page shows them; a `<button>`'s value isn't shown, so it
// goes. Attributes named like a secret keep their name, so selectors on them still match, and lose their value, as do
// framework state in attributes, a one-time value in a link's query and the query of an address in a `<meta>`: those
// rules are src/shared/privacy.ts's, the same for every copy of a page.

import { secretName, valueLeftOut } from '../shared/privacy.ts';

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
  if (valueLeftOut(el.localName, (name) => el.getAttribute(name))) forgetValue(el, list);
  if (el.localName !== 'input') return;
  const type = (el.getAttribute('type') ?? '').toLowerCase();
  if (type === 'checkbox' || type === 'radio') choose(list, 'checked', (el as HTMLInputElement).checked);
}

/** The value, and any `data-*` that says the same again (a framework's `data-initial`); a hidden field's all go. */
function forgetValue(el: Element, list: Map<string, string>): void {
  list.delete('value');
  const said = new Set([el.getAttribute('value'), (el as HTMLInputElement).value].filter(Boolean));
  const unseen = el.getAttribute('type')?.toLowerCase() === 'hidden' || secretName(el.getAttribute('name') ?? '');
  for (const [name, value] of list) if (name.startsWith('data-') && (unseen || said.has(value))) list.set(name, '');
}

function choose(list: Map<string, string>, name: string, on: boolean): void {
  if (on) list.set(name, '');
  else list.delete(name);
}

/** `<meta name="csrf-token" content="…">` and the like. */
export const secretMeta = (el: Element) =>
  ['name', 'property', 'http-equiv', 'itemprop'].some((a) => secretName(el.getAttribute(a) ?? ''));
