// Options of a component (SPEC.md "Options of a component"): several versions of one drawn side by side, and one picked
// for everywhere. What a tab asks for names the component by its id alone; the server says the rest. Pure.

import type { AskedCell } from './componentSheet.ts';
import { MAX_COMPONENT_NAME } from './components.ts';
import { isObject, str } from './guards.ts';
import { clip } from './text.ts';

/** How many props or slots an option may say it adds. */
export const MAX_ADDS = 10;

/** The component an option on the board is of. */
export interface OptionComponent {
  id: string;
  name: string;
}

/** Options of a component to draw, or the one picked to build. Only `key`, `id` and `adds` are a tab's to say. */
export interface ComponentRequest extends OptionComponent {
  /** What the tab knows its run by (`Turn.making`). */
  key: string;
  file: string;
  /** Every example its sheet has. */
  cells: AskedCell[];
  /** The element of its sheet that was selected as they were asked for in the ask box: the server's to say. */
  selected?: { selector: string; text: string; html: string };
  /** The props or slots the option picked would add. */
  adds?: string[];
}

const KEY = /^[\w-]{1,40}$/;
const MAX_ID = 1000;

const isId = (v: unknown): v is string => str(v, MAX_ID) && v !== '';

/** The names in untrusted JSON of what an option adds, each once. */
export function parseAdds(v: unknown): string[] {
  if (!Array.isArray(v)) return [];
  const names = v.filter((name) => typeof name === 'string').map((name) => name.trim().slice(0, MAX_COMPONENT_NAME));
  return [...new Set(names.filter(Boolean))].slice(0, MAX_ADDS);
}

/** What was asked, from untrusted JSON, or null when it isn't whole. */
export function parseComponentRequest(v: unknown): ComponentRequest | null {
  if (!isObject(v) || !str(v.key) || !KEY.test(v.key) || !isId(v.id)) return null;
  const adds = parseAdds(v.adds);
  return { key: v.key, id: v.id, name: '', file: '', cells: [], ...(adds.length && { adds }) };
}

/** Which component an option is of, from untrusted JSON (a saved board, an event), or null. */
export const parseOptionComponent = (v: unknown): OptionComponent | null =>
  isObject(v) && isId(v.id) && str(v.name) && v.name ? { id: v.id, name: v.name.slice(0, MAX_COMPONENT_NAME) } : null;

/** What an option adds and whose it is, for a screen: neither where it isn't said; an empty list says it adds nothing. */
export function parseOptionFacts(v: Record<string, unknown>): { adds?: string[]; component?: OptionComponent } {
  const component = parseOptionComponent(v.component);
  return { ...(Array.isArray(v.adds) && { adds: parseAdds(v.adds) }), ...(component && { component }) };
}

/** The words before the names of what an option adds, which there is room for or not. */
export const addsWords = (adds: readonly string[]): string => `Adds ${adds.length === 1 ? 'a prop' : 'props'}:`;

/** What an option adds, on its name bar; null for one that adds nothing. */
export const addsText = (adds: readonly string[] | undefined): string | null =>
  adds?.length ? `${addsWords(adds)} ${adds.join(', ')}` : null;

/** What is asked for where the person wrote nothing. */
export const DEFAULT_WISH = 'Show me clearly different versions of it.';

/** What a request to draw options is called: the component, and the start of what the person wrote. */
export const optionsTitle = (name: string, what: string): string =>
  clip(`Explore options for ${name}${what === DEFAULT_WISH ? '' : `: ${what}`}`, 120);
