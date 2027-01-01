// How a file writes one component's tag: what each says for each attribute, and what it puts between the tags. Read as
// `routeJsx.ts` reads a `<Route>`, never run. A value worked out in code is null, never its text.

import path from 'node:path';
import { MAX_COMPONENT_NAME } from '../../src/shared/components.ts';
import { stringAt } from '../detect/jsLiteral.ts';
import { type JsxPart, type JsxTag, readJsxTag } from '../detect/jsxTag.ts';
import { ReadBudget } from '../readBudget.ts';
import { givesAway } from './givenAway.ts';
import { SourceCode } from './sourceCode.ts';

export interface Use {
  /** Each attribute written, and what stands between the tags as `children`; null where code works it out. */
  values: Record<string, string | null>;
  /** A spread may set any prop not written after it. */
  spread: boolean;
}

export interface Uses {
  uses: Use[];
  /** There may be more in the file, or more to one of them: not all of it was gone over, or some can't be told. */
  partial: boolean;
}

/** The longest tag and the longest content of one that are read. */
const WINDOW = 8000;
const TAG = /<(\/?)([A-Za-z_$][\w$.-]*)(?=[\s/>])/g;

const camel = (name: string) => name.replace(/-(\w)/g, (_, c: string) => c.toUpperCase());
const pascal = (name: string) => camel(`-${name}`);

/** What a value written in braces says, when it is one literal. */
function inBraces(source: SourceCode, from: number, to: number): string | null {
  const { code } = source;
  const inner = code.slice(from + 1, to - 1).trim();
  if (/^(true|false|-?\d+(\.\d+)?)$/.test(inner)) return inner;
  if (stringAt(inner, 0)?.end !== inner.length) return null;
  const said = source.string(code.indexOf(inner[0], from + 1));
  return inner[0] === '`' && said.includes('${') ? null : said;
}

/** What an attribute's quotes hold. Svelte works out what is in braces there too. */
function quoted(source: SourceCode, at: number, svelte: boolean): string | null {
  const said = source.string(at);
  return svelte && said.includes('{') ? null : said;
}

/** One attribute's name and what it says. A bound one (`:size`, `bind:value`) is worked out in code. */
function attribute(source: SourceCode, base: number, part: Extract<JsxPart, { spread: false }>, svelte: boolean) {
  const bound = /^(?::|v-bind:|bind:)/.exec(part.name)?.[0];
  if (bound) return { name: camel(part.name.slice(bound.length)), value: null };
  const name = part.name.includes(':') ? part.name : camel(part.name);
  if (part.value === null) return { name, value: 'true' };
  const at = base + part.value;
  const c = source.code[at];
  if (c === '{') return { name, value: inBraces(source, at, base + part.end) };
  return { name, value: c === '"' || c === "'" ? quoted(source, at, svelte) : null };
}

/** Svelte's `{size}`, which `readJsxTag` steps over as it does a comment. */
const shorthands = (text: string): string[] =>
  Array.from(text.matchAll(/(?<![=\w$])\{\s*([A-Za-z_$][\w$]*)\s*\}/g), (m) => m[1]);

function readUse(source: SourceCode, base: number, tag: JsxTag, svelte: boolean): Use {
  const values: Use['values'] = {};
  let spread = false;
  for (const part of tag.parts) {
    if (part.spread || (!part.spread && part.name === 'v-bind')) {
      // What was written before it may be overridden.
      for (const key of Object.keys(values)) values[key] = null;
      spread = true;
    } else if (part.name !== 'key' && part.name !== 'ref') {
      const { name, value } = attribute(source, base, part, svelte);
      values[name.slice(0, MAX_COMPONENT_NAME)] = value?.slice(0, MAX_COMPONENT_NAME) ?? null;
    }
  }
  return { values, spread };
}

/** The name of the component that is all there is between two places, when it is one. */
function onlyElement(code: string): string | null {
  const open = /^<([A-Z][\w$.]*)(?=[\s/>])/.exec(code);
  if (!open) return null;
  const [whole, name] = open;
  const tag = readJsxTag(code, whole.length);
  if (tag.selfClosing) return tag.end === code.length ? name : null;
  let depth = 1;
  const again = new RegExp(`<(/?)${name.replace(/[$.]/g, '\\$&')}(?=[\\s/>])`, 'g');
  again.lastIndex = tag.end;
  for (let m = again.exec(code); m; m = again.exec(code)) {
    const end = m.index + m[0].length;
    if (m[1]) depth--;
    else {
      // On from the tag's end: what its attributes hold opens and closes there, and nothing is gone over twice.
      const inner = readJsxTag(code, end);
      if (!inner.selfClosing) depth++;
      again.lastIndex = inner.end;
    }
    if (!depth) return /^\s*>$/.test(code.slice(end)) ? name : null;
  }
  return null;
}

/** What stands between a tag and its close: nothing, a component's name, plain text, or (null) something worked out. */
function contentOf(source: SourceCode, from: number, to: number): string | null | undefined {
  if (to - from > WINDOW) return null;
  const inner = source.code.slice(from, to).trim();
  if (!inner) return undefined;
  const element = onlyElement(inner);
  if (element) return element.slice(0, MAX_COMPONENT_NAME);
  if (/[<{]/.test(inner)) return null;
  return source.written(from, to).trim().replace(/\s+/g, ' ').slice(0, MAX_COMPONENT_NAME) || undefined;
}

const TEMPLATE = /<(\/?)template(?=[\s/>#])/g;
/** `#footer`, `v-slot:footer`, or either with what the slot gives (`#footer="{ item }"`). */
const SLOT_OF = /^[^>]*?\s(?:#|v-slot:)([\w-]+)/;

interface Filled {
  /** What each named slot is given, by where it stands. */
  slots: { name: string; from: number; to: number }[];
  /** Where something else stands, for the unnamed one. */
  rest: [number, number][];
}

/** Vue's `<template #footer>`s that stand directly between two places. */
function templatesIn(source: SourceCode, from: number, to: number): Filled {
  const out: Filled = { slots: [], rest: [] };
  let [depth, at, begun] = [0, from, { name: '', from }];
  for (const m of source.code.slice(from, to).matchAll(TEMPLATE)) {
    const place = from + m.index;
    if (m[1]) depth = Math.max(0, depth - 1);
    else depth++;
    if (!m[1] && depth === 1) {
      const head = source.code.slice(place + m[0].length, Math.min(to, place + 500));
      out.rest.push([at, place]);
      const end = readJsxTag(head, 0).end;
      begun = { name: SLOT_OF.exec(` ${head.slice(0, end)}`)?.[1] ?? '', from: place + m[0].length + end };
    } else if (m[1] && depth === 0) {
      if (begun.name) out.slots.push({ ...begun, to: place });
      at = source.code.indexOf('>', place) + 1;
    }
  }
  out.rest.push([at, to]);
  return out;
}

/** The named slots that something put between the tags says it is for, in Svelte and Astro. */
const SAID_SLOTS = /(?<=\sslot\s?=\s?)["']|\{#snippet\s([A-Za-z_$][\w$]*)/g;

type Said = Record<string, string | null | undefined>;

/** What Vue's templates give each slot, and what is left for the unnamed one. */
function vueSlots(source: SourceCode, from: number, to: number): Said {
  const { slots, rest } = templatesIn(source, from, to);
  const others = rest.map(([a, b]) => contentOf(source, a, b)).filter((said) => said !== undefined);
  const said: Said = { children: others.length > 1 ? null : others[0] };
  for (const { name, ...at } of slots) said[name === 'default' ? 'children' : name] = contentOf(source, at.from, at.to);
  return said;
}

/** What stands between the tags of a use, by the slot it goes in. */
function filled(source: SourceCode, [from, to]: [number, number], kind: string): Said {
  if (to - from > WINDOW) return { children: null };
  const inner = source.code.slice(from, to);
  if (kind === 'vue' && inner.includes('<template')) return vueSlots(source, from, to);
  const children = contentOf(source, from, to);
  const named = kind === 'svelte' || kind === 'astro' ? [...inner.matchAll(SAID_SLOTS)] : [];
  if (!named.length) return { children };
  // What is left for the unnamed one isn't taken apart from what the others are given.
  const said: Said = { children: null };
  for (const m of named) said[m[1] ?? source.string(from + m.index)] = null;
  return said;
}

interface Open {
  name: string;
  use: Use;
  from: number;
}

/** Goes over one file's tags of a component, in order. */
class Reading {
  readonly found: Uses = { uses: [], partial: false };
  private readonly open: Open[] = [];

  constructor(
    private readonly source: SourceCode,
    private readonly budget: ReadBudget,
    /** The file's extension: what each framework writes otherwise. */
    private readonly kind: string,
  ) {}

  /** A closing tag at `at`: what was between it and its own opening one. False when no more should be read. */
  close(name: string, at: number): boolean {
    const found = this.open.findLastIndex((o) => o.name === name);
    // One that closes what wasn't taken for a tag (`Save<Button>`, which reads as a type does).
    if (found < 0) this.found.partial = true;
    if (!this.budget.spend(found < 0 ? this.open.length : this.open.length - found)) return false;
    if (found < 0) return true;
    const [{ use, from }] = this.open.splice(found);
    // It is gone over a few times: for what it is, and for the slots it names.
    if (!this.budget.spend(Math.min(at - from, WINDOW) * 3)) return false;
    for (const [slot, said] of Object.entries(filled(this.source, [from, at], this.kind))) {
      if (said !== undefined) use.values[slot.slice(0, MAX_COMPONENT_NAME)] = said;
    }
    return true;
  }

  /** An opening tag whose name ends at `base`; false when no more should be read. */
  take(name: string, base: number): boolean {
    const window = this.source.code.slice(base, base + WINDOW);
    const tag = readJsxTag(window, 0);
    // Attributes are read a character at a time, which takes as long as going over several.
    if (!this.budget.spend(tag.end * 4)) return false;
    if (!tag.closed) this.found.partial = true;
    const use = readUse(this.source, base, tag, this.kind === 'svelte');
    if (this.kind === 'svelte') for (const short of shorthands(window.slice(0, tag.end))) use.values[short] = null;
    this.found.uses.push(use);
    if (!tag.selfClosing) this.open.push({ name, use, from: base + tag.end });
    return true;
  }
}

/**
 * Whether what looks like a tag stands right after a name with no attributes: a type (`useRef<Button | null>`), or a tag
 * that text runs into, which its closing one tells.
 */
const isGeneric = (code: string, at: number, end: number): boolean =>
  /[\w$]/.test(code[at - 1] ?? '') && /^\s*[>|&]/.test(code.slice(end, end + 200));

/**
 * The uses of a component in one file that imports it; `isOne` says whether a name the file writes a tag by is that
 * component. Where it can't be told that they are all there are, they are `partial`.
 */
export function usesIn(
  file: string,
  text: string,
  isOne: (written: string) => boolean,
  budget: ReadBudget = new ReadBudget(),
): Uses {
  if (!budget.file(text.length)) return { uses: [], partial: true };
  const source = new SourceCode(text);
  const kind = path.posix.extname(file).slice(1);
  const known = new Map<string, boolean>();
  const isIts = (name: string): boolean => {
    const said = known.get(name) ?? (isOne(name) || (kind === 'vue' && name.includes('-') && isOne(pascal(name))));
    known.set(name, said);
    return said;
  };
  const reading = new Reading(source, budget, kind);
  let tags = 0;
  for (const m of source.code.matchAll(TAG)) {
    const [whole, closing, name] = m;
    if (!isIts(name)) continue;
    tags++;
    const end = m.index + whole.length;
    if (!closing && isGeneric(source.code, m.index, end)) continue;
    if (!(closing ? reading.close(name, m.index) : reading.take(name, end))) break;
  }
  const { uses, partial } = reading.found;
  const isShort = () => Array.from(text.matchAll(TAG)).filter((m) => isIts(m[2])).length > tags;
  if (partial || budget.ranOut || !uses.length || source.unsure.length > 0) return { uses, partial: true };
  const more = !budget.spend(text.length * 4) || isShort() || givesAway(source.code, text, kind, isIts);
  return { uses, partial: more };
}
