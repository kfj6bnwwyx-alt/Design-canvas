import type { Change, Edit, RejectedVersion } from './edit.ts';
import { isObject, str } from './guards.ts';
import { isPath } from './paths.ts';
import { isRecordedUnder } from './privateSelectors.ts';
import { isRoutePattern, MAX_ALSO_ON } from './routePatterns.ts';
import { isSimilarReach } from './similar.ts';
import { isSourcePlace } from './sourcePlace.ts';
import {
  isMediaList,
  isProjectPath,
  isThemeSelector,
  isTokenName,
  isTokenValue,
  MAX_DECLARED_IN,
  TOKEN_NAME,
  tokenAgrees,
} from './tokens.ts';

const ID = /^[\w~-]{1,64}$/;

/** A shadow of several layers is longer than any other value. */
const valueRoom = (prop: unknown) => (prop === 'box-shadow' ? 2000 : 500);

function isChange(c: unknown): c is Change {
  return (
    isObject(c) &&
    str(c.prop, 128) &&
    str(c.from, valueRoom(c.prop)) &&
    str(c.to, valueRoom(c.prop)) &&
    (c.breakpoint === undefined || str(c.breakpoint, 64)) &&
    (c.media === undefined || str(c.media, 200)) &&
    (c.offScale === undefined || c.offScale === true) &&
    (c.token === undefined || (isTokenName(c.token) && tokenAgrees(c.to as string, c.token))) &&
    (c.fromToken === undefined || isTokenName(c.fromToken)) &&
    (c.overriddenBy === undefined || isVariantClass(c.overriddenBy))
  );
}

/** A class under a variant (`md:p-6`): one word, with a prefix. */
const isVariantClass = (v: unknown): boolean => str(v, 200) && /^\S+:\S+$/.test(v);

/** The param route an element's page is on, and its other addresses: absent, or as the canvas writes them. */
const isOnRoute = ({ route, alsoOn }: Record<string, unknown>): boolean =>
  (route === undefined || isRoutePattern(route)) &&
  (alsoOn === undefined || (Array.isArray(alsoOn) && alsoOn.length <= MAX_ALSO_ON && alsoOn.every(isPath)));

/** The places a page gave for an element: absent, or well-formed (`src/shared/sourcePlace.ts`), so never out of the project. */
const isPlaced = ({ source, sourceWithin }: Record<string, unknown>): boolean =>
  (source === undefined || source === null || isSourcePlace(source)) &&
  (sourceWithin === undefined || isSourcePlace(sourceWithin));

function isElementEdit(e: Record<string, unknown>): boolean {
  if (!isObject(e.element) || e.token !== undefined) return false;
  if (e.similar !== undefined && !isSimilarReach(e.similar)) return false;
  const el = e.element;
  if (!isOnRoute(el) || !isPlaced(el) || !isRecordedUnder(el.leftOut)) return false;
  return str(el.page, 2048) && str(el.selector, 2000) && str(el.classes) && str(el.text) && str(el.html);
}

/** The project files a token edit names: a few relative paths, never one that leaves the project. */
const isDeclaredIn = (v: unknown): boolean =>
  v === undefined || (Array.isArray(v) && v.length <= MAX_DECLARED_IN && v.every(isProjectPath));

/** Absent, or `true` on a base declaration with nothing computed: a new token has nothing before it. */
const isAddedMark = ({ added, selector, media, computed }: Record<string, unknown>): boolean =>
  added === undefined || (added === true && [selector, media, computed].every((v) => v === undefined));

/** A token edit: one change, from what the declaration holds to a value, whatever its scope; both read as one value. */
function isTokenShape(e: Record<string, unknown>): boolean {
  if (!isObject(e.token) || e.element !== undefined || e.similar !== undefined) return false;
  const { name, declaredIn, computed, selector, media, added } = e.token;
  if (typeof name !== 'string' || !TOKEN_NAME.test(name) || !isDeclaredIn(declaredIn)) return false;
  if (selector !== undefined && !isThemeSelector(selector)) return false;
  if (media !== undefined && !isMediaList(media)) return false;
  if (computed !== undefined && !isTokenValue(computed)) return false;
  if (!isAddedMark(e.token)) return false;
  const changes = e.changes as Change[];
  if (changes.length !== 1) return false;
  const [only] = changes;
  return (
    only.prop === name &&
    only.media === undefined &&
    only.overriddenBy === undefined &&
    (added ? only.from === '' : isTokenValue(only.from)) &&
    isTokenValue(only.to)
  );
}

/**
 * Whether this is a whole edit, from the shell, a file or a browser's storage. The server and the shell both go by this,
 * so what one takes the other can use. Whether its `thread` is one is for each to decide. An edit is about an element
 * or about a token, never both.
 */
export function isEdit(e: unknown): e is Edit {
  if (!isObject(e) || !Array.isArray(e.changes)) return false;
  return (
    typeof e.id === 'string' &&
    ID.test(e.id) &&
    e.changes.length > 0 &&
    e.changes.length <= 50 &&
    e.changes.every(isChange) &&
    (isElementEdit(e) || isTokenShape(e))
  );
}

/** The most rejected versions an edit carries. */
const MAX_REJECTED = 20;

function isRejected(r: unknown): r is RejectedVersion {
  return (
    isObject(r) &&
    str(r.variant, 200) &&
    str(r.selector, 2000) &&
    Array.isArray(r.changes) &&
    r.changes.length <= 50 &&
    r.changes.every(isChange)
  );
}

/**
 * What an edit says was turned down: the well-formed entries, at most `MAX_REJECTED`, or none. It's text for Claude to
 * read, from the shell, so each entry is checked as the edit's own changes are.
 */
export function cleanRejected(v: unknown): RejectedVersion[] | undefined {
  if (!Array.isArray(v)) return undefined;
  const kept = v.filter(isRejected).slice(0, MAX_REJECTED);
  return kept.length ? kept : undefined;
}
