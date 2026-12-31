// The tokens the panel lists: what the page declares, with the board's edits laid over, sorted into colours, sizes and
// the rest by what their value is, and narrowed by a search. Plain functions; the hook that holds them is useTokens.ts.

import type { FrameModel } from '../model/board.ts';
import { parseColor } from '../model/colors.ts';
import type { TrackedEdit } from '../model/edits.ts';
import { removedWith, tokenEdit, tokenNameOf, tokenScopeOf, tokenValueOf } from '../model/tokenEdits.ts';
import { pointsAt, resolvedValue, tokenTexts } from '../model/tokenRefs.ts';
import { alsoIn, declaredInForce, scopeOf, themeInForce } from '../model/tokenScopes.ts';
import type { PartToken } from '../shared/partTokens.ts';
import { samePage } from '../shared/paths.ts';
import { type LiveToken, MAX_TOKENS, type MediaValue } from '../shared/tokens.ts';
import type { TripletFn } from '../shared/tripletColors.ts';
import { isRaw, usersOf } from './tokenLayers.ts';
import { tripletColor } from './tripletColors.ts';

export type TokenGroup = 'colors' | 'sizes' | 'other';

/** The groups in the order the panel shows them, with what each is called. */
export const TOKEN_GROUPS: readonly { group: TokenGroup; label: string }[] = [
  { group: 'colors', label: 'Colours' },
  { group: 'sizes', label: 'Sizes' },
  { group: 'other', label: 'Other' },
];

/** One length or number: `16px`, `1.5rem`, `50%`, `-2`, `0`. */
const LENGTH =
  /^-?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?(?:px|rem|em|%|vw|vh|vmin|vmax|ch|ex|pt|pc|cm|mm|in|svh|dvh|lvh|ms|s|deg)?$/i;

/** Sizes are lengths or plain numbers, alone or several in a row (`4px 8px`); a keyword, a function or a font stack is something else. */
export function isSize(value: string): boolean {
  const parts = value.trim().split(/\s+/);
  return parts.length <= 4 && parts.every((p) => LENGTH.test(p));
}

/** Where a token goes in the panel: a colour the colour well can show, a size the stepper can, or other. */
export function groupOf(value: string): TokenGroup {
  if (parseColor(value)) return 'colors';
  return isSize(value) ? 'sizes' : 'other';
}

/** A token as the panel shows it. */
export interface TokenRow {
  name: string;
  /** What the screens show: the edit's value when the token has one, else the page's. */
  value: string;
  /** What the page itself has, as it computes it. */
  original: string;
  group: TokenGroup;
  edited: boolean;
  /** What the page declares it as, when that refers to something else (`var(--brand)`): the value is that one's, not its own. */
  follows?: string;
  /** The theme whose declaration the row shows and an edit changes (`.dark`), when one is in force in the screens. */
  scope?: string;
  /** Themes that declare the token too and aren't in force now: another value, edited by showing the theme. */
  alsoIn?: string[];
  /** The declaration in `scope` is the body's: the value the page's content uses, over the root's. */
  onBody?: boolean;
  /** One of `alsoIn` is a body rule. */
  alsoOnBody?: boolean;
  /** The media queries the page declares the token again under: it has another value at those widths. */
  media?: string[];
  /** What it is declared as under those of them where the page could say. */
  mediaValues?: MediaValue[];
  /** The token it points at, when its declaration (or its edit) is exactly `var(--that)`: the value is that one's. */
  pointsAt?: string;
  /** The colour to paint where the value isn't one a colour well reads: a name the browser knows, or a triplet a page wraps. */
  look?: string;
  /** For a triplet, the function it is written for: a pick is written back as three numbers for it. */
  triplet?: TripletFn;
  /** The canvas's own new token, not yet verified in the project. */
  added?: true;
  /** For an added one, how many changes are given it: removing it puts them back. */
  uses?: number;
  /** For an added one, how many tokens were pointed at it: removing it takes their edits too. */
  pointedBy?: number;
  /** The tokens that point straight at this one. */
  usedBy?: string[];
  /** One the board added, verified since: every screen is still shown it, declared by its page or not. */
  previewed?: true;
}

/** How a token whose value isn't a colour in itself is painted: the name's computed colour, or the triplet in its function. */
function lookOf(token: LiveToken | undefined, shown: string): Pick<TokenRow, 'look' | 'triplet'> {
  if (token?.triplet) {
    const look = tripletColor(token.triplet, shown);
    return look ? { look, triplet: token.triplet } : {};
  }
  // Only for a value the canvas can't read itself: the browser's own computed form is another notation of it.
  return token?.color && shown === token.value && !parseColor(shown) ? { look: token.color } : {};
}

/** The text of a declaration that follows another property, or nothing for a literal. */
export const followed = (declared: string | undefined): string | undefined =>
  declared && /\bvar\(/.test(declared) ? declared : undefined;

/** How the field says that typing a value writes a literal over a reference. */
export const followsNote = (follows: string): string =>
  `Declared as ${follows}. A value typed here is written as a literal in its place; type another token’s name to point at it instead.`;

/** What an edit of a token asks: the value the page had on screen and the one it is changed to. */
function changeOf(t: TrackedEdit): { from: string; to: string } | null {
  const to = tokenValueOf(t);
  // What the page had on screen, which is not `from` when `from` is the declaration's own text.
  const from = t.edit.token?.computed ?? t.edit.changes[0]?.from ?? to;
  return to !== undefined && from !== undefined ? { from, to } : null;
}

/**
 * The page's tokens with the board's edits laid over, in the order the page declares them. A row shows the declaration
 * in force in the screens, a theme's while it applies, and the edit of that declaration; an edit of another is in the
 * list but not on the row. A token that is edited but the page no longer reports (its screens are away, or Claude has
 * changed the source and renamed it) is still listed, from its edit, so it can be reset. A token that points at another
 * shows that one's value, edited or not.
 */
export function tokenRows(live: readonly LiveToken[], edits: readonly TrackedEdit[]): TokenRow[] {
  const texts = tokenTexts(live, edits);
  const tokens = new Map(live.map((t) => [t.name, t]));
  const editOf = (name: string, scope: string | undefined) => {
    const t = tokenEdit(edits, name, scope);
    const change = t && changeOf(t);
    return change && { ...change, ...(t.edit.token?.added && { added: true as const }) };
  };
  // What each token holds of its own: an edit's literal over the page's value. A reference's value comes from its target.
  const values = new Map(live.map((t) => [t.name, t.value]));
  for (const t of live) {
    const edit = editOf(t.name, scopeOf(t));
    if (edit && !pointsAt(edit.to)) values.set(t.name, edit.to);
  }
  const onBody = (name: string | null) => !!themeInForce(tokens.get(name ?? ''))?.body;
  const rowFor = (name: string, value: string, declared: string | undefined, edit: ReturnType<typeof editOf>) => {
    const target = pointsAt(texts.get(name));
    // A root's reference to a token the body declares again takes the root's value of it, not the body's one listed here.
    const followable = onBody(name) || !onBody(target);
    const shown = (target && followable && resolvedValue(name, texts, values)) || edit?.to || value;
    const follows = edit ? (target ? edit.to : undefined) : followed(declared);
    const paint = lookOf(tokens.get(name), shown);
    return {
      name,
      value: shown,
      original: edit?.from ?? value,
      group: paint.look ? 'colors' : groupOf(shown),
      ...paint,
      edited: !!edit,
      ...(edit?.added && { added: edit.added, ...removedWith(edits, name) }),
      ...(follows && { follows }),
      ...(target && { pointsAt: target }),
    } satisfies TokenRow;
  };
  const rows = live.map((t): TokenRow => {
    const scope = scopeOf(t);
    const also = alsoIn(t);
    return {
      ...rowFor(t.name, t.value, declaredInForce(t), editOf(t.name, scope)),
      ...(scope && { scope }),
      ...(onBody(t.name) && { onBody: true }),
      ...(t.media?.length && { media: t.media }),
      ...(t.media?.length && t.mediaValues?.length && { mediaValues: t.mediaValues }),
      ...(also.length && { alsoIn: also }),
      ...(t.themes?.some((theme) => !theme.applies && theme.body) && { alsoOnBody: true }),
    };
  });
  const listed = new Set(live.map((t) => t.name));
  for (const t of edits) {
    const name = tokenNameOf(t);
    const edit = changeOf(t);
    if (name === null || !edit || listed.has(name)) continue;
    listed.add(name);
    rows.push({
      ...rowFor(name, edit.from, undefined, editOf(name, tokenScopeOf(t))),
      ...(tokenScopeOf(t) && { scope: tokenScopeOf(t) }),
    });
  }
  return withUsers(rows);
}

/** Each row with the names that point at it, told from every row, before a search narrows them. */
function withUsers(rows: TokenRow[]): TokenRow[] {
  const users = usersOf(rows);
  return rows.map((r) => {
    const usedBy = users.get(r.name);
    return usedBy ? { ...r, usedBy } : r;
  });
}

/** One media query a row tells of: its condition, and the line that says what the token is declared as there. */
export interface WidthLine {
  media: string;
  text: string;
}

/** What a row says about the widths at which the page declares the token again, and what that means for a change. */
export function widthsNote(row: Pick<TokenRow, 'media' | 'mediaValues'>): { lines: WidthLine[]; title: string } | null {
  if (!row.media?.length) return null;
  const declaredAt = (media: string) => row.mediaValues?.find((v) => v.media === media)?.declared;
  return {
    lines: row.media.map((media) => ({ media, text: `At ${media}: ${declaredAt(media) ?? 'another value'}` })),
    title:
      'The page declares this token again there. A change here is for the base declaration only; this one stays as it is.',
  };
}

/** What a row says about the themes that set its token: the one whose value it shows, or the ones that set it too, with what that means for a change. */
export function scopeNote(
  row: Pick<TokenRow, 'scope' | 'alsoIn' | 'onBody' | 'alsoOnBody'>,
): { text: string; title: string } | null {
  if (row.scope && row.onBody) {
    return {
      text: `On ${row.scope}`,
      title: `The page declares this token on its body (${row.scope}), so its content uses this value, whatever the root says. A change edits that rule only.`,
    };
  }
  if (row.scope) {
    return {
      text: `In ${row.scope}`,
      title: `The page is in ${row.scope}, so this is the token’s value there. A change edits that declaration only.`,
    };
  }
  if (row.alsoIn?.length) {
    const themes = row.alsoIn.join(', ');
    return {
      text: `Also set in ${themes}`,
      title: row.alsoOnBody
        ? `${themes} gives this token another value when the page’s body matches it. A change here edits the base declaration.`
        : `${themes} gives this token another value. A change here edits the base declaration; show that theme (Theme menu) to edit its own.`,
    };
  }
  return null;
}

/** The rows whose name or value has every word of the query in it, ignoring case and the dashes a name starts with. */
export function searchRows(rows: readonly TokenRow[], query: string): TokenRow[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [...rows];
  return rows.filter((r) => {
    const text = `${r.name.replace(/^--/, '')} ${r.value}`.toLowerCase();
    return words.every((w) => text.includes(w.replace(/^--/, '')));
  });
}

export interface TokenSection {
  group: TokenGroup;
  label: string;
  rows: TokenRow[];
  /** The raw values of colours and sizes, listed after the tokens that say what they are for. */
  raw: TokenRow[];
}

/** Rows sorted into the groups that have any, in the panel's order. */
export function groupRows(rows: readonly TokenRow[]): TokenSection[] {
  return TOKEN_GROUPS.map(({ group, label }) => {
    const mine = rows.filter((r) => r.group === group);
    const layered = group !== 'other';
    return {
      group,
      label,
      rows: layered ? mine.filter((r) => !isRaw(r)) : mine,
      raw: layered ? mine.filter(isRaw) : [],
    };
  }).filter((g) => g.rows.length + g.raw.length > 0);
}

/** The union of what several screens report, the first screen's value standing for a token they all have. */
export function mergeLive(reports: readonly (readonly LiveToken[])[]): LiveToken[] {
  const seen = new Map<string, LiveToken>();
  for (const report of reports) for (const t of report) if (!seen.has(t.name)) seen.set(t.name, t);
  return [...seen.values()];
}

/** The most screens asked at once for their tokens. */
const MAX_READS = 6;

/**
 * Which screens to ask for tokens: the connected ones, one for each page (screens of a page at other sizes declare the
 * same), the ordinary screens before variants, which only repeat them.
 */
export function screensToRead(frames: readonly FrameModel[], connected: Record<string, boolean>): string[] {
  const live = frames.filter((f) => connected[f.id]);
  const ordered = [...live.filter((f) => !f.variant), ...live.filter((f) => f.variant)];
  const pages: FrameModel[] = [];
  for (const f of ordered) if (!pages.some((p) => samePage(p.path, f.path))) pages.push(f);
  return pages.slice(0, MAX_READS).map((f) => f.id);
}

const round3 = (n: number) => Math.round(n * 1000) / 1000;

/**
 * How far an arrow key moves a size token: a quarter of a `rem` or `em`, a tenth of a small bare number (a line height),
 * else one. Shift's ten times is the field's own.
 */
export function tokenStep(value: string): (n: number, steps: number) => number {
  const m = /^-?[\d.]+([a-z%]*)$/i.exec(value.trim());
  const unit = m?.[1].toLowerCase() ?? '';
  const by = unit === 'rem' || unit === 'em' ? 0.25 : unit === '' && Math.abs(Number.parseFloat(value)) < 10 ? 0.1 : 1;
  return (n, steps) => round3(n + steps * by);
}

/** A token a field can be given: what it is called and what it comes to now. */
export interface TokenChoice {
  name: string;
  value: string;
  /** The selector of the part of the page it is set on, for one that only elements there have. */
  part?: string;
  /** The token it points at, and what it is declared as when that is worked out from another. */
  pointsAt?: string;
  follows?: string;
  /** The tokens that point straight at it. */
  usedBy?: string[];
  /** The selected element's page doesn't declare it: another screen's does. */
  elsewhere?: true;
}

/** What the fields of the Design panel can choose from: the page's colour tokens, and its single-length size tokens. */
export interface TokenChoices {
  colors: TokenChoice[];
  sizes: TokenChoice[];
  /** The tokens an opacity field takes, each with its value as a percent. */
  opacities: TokenChoice[];
}

/** An opacity token's value as a percent (`0.5` and `50%` are `50%`), or null for anything else, or a number outside 0 to 1. */
export function opacityPercent(value: string): string | null {
  const m = /^(\d*\.?\d+)(%?)$/.exec(value.trim());
  if (!m) return null;
  const n = m[2] ? Number.parseFloat(m[1]) : Number.parseFloat(m[1]) * 100;
  return n >= 0 && n <= 100 ? `${Math.round(n * 100) / 100}%` : null;
}

/** A token as the fields sort it: a page's row, or one from the part of the page the element is in. */
type Choosable = Pick<TokenRow, 'name' | 'value' | 'group' | 'pointsAt' | 'follows' | 'usedBy'> & {
  part?: string;
  elsewhere?: true;
};

/** A part's token by what it is on the selected element: a colour as the browser says it, else by its value. */
function choosablePart({ name, selector, declared, value = declared, color }: PartToken): Choosable {
  return { name, value: color ?? value, group: color ? 'colors' : groupOf(value), part: selector };
}

/** A page's row, marked where the element's page doesn't declare it. A new token of the canvas's is shown on every page. */
const marked = (r: TokenRow, declares: (name: string) => boolean): Choosable =>
  r.added || r.previewed || declares(r.name) ? r : { ...r, elsewhere: true };

/** The tokens the element's page declares, then the rest, each in the order given. */
export const elsewhereLast = <T extends { elsewhere?: true }>(list: readonly T[]): T[] => [
  ...list.filter((c) => !c.elsewhere),
  ...list.filter((c) => c.elsewhere),
];

/**
 * The tokens sorted for the fields that take one: a colour field, and a number field. `parts`: those set on the part of
 * the page the selected element is in, as its page says. They come first, and stand in for the page's own of the same
 * name, which the element doesn't have. `declares`: whether the element's page declares a token; those it doesn't
 * come after those it does, marked.
 */
export function choicesOf(
  rows: readonly TokenRow[],
  parts: readonly PartToken[] = [],
  declares: (name: string) => boolean = () => true,
): TokenChoices {
  const here = parts.map(choosablePart);
  const names = new Set(here.map((p) => p.name));
  const page = rows.filter((r) => !names.has(r.name)).map((r) => marked(r, declares));
  const all: Choosable[] = [...here, ...elsewhereLast(page)];
  const choose = ({ name, value, part, pointsAt, follows, usedBy, elsewhere }: Choosable): TokenChoice => ({
    name,
    value,
    ...(part && { part }),
    ...(pointsAt && { pointsAt }),
    ...(follows && { follows }),
    ...(usedBy && { usedBy }),
    ...(elsewhere && { elsewhere }),
  });
  return {
    colors: all.filter((r) => r.group === 'colors').map(choose),
    sizes: all.filter((r) => r.group === 'sizes' && r.value.trim().split(/\s+/).length === 1).map(choose),
    opacities: all.flatMap((r) => {
      const percent = r.group === 'sizes' ? opacityPercent(r.value) : null;
      return percent ? [choose({ ...r, value: percent })] : [];
    }),
  };
}

/** What a list says of a token that is a part of the page's. */
export const partNote = (part: string): string => `set in ${part}`;

/** How many rows' height a list of choices takes: one of a part, or one that points, has a second, smaller line. */
export const rowsTall = (choices: readonly TokenChoice[]): number =>
  choices.reduce((tall, c) => tall + (c.part || c.pointsAt || c.elsewhere ? 1.5 : 1), 0);

/** What the panel says of stylesheets it couldn't read, naming their hosts and the fix; nothing for none. */
export function unreadableNotice(hosts: readonly string[]): string {
  if (!hosts.length) return '';
  const what = hosts.length === 1 ? 'a stylesheet from' : 'stylesheets from';
  return `Can’t read ${what} ${hosts.join(', ')}, so tokens declared there aren’t listed. A link with crossorigin="anonymous" lets the canvas read it (an @import can’t say that, so it would have to become a link), if that server allows other sites (jsDelivr does).`;
}

/** What the panel says when a page declares more tokens than a read keeps; nothing when it left none out. */
export function omittedNotice(omitted: number): string {
  if (omitted <= 0) return '';
  const rest = omitted === 1 ? '1 more token is' : `${omitted} more tokens are`;
  return `The panel lists the first ${MAX_TOKENS} tokens the page declares. At least ${rest} left out, and can't be searched or changed here.`;
}
