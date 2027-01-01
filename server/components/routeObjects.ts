// The routes a file writes as objects (`{ path: '/orders', element: <Orders /> }`), read as text and never run: what
// each shows, whether others are inside it, and its address where it is written whole.

import type { RouteShown } from './routeValue.ts';
import { goesAround, shownValue } from './routeValue.ts';
import type { SourceCode } from './sourceCode.ts';

/** The brackets, and the keys of a route object that say what it is and what it shows. */
const TOKEN = /[{}()[\]]|(?<![\w$.])(path|index|children|element|[Cc]omponent|lazy|loadComponent)\s*:/g;
const SHOWS = ['element', 'component', 'Component', 'lazy', 'loadComponent'];

interface Open {
  bracket: string;
  /** What it is itself in: `[` for one of a list. */
  within: string | undefined;
  /** Each key, where its value starts, and where the key itself does. */
  keys: { name: string; at: number; from: number }[];
}

/** Whether an object is a route: it says so by its keys, or is one of a list. Any other `{ component: X }` isn't. */
function howSure({ keys, within }: Open): 'route' | 'maybe' | null {
  if (keys.some((k) => ['path', 'index', 'children'].includes(k.name)) || within === '[') return 'route';
  return within === '(' ? 'maybe' : null;
}

function shownBy(source: SourceCode, object: Open, end: number): RouteShown[] {
  const sure = howSure(object);
  if (!sure) return [];
  const { keys } = object;
  const path = keys.find((k) => k.name === 'path');
  const address =
    path && /^\s*["'`]/.test(source.code.slice(path.from, path.from + 3)) ? quoted(source, path.from) : null;
  const holds = keys.some((k) => k.name === 'children');
  const alone = sure === 'route' && !holds;
  return keys.flatMap((k, i) => {
    if (!SHOWS.includes(k.name)) return [];
    const value = shownValue(source, k.from, keys[i + 1]?.at ?? end);
    return [{ value, alone, around: sure === 'route' ? goesAround(value, holds) : null, address }];
  });
}

const quoted = (source: SourceCode, from: number): string => source.string(from + source.code.slice(from).search(/\S/));

/** The route objects of a file. */
export function routeObjects(source: SourceCode): RouteShown[] {
  const open: Open[] = [];
  const found: RouteShown[] = [];
  for (const m of source.code.matchAll(TOKEN)) {
    const top = open.at(-1);
    if (m[1]) top?.keys.push({ name: m[1], at: m.index, from: m.index + m[0].length });
    else if ('{(['.includes(m[0])) open.push({ bracket: m[0], within: top?.bracket, keys: [] });
    else {
      open.pop();
      if (top?.bracket === '{' && top.keys.length) found.push(...shownBy(source, top, m.index));
    }
  }
  return found;
}
