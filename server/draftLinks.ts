// Which drafts a draft leads to, for the tidy-up (`draftTidy.ts`): a draft reached from one a screen shows stays.
// Only navigation counts, so a page whose classes, ids or API paths share a draft's name (`card`, `nav`, `/api/test`)
// doesn't keep that draft: the addresses of links, sources, forms, a `srcset` and a refresh; a string a script hands to
// something that navigates (`location.assign('checkout')`, `window.open("pricing")`, `router.push('/card')`); any
// `name.html`; and a draft's whole address anywhere.

import { DRAFT_BASE, draftSlug } from '../src/shared/drafts.ts';

/** A draft's address anywhere in some text, whatever shape the text is in. */
const DRAFT_MENTION = new RegExp(`${DRAFT_BASE.replace(/\//g, '\\/')}([a-z0-9-]+)`, 'g');
/** An address in a draft's markup, quoted or not: `href` covers `data-href`. */
const ADDRESS = /\b(href|src|srcset|action|formaction|content)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/gi;
/** A string a script navigates to: set as a location or `href`, or the first argument of a call that goes somewhere. */
const SCRIPT_TARGET =
  /(?:\blocation(?:\.href)?\s*=|\bhref\s*=|\.(?:assign|replace|push)\s*\(|\b(?:open|fetch|navigate)\s*\()\s*(["'`])([^"'`\n]{0,500})\1/g;
/** A name followed by `.html`, in any string or address. */
const NAMED_FILE = /(?:^|[^a-z0-9-])([a-z0-9][a-z0-9-]*)\.html\b/g;
/**
 * A script that goes to an address it builds (`'/' + name`, a template with `${}`, a variable) could reach any draft it
 * names, so every string in it that is a draft's name counts.
 */
const BUILT_NAVIGATION =
  /(?:\blocation(?:\.href)?\s*=(?!=)|\.href\s*=(?!=)|\blocation\s*\.\s*(?:assign|replace)\s*\(|\b(?:open|navigate)\s*\(|\b(?:router|history|Router)\s*\.\s*(?:push|replace|pushState|replaceState)\s*\()(?!\s*(["'`])(?:(?!\1)[^$\n\\])*\1\s*(?:[),;\n}]|$))/;
/** A script's text (a tag that never ends holds the rest, and is no script): a `<script>`'s, or an inline handler's. */
const SCRIPT_TEXT = /<script\b[^>]*(?:>([\s\S]*?)(?:<\/script|$)|$)|\son[a-z]+\s*=\s*(?:"([^"]*)"|'([^']*)')/gi;
const STRING = /(["'`])((?:\\.|(?!\1)[^\\\n]){1,200})\1/g;
const DATA_VALUE = /\sdata-[\w-]+\s*=\s*(?:"([^"]{1,200})"|'([^']{1,200})')/gi;
/** A refresh's address: `content="0; url=next"`. */
const REFRESH_URL = /url\s*=\s*['"]?([^'";\s]+)/i;

/** The drafts in `existing` (and any whole draft address) that the draft `slug`'s markup leads to. */
export function linkedDrafts(html: string, slug: string, existing: ReadonlySet<string>): string[] {
  // A link a script writes out has its quotes escaped (`"<a href=\"team\">"`): read them as quotes.
  const text = unescaped(html).replace(/\\(["'])/g, '$1');
  const found = mentionedDrafts(text);
  const base = `http://draft${DRAFT_BASE}${slug}`;
  for (const target of [...markupTargets(text), ...scriptTargets(text)])
    found.push(...draftsAt(target, base, existing));
  found.push(...builtTargets(text).filter((d) => existing.has(d)));
  for (const m of text.matchAll(NAMED_FILE)) if (existing.has(m[1])) found.push(m[1]);
  return found.filter((d) => d !== slug);
}

/** The strings a script that builds addresses could put in one, read as names: `./a`, `/a.html?x`, `a`. */
function builtTargets(text: string): string[] {
  const scripts = [...text.matchAll(SCRIPT_TEXT)].map((m) => m[1] ?? m[2] ?? m[3] ?? '').join('\n');
  if (!BUILT_NAVIGATION.test(scripts)) return [];
  const values = [...scripts.matchAll(STRING)].map((m) => m[2]);
  values.push(...[...text.matchAll(DATA_VALUE)].map((m) => m[1] ?? m[2]));
  return values.map(bareName);
}

/** `./a.html?x#y` and `/a/` as `a`. */
const bareName = (value: string): string =>
  value
    .trim()
    .replace(/[?#].*$/, '')
    .replace(/^\.?\//, '')
    .replace(/\/$/, '')
    .replace(/\.html$/, '');

/** Every draft an address in `text` names: a merge conflict or a half-written file still names them. */
export function mentionedDrafts(text: string): string[] {
  return [...text.matchAll(DRAFT_MENTION)].map((m) => draftSlug(`${DRAFT_BASE}${m[1]}`)).filter((s) => s !== null);
}

/** The addresses in links, sources, forms, a `srcset`'s candidates and a refresh. */
function markupTargets(text: string): string[] {
  const targets: string[] = [];
  for (const m of text.matchAll(ADDRESS))
    targets.push(...attributeTargets(m[1].toLowerCase(), m[2] ?? m[3] ?? m[4] ?? ''));
  return targets;
}

function attributeTargets(name: string, value: string): string[] {
  if (name === 'srcset') return value.split(',').map((c) => c.trim().split(/\s+/)[0]);
  if (name === 'content') return [REFRESH_URL.exec(value)?.[1] ?? ''];
  return [value];
}

function scriptTargets(text: string): string[] {
  return [...text.matchAll(SCRIPT_TARGET)].map((m) => m[2]);
}

/** The draft an address leads to from the draft at `base`, and the draft it names on its own (`./a.html`, `/nav`). */
function draftsAt(target: string, base: string, existing: ReadonlySet<string>): string[] {
  const drafts: string[] = [];
  const name = bareName(target);
  if (existing.has(name)) drafts.push(name);
  try {
    const linked = draftSlug(new URL(target.trim(), base).pathname);
    if (linked) drafts.push(linked);
  } catch {
    // Not an address.
  }
  return drafts;
}

/** `%2D` and the like read as what they stand for, so an escaped address is found too. */
function unescaped(text: string): string {
  return text.replace(/%[0-9a-f]{2}/gi, (c) => {
    try {
      return decodeURIComponent(c);
    } catch {
      return c;
    }
  });
}
