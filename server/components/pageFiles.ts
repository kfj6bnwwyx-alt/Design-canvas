// What tells a page apart from a component in a file's text: what a router shows at an address, and what the app starts
// from. Read as text, never run. Only what is certain is taken, since a component taken for a page reads *One-off*.

import { unitEnd } from '../detect/jsLiteral.ts';
import { maskSource } from './maskSource.ts';

/** A file that has a router in it. Without one, `component:` and `element:` mean anything. */
const ROUTING = /<Route\b|\bcreate\w*Router\b|\buseRoutes\b|\bRouteObject\b|\bRouteRecordRaw\b|\broutes\s*[:=]/;
const ELEMENT = /(?<![\w$.])element\s*[=:]\s*\{?\s*\(?\s*<([A-Z][\w$]*(?:\.[\w$]+)?)/g;
const COMPONENT = /(?<![\w$.])[Cc]omponent\s*(?::\s*|=\s*\{\s*)([A-Z][\w$]*(?:\.[\w$]+)?)(?![\w$.]|\s*[(<])/g;
const LAZY = /(?<![\w$.])(?:[Cc]omponent|lazy)\s*:\s*(?:async\s*)?(?:\(\s*\)\s*=>\s*)?import\s*\(\s*(["'])/g;

/** Whether the tag whose attributes start at `at` closes itself, so it has nothing inside. */
function closesItself(mask: string, at: number): boolean {
  let i = at;
  while (i < mask.length && mask[i] !== '>') {
    if (mask.startsWith('/>', i)) return true;
    i = mask[i] === '{' ? unitEnd(mask, i) : i + 1;
  }
  return false;
}

/** The components a routing file shows at an address, by the names it has for them, and the files it loads lazily. */
export function routedIn(text: string): { names: string[]; specifiers: string[] } {
  const mask = maskSource(text);
  if (!ROUTING.test(mask)) return { names: [], specifiers: [] };
  const elements = Array.from(mask.matchAll(ELEMENT)).filter((m) => closesItself(mask, m.index + m[0].length));
  const names = [...elements, ...mask.matchAll(COMPONENT)].sort((a, b) => a.index - b.index).map((m) => m[1]);
  const specifiers = Array.from(mask.matchAll(LAZY), (m) => {
    const quote = m.index + m[0].length - 1;
    return text.slice(quote + 1, text.indexOf(text[quote], quote + 1));
  });
  return { names: [...new Set(names)], specifiers };
}

/** The `src` of each module script of a page: what a Vite app starts from. */
export function entryScripts(html: string): string[] {
  return Array.from(html.matchAll(/<script\b[^>]*>/gi)).flatMap(([tag]) => {
    const src = /\bsrc\s*=\s*["']([^"']+)["']/i.exec(tag);
    return /\btype\s*=\s*["']module["']/i.test(tag) && src ? [src[1]] : [];
  });
}

/** The names an entry puts on the page: the tags it writes, and what it hands to `createApp` or `mount`. */
export function renderedIn(text: string): string[] {
  const mask = maskSource(text);
  const tags = Array.from(mask.matchAll(/<([A-Z][\w$]*(?:\.[\w$]+)?)(?=[\s/>])/g), (m) => m[1]);
  const given = Array.from(
    mask.matchAll(/(?<![\w$])(?:createApp|mount|new)\s*\(?\s*([A-Z][\w$]*)\s*[(,)]/g),
    (m) => m[1],
  );
  return [...new Set([...tags, ...given])];
}
