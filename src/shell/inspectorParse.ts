// The inspector runs inside the page, beside whatever else the page runs, so anything it sends could be forged: a page
// can post a message with the canvas's channel on it. Nothing past the shell's boundary should have to wonder.

import { isProbeAnswer, MAX_PROBE } from '../shared/classProbe.ts';
import { MOST_PREVIEWED } from '../shared/componentReach.ts';
import { isSheetRead } from '../shared/componentSheet.ts';
import { isContents } from '../shared/components.ts';
import { CORNERS } from '../shared/corners.ts';
import { isTreeAnswer } from '../shared/elementTree.ts';
import { isObject } from '../shared/guards.ts';
import type { Action } from '../shared/input.ts';
import { isMatchList } from '../shared/makeComponent.ts';
import { MAX_MODULE_PATH, MAX_MODULES } from '../shared/moduleList.ts';
import { isPartList, isPartReport } from '../shared/partTokens.ts';
import { isFontList } from '../shared/placeLook.ts';
import { isRecordedUnder } from '../shared/privateSelectors.ts';
import { type InspectorMessage, PAINT_PROPS, STYLE_PROPS } from '../shared/protocol.ts';
import { isLikeness, MAX_MATCHES } from '../shared/similar.ts';
import { isFaceRules, MAX_SNAPSHOT } from '../shared/snapshots.ts';
import { isSourcePlace } from '../shared/sourcePlace.ts';
import { ELEMENT_TEXT_LIMIT } from '../shared/text.ts';
import {
  isMediaList,
  isMediaValues,
  isThemeSelector,
  isTokenName,
  isTokenValue,
  MAX_HOST,
  MAX_THEMES,
  MAX_TOKENS,
  MAX_UNREADABLE,
} from '../shared/tokens.ts';
import { TRIPLET_FNS, type TripletFn } from '../shared/tripletColors.ts';

type Check = (v: unknown) => boolean;

const str: Check = (v) => typeof v === 'string';
const num: Check = (v) => typeof v === 'number' && Number.isFinite(v);
const bool: Check = (v) => typeof v === 'boolean';
const url: Check = (v) => typeof v === 'string' && URL.canParse(v);
const nullOr =
  (check: Check): Check =>
  (v) =>
    v === null || check(v);
const optional =
  (check: Check): Check =>
  (v) =>
    v === undefined || check(v);
const httpStatus: Check = (v) => Number.isInteger(v) && (v as number) >= 100 && (v as number) < 600;
const listOf =
  (check: Check): Check =>
  (v) =>
    Array.isArray(v) && v.every(check);
const recordOf =
  (check: Check): Check =>
  (v) =>
    isObject(v) && Object.values(v).every(check);
const shape =
  (fields: Record<string, Check>): Check =>
  (v) =>
    isObject(v) && Object.entries(fields).every(([key, check]) => check(v[key]));

const styleProp: Check = (v) => (STYLE_PROPS as readonly unknown[]).includes(v);
/** Values for some of the style props. */
const someProps =
  (check: Check): Check =>
  (v) =>
    isObject(v) && Object.entries(v).every(([prop, value]) => styleProp(prop) && check(value));

/** Names for some of the style props or a shape's paint. */
function someNames(check: Check, known: readonly unknown[] = [...STYLE_PROPS, ...PAINT_PROPS]): Check {
  return (v) => isObject(v) && Object.entries(v).every(([prop, value]) => known.includes(prop) && check(value));
}

const inspectMode: Check = (v) => v === 'inspect' || v === 'interact' || v === 'comment';
const rect = shape({ x: num, y: num, width: num, height: num });
const isHostList: Check = (v) =>
  Array.isArray(v) && v.length <= MAX_UNREADABLE && v.every((h) => str(h) && (h as string).length <= MAX_HOST);
const snapshot = shape({
  id: str,
  tag: str,
  selector: str,
  classes: str,
  text: str,
  html: str,
  page: str,
  leftOut: isRecordedUnder,
  styles: shape(Object.fromEntries(STYLE_PROPS.map((prop) => [prop, str]))),
  display: str,
  rect,
  ancestors: listOf(str),
  overridden: listOf(styleProp),
  under: optional(someProps(str)),
  rootFontSize: optional(num),
  similar: num,
  likeness: optional(isLikeness),
  // A shape's `fill` and `stroke` are named too.
  tokens: optional(someNames(isTokenName)),
  cornerTokens: optional(someNames(isTokenName, CORNERS)),
  unreadable: optional(isHostList),
  partTokens: optional(isPartList),
  radiusMedia: optional(str),
  contents: optional(isContents),
});
const clicked = shape({ id: str, tag: str, selector: str, classes: str, text: str, html: str });
const themeDeclaration = shape({
  selector: isThemeSelector,
  declared: isTokenValue,
  applies: bool,
  body: optional(bool),
});
const liveToken = shape({
  name: isTokenName,
  // What the shell makes an edit of, so it is held to what an edit may carry.
  value: isTokenValue,
  declared: optional(isTokenValue),
  color: optional(isTokenValue),
  triplet: optional((v) => TRIPLET_FNS.includes(v as TripletFn)),
  themes: optional((v) => Array.isArray(v) && v.length <= MAX_THEMES && v.every(themeDeclaration)),
  media: optional(isMediaList),
  mediaValues: optional(isMediaValues),
});
const resolved: Check = (v) => isObject(v) && (str(v.computed) || str(v.unresolved));

const isTrue: Check = (v) => v === true;
const measuredInstance = shape({
  styles: someProps(str),
  wanted: someProps(resolved),
  usedIn: optional(isSourcePlace),
  own: optional(isTrue),
  like: optional(isTrue),
});

// Spelled out so a new action has to be added here: the type system can't check a string at run time.
const ACTIONS: Record<Action, true> = {
  'tool-inspect': true,
  'tool-hand': true,
  'tool-interact': true,
  'tool-comment': true,
  'tool-connect': true,
  'tool-draw': true,
  'zoom-in': true,
  'zoom-out': true,
  'zoom-100': true,
  'zoom-fit': true,
  'zoom-selection': true,
  deselect: true,
  'select-parent': true,
  'select-child': true,
  'toggle-ui': true,
  'toggle-outline': true,
  'step-through': true,
  'add-frame': true,
  'add-draft': true,
  'add-note': true,
  'add-heading': true,
  'add-doc': true,
  undo: true,
  redo: true,
  delete: true,
  'tidy-up': true,
  'copy-name': true,
  duplicate: true,
  copy: true,
  paste: true,
  'context-menu': true,
  help: true,
};
const action: Check = (v) => typeof v === 'string' && Object.hasOwn(ACTIONS, v);

const MESSAGES: { [T in InspectorMessage['type']]: Record<string, Check> } = {
  hello: {},
  ready: { url, title: str },
  navigated: { url, title: str },
  'page-links': { links: listOf(str) },
  'link-clicked': { url },
  'draft-text': { path: listOf((v) => Number.isInteger(v) && (v as number) >= 0), text: str, html: str },
  'text-editing': { active: bool },
  selected: {
    element: snapshot,
    again: optional(bool),
    under: optional(inspectMode),
    at: optional(shape({ x: num, y: num })),
  },
  'selected-rect': { id: str, rect, scrolled: bool },
  'pointer-over': { page: bool, selection: bool },
  'context-menu': { x: num, y: num, element: optional(clicked) },
  deselected: { gone: optional(bool) },
  wheel: { wheel: shape({ dx: num, dy: num, zoom: bool }), x: num, y: num },
  'wheel-kept': {},
  pressed: {},
  keyed: {},
  escaped: {},
  shortcut: { action },
  'pan-by': { dx: num, dy: num },
  'pan-key': { down: bool },
  detached: { ids: listOf(str) },
  attached: { id: str },
  'page-leaving': { ids: listOf(str) },
  described: { requestId: str, element: nullOr(snapshot) },
  candidates: { requestId: str, elements: listOf(snapshot) },
  measured: { requestId: str, found: bool, styles: someProps(str), wanted: someProps(resolved) },
  'matches-read': {
    requestId: str,
    matches: isMatchList,
    count: optional((v) => Number.isInteger(v) && (v as number) > 0 && (v as number) <= MAX_MATCHES + 1),
  },
  'measured-at': {
    requestId: str,
    instances: (v) => Array.isArray(v) && v.length <= MAX_MATCHES && v.every(measuredInstance),
    at: optional(isSourcePlace),
    usedIn: optional(isSourcePlace),
    more: optional(isTrue),
    lost: optional(isTrue),
  },
  'tokens-read': {
    requestId: str,
    tokens: (v) => Array.isArray(v) && v.length <= MAX_TOKENS && v.every(liveToken),
    omitted: optional((v) => Number.isInteger(v) && (v as number) >= 0),
    unreadable: optional(isHostList),
    parts: optional(isPartReport),
  },
  'root-changed': {},
  'tree-read': { requestId: str, answer: isTreeAnswer },
  'tree-changed': {},
  'styles-changed': {
    count: (v) => Number.isInteger(v) && (v as number) >= 0,
    requestId: optional(str),
    scriptAt: optional(num),
  },
  'classes-probed': {
    requestId: str,
    viewport: num,
    answers: (v) => Array.isArray(v) && v.length <= MAX_PROBE && v.every(isProbeAnswer),
  },
  'comment-at': { x: num, y: num, element: nullOr(snapshot) },
  'page-height': { height: num, viewport: num, layer: optional(bool), rendered: optional(bool) },
  'pin-rects': { rects: recordOf(nullOr(shape({ rect, moved: bool }))) },
  'similar-taken-out': { page: str, selector: str },
  'similar-found': {
    requestId: str,
    count: (v) => Number.isInteger(v) && (v as number) >= 0 && (v as number) <= MAX_MATCHES,
    variants: optional((v) => Number.isInteger(v) && (v as number) >= 0 && (v as number) <= MAX_MATCHES),
    capped: bool,
    settled: bool,
  },
  'reach-counted': {
    requestId: str,
    count: (v) => Number.isInteger(v) && (v as number) >= 0 && (v as number) <= MAX_MATCHES,
    unsure: optional(bool),
    capped: bool,
    marked: bool,
    settled: bool,
    place: optional(
      (v) =>
        isObject(v) &&
        (v.usedIn === undefined || isSourcePlace(v.usedIn)) &&
        Number.isInteger(v.together) &&
        (v.together as number) >= 0,
    ),
  },
  placed: {
    id: str,
    place: isSourcePlace,
    count: (v) => Number.isInteger(v) && (v as number) >= 0 && (v as number) <= MOST_PREVIEWED,
    capped: bool,
    settled: bool,
  },
  'instances-found': {
    requestId: str,
    count: (v) => Number.isInteger(v) && (v as number) >= 0 && (v as number) <= MAX_MATCHES,
    unsure: optional(bool),
    capped: bool,
    marked: bool,
    told: optional(bool),
    settled: bool,
  },
  'fonts-missing': { fonts: isFontList },
  'sheet-cells': { sheet: isSheetRead },
  'motion-held': { held: bool },
  'modules-loaded': {
    url,
    modules: nullOr(
      (v) =>
        Array.isArray(v) &&
        v.length <= MAX_MODULES &&
        v.every((m) => str(m) && (m as string).length <= MAX_MODULE_PATH),
    ),
  },
  'click-again': { at: nullOr(shape({ x: num, y: num })) },
  'page-snapshot': {
    url,
    html: (v) => str(v) && (v as string).length <= MAX_SNAPSHOT,
    scrollY: num,
    status: optional(nullOr(httpStatus)),
    fresh: optional(bool),
    elements: optional(num),
    faces: optional(isFaceRules),
  },
};

/** `shown` is only a name to show, so a bad one is dropped rather than the message refused. */
function dropBadShown({ element, elements }: Record<string, unknown>): void {
  for (const el of [element, ...(Array.isArray(elements) ? elements : [])]) {
    if (!isObject(el) || !('shown' in el)) continue;
    if (typeof el.shown !== 'string' || el.shown.length > ELEMENT_TEXT_LIMIT) delete el.shown;
  }
}

/** A message as the inspector would send it, or null for anything else. */
export function parseInspectorMessage(data: unknown): InspectorMessage | null {
  if (!isObject(data) || typeof data.type !== 'string' || !Object.hasOwn(MESSAGES, data.type)) return null;
  const fields = MESSAGES[data.type as InspectorMessage['type']];
  dropBadShown(data);
  return shape(fields)(data) ? (data as unknown as InspectorMessage) : null;
}
