// How a file writes one component's tag: what each says for each attribute, and what it puts between the tags. Read as
// `routeJsx.ts` reads a `<Route>`, never run. A value worked out in code is null, never its text.

import { MAX_COMPONENT_NAME } from '../../src/shared/components.ts';
import { stringAt } from '../detect/jsLiteral.ts';
import { type JsxPart, type JsxTag, readJsxTag } from '../detect/jsxTag.ts';
import { SourceCode } from './sourceCode.ts';

export interface Use {
  /** Each attribute written, and what stands between the tags as `children`; null where code works it out. */
  values: Record<string, string | null>;
  /** A spread may set any prop not written after it. */
  spread: boolean;
}

export interface Uses {
  uses: Use[];
  /** Not all of the file was gone over. */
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

/** One attribute's name and what it says. A bound one (`:size`, `bind:value`) is worked out in code. */
function attribute(source: SourceCode, base: number, part: Extract<JsxPart, { spread: false }>) {
  const bound = /^(?::|v-bind:|bind:)/.exec(part.name)?.[0];
  if (bound) return { name: camel(part.name.slice(bound.length)), value: null };
  const name = part.name.includes(':') ? part.name : camel(part.name);
  if (part.value === null) return { name, value: 'true' };
  const at = base + part.value;
  const c = source.code[at];
  if (c === '{') return { name, value: inBraces(source, at, base + part.end) };
  return { name, value: c === '"' || c === "'" ? source.string(at) : null };
}

/** Svelte's `{size}`, which `readJsxTag` steps over as it does a comment. */
const shorthands = (text: string): string[] =>
  Array.from(text.matchAll(/(?<![=\w$])\{\s*([A-Za-z_$][\w$]*)\s*\}/g), (m) => m[1]);

function readUse(source: SourceCode, base: number, tag: JsxTag): Use {
  const values: Use['values'] = {};
  let spread = false;
  for (const part of tag.parts) {
    if (part.spread || (!part.spread && part.name === 'v-bind')) {
      // What was written before it may be overridden.
      for (const key of Object.keys(values)) values[key] = null;
      spread = true;
    } else if (part.name !== 'key' && part.name !== 'ref') {
      const { name, value } = attribute(source, base, part);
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
    if (m[1]) depth--;
    else if (!readJsxTag(code, m.index + m[0].length).selfClosing) depth++;
    if (!depth) return /^\s*>$/.test(code.slice(m.index + m[0].length)) ? name : null;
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

interface Open {
  name: string;
  use: Use;
  from: number;
}

/** Goes over one file's tags of a component, in order. */
class Reading {
  readonly found: Uses = { uses: [], partial: false };
  private readonly open: Open[] = [];
  private left: number;

  constructor(
    private readonly source: SourceCode,
    private readonly svelte: boolean,
  ) {
    // A hostile file can't have every one of its tags read to the end of it.
    this.left = source.code.length * 4 + 100_000;
  }

  /** A closing tag at `at`: what was between it and its own opening one. */
  close(name: string, at: number): void {
    const found = this.open.findLastIndex((o) => o.name === name);
    if (found < 0) return;
    const [{ use, from }] = this.open.splice(found);
    const said = contentOf(this.source, from, at);
    if (said !== undefined) use.values.children = said;
  }

  /** An opening tag whose name ends at `base`; false when no more should be read. */
  take(name: string, base: number): boolean {
    const window = this.source.code.slice(base, base + WINDOW);
    const tag = readJsxTag(window, 0);
    this.left -= tag.end;
    if (!tag.closed || this.left < 0) this.found.partial = true;
    if (this.left < 0) return false;
    const use = readUse(this.source, base, tag);
    if (this.svelte) for (const short of shorthands(window.slice(0, tag.end))) use.values[short] = null;
    this.found.uses.push(use);
    if (!tag.selfClosing) this.open.push({ name, use, from: base + tag.end });
    return true;
  }
}

/** The uses of a component in one file; `isOne` says whether a name the file writes a tag by is that component. */
export function usesIn(file: string, text: string, isOne: (written: string) => boolean): Uses {
  const source = new SourceCode(text);
  const isVue = file.endsWith('.vue');
  const reading = new Reading(source, file.endsWith('.svelte'));
  for (const m of source.code.matchAll(TAG)) {
    const [whole, closing, name] = m;
    if (!isOne(name) && !(isVue && name.includes('-') && isOne(pascal(name)))) continue;
    if (closing) reading.close(name, m.index);
    else if (!reading.take(name, m.index + whole.length)) break;
  }
  return reading.found;
}
