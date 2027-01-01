// What tells a page apart from a component in a file's text: what a router shows at an address, and what the app starts
// from. Read as text, never run. A component taken for a page reads *One-off*, and a page for a component says how far
// a change goes when it goes nowhere, so what may be either is said to be that (`maybe`).

import { routeObjects } from './routeObjects.ts';
import { routeTags } from './routeTags.ts';
import type { Named, RouteShown } from './routeValue.ts';
import { codeOf, type SourceCode } from './sourceCode.ts';

/** A file that has a router in it. Without one, `component:` and `element:` mean anything. */
const ROUTING =
  /<\w*Route\b|\bcreate\w*Rout(?:e|er)\b|\buseRoutes\b|\bRouteObject\b|\bRouteRecordRaw\b|\broutes\s*[:=]/;

/** What a routing file shows at an address: components by the names it has for them, and the files it loads lazily. */
export interface Routed extends Named {
  /** What it shows with something else: round a page (a layout, a guard), or one of several. */
  maybe?: Named;
  /** What of that certainly goes around pages: a layout, or a guard. */
  around?: Named;
  /** A route was given something that couldn't be read. */
  unread?: true;
  /** The address of each name or file, where the route has it whole. */
  addresses?: Record<string, string>;
}

const joined = (all: Named[]): Named => ({
  names: [...new Set(all.flatMap((n) => n.names))],
  specifiers: [...new Set(all.flatMap((n) => n.specifiers))],
});

const isNone = ({ names, specifiers }: Named): boolean => !names.length && !specifiers.length;

/** Only a path that starts at the root is a whole address: any other goes on from its parent's. */
function addressesOf(pages: { shown: Named; address: string | null }[]): Record<string, string> {
  const found: Record<string, string> = Object.create(null);
  for (const { shown, address } of pages) {
    if (address?.startsWith('/')) for (const key of [...shown.names, ...shown.specifiers]) found[key] ??= address;
  }
  return found;
}

function routedBy(routes: RouteShown[]): Routed {
  const pages: { shown: Named; address: string | null }[] = [];
  const others: Named[] = [];
  let unread = false;
  for (const { value, alone, address } of routes) {
    if (value.kind === 'unread') unread = true;
    else if (value.kind === 'one' && alone) pages.push({ shown: value.shown, address });
    else if (value.kind !== 'nothing') others.push(value.shown);
  }
  const maybe = joined(others);
  const around = joined(routes.flatMap((r) => r.around ?? []));
  const addresses = addressesOf(pages);
  return {
    ...joined(pages.map((p) => p.shown)),
    ...(!isNone(maybe) && { maybe }),
    ...(!isNone(around) && { around }),
    ...(unread && { unread }),
    ...(Object.keys(addresses).length > 0 && { addresses }),
  };
}

export function routedIn(text: string | SourceCode): Routed {
  const source = codeOf(text);
  if (!ROUTING.test(source.code)) return { names: [], specifiers: [] };
  return routedBy([...routeTags(source), ...routeObjects(source)]);
}

/** The calls of React Router's `routes.ts`, as far as the file each names; `route`'s is its second. */
const FRAMEWORK =
  /(?<![\w$.])(?:(index|layout)\s*\(|route\s*\(\s*(?:(["'`])[^"'`]*["'`]|[^,()"'`]{1,200})\s*,)\s*(["'`])[^"'`]*["'`]\s*/g;

/** What one of those calls shows; `depth` is how many lists it is in. */
function frameworkRoute(source: SourceCode, m: RegExpExecArray, depth: number): RouteShown {
  const call = m[0].trimEnd();
  const named = source.string(m.index + call.lastIndexOf(m[3], call.length - 2));
  const rest = source.code.slice(m.index + m[0].length, m.index + m[0].length + 500);
  // Options may stand between the file and what is inside: `route('a', 'a.tsx', { id: 'a' }, [ … ])`.
  const inside = /^,\s*(?:\{[^{}]*\}\s*,\s*)?\[/.test(rest);
  const path = m[1] === 'index' ? '' : m[2] ? source.string(m.index + call.indexOf(m[2])).replace(/^\//, '') : null;
  const shown = { names: [], specifiers: [/^[./]/.test(named) ? named : `./${named}`] };
  const holds = m[1] === 'layout' || inside;
  return {
    value: { kind: 'one', shown },
    alone: !holds,
    around: holds ? shown : null,
    // In another's list, or in `prefix`'s, its path goes on from that.
    address: depth === 1 && path !== null ? `/${path}` : null,
  };
}

/** The files a React Router `routes.ts` names, relative to it: a layout, or one with others inside, may be a page. */
export function frameworkRoutes(text: string | SourceCode): Routed {
  const source = codeOf(text);
  let depth = 0;
  let from = 0;
  const routes = Array.from(source.code.matchAll(FRAMEWORK), (m) => {
    for (const c of source.code.slice(from, m.index)) depth += c === '[' ? 1 : c === ']' ? -1 : 0;
    from = m.index;
    return frameworkRoute(source, m, depth);
  });
  return routedBy(routes);
}

/** The `src` of each module script of a page: what a Vite app starts from. */
export function entryScripts(html: string): string[] {
  return Array.from(html.matchAll(/<script\b[^<>]*>/gi)).flatMap(([tag]) => {
    const src = /\bsrc\s*=\s*["']([^"']+)["']/i.exec(tag);
    return /\btype\s*=\s*["']module["']/i.test(tag) && src ? [src[1]] : [];
  });
}

const PUTS_ON_PAGE =
  /(?<![\w$.])(?:createRoot|hydrateRoot|createApp|createSSRApp|ReactDOM\s*\.\s*(?:render|hydrate))\s*\(|\bnew\s+Vue\s*\(/;

/** Whether a file puts something on the page itself, as what an app starts from does, and a pop-up may too. */
export const mountsIn = (text: string | SourceCode): boolean => PUTS_ON_PAGE.test(codeOf(text).code);

/** The names an entry puts on the page: the tags it writes, and what it hands to `createApp`, `mount` and the like. */
export function renderedIn(text: string | SourceCode): string[] {
  const { code } = codeOf(text);
  const tags = Array.from(code.matchAll(/<([A-Z][\w$]*(?:\.[\w$]+)?)(?=[\s/>])/g), (m) => m[1]);
  const given = Array.from(
    code.matchAll(
      /(?<![\w$])(?:createApp|createSSRApp|createElement|hydrate|mount|new|h)\s*\(?\s*([A-Z][\w$]*)\s*[(,)]/g,
    ),
    (m) => m[1],
  );
  return [...new Set([...tags, ...given])];
}
