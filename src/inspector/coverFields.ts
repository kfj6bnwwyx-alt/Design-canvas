// What is typed in a page's fields, kept out of a picture of it (SPEC.md, "What is left out of a copy of a page"): the
// field is drawn with its box and nothing in it, as a snapshot has it. Beside coverPrivate.ts, which covers what is marked.

import { type EmptyFields, secretName } from '../shared/privacy.ts';
import { typedText } from './pagePrivacy.ts';
import { underPrivate } from './pagePrivate.ts';

const FIELDS = 'input,textarea,[contenteditable],[role="textbox"]';
/** Inputs that show no text, or whose text is their label. */
const NO_TEXT = new Set('hidden checkbox radio range color file submit button reset image'.split(' '));

/** Drawn as nothing: the fill is what text is painted in, whatever its colour. */
export const NO_TYPING = [
  ['transition', 'none'],
  ['animation', 'none'],
  ['-webkit-text-fill-color', 'transparent'],
  ['text-shadow', 'none'],
  ['text-decoration', 'none'],
] as const;

/** For a field the page fills between the cover and the picture; one showing its placeholder has nothing in it. */
export const LATE_FIELDS: Record<EmptyFields, string> = {
  all: ':is(input:not([type="submit" i],[type="button" i],[type="reset" i]),textarea):not(:placeholder-shown)',
  secret: 'input[type="password" i]:not(:placeholder-shown)',
};

const hasTyping = (el: Element): boolean => {
  if (el.localName === 'input')
    return !NO_TEXT.has((el as HTMLInputElement).type) && (el as HTMLInputElement).value !== '';
  if (el.localName === 'textarea') return (el as HTMLTextAreaElement).value !== '';
  return typedText(el) && el.childNodes.length > 0;
};

const isSecret = (el: Element): boolean =>
  ['type', 'name', 'id', 'autocomplete'].some((a) => secretName(el.getAttribute(a) ?? ''));

/** The fields with something in them that a picture is to have nothing in; those in a marked part are covered with it. */
export const filled = (roots: ParentNode[], which: EmptyFields): Element[] =>
  roots
    .flatMap((root) => [...root.querySelectorAll(FIELDS)])
    .filter((el) => hasTyping(el) && (which === 'all' || isSecret(el)) && !underPrivate(el));

/** What is written in an editable part with its own colours, or as a picture. */
export const writtenIn = (el: Element): Element[] =>
  ['input', 'textarea'].includes(el.localName) ? [] : [...el.querySelectorAll('*')];

export const isEmptied = (el: Element): boolean =>
  /^(transparent|rgba\(.*,\s*0\))$/.test(getComputedStyle(el).getPropertyValue('-webkit-text-fill-color'));
