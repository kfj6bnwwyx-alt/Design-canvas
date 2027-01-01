import { sheetAt } from '../shared/componentSheet.ts';
import type { TreeAnswer, TreeAsk } from '../shared/elementTree.ts';
import { isInstancesAsk } from '../shared/instances.ts';
import type { InspectMode, InspectorMessage, ShellMessage } from '../shared/protocol.ts';
import { certainElement, resolveAnchor } from './anchors.ts';
import { pageArrived } from './arrival.ts';
import { candidatesFor } from './candidates.ts';
import { probeClasses } from './classProbe.ts';
import { findLater } from './findLater.ts';
import type { InstanceMarks } from './instanceMarks.ts';
import type { BoardUse } from './inUse.ts';
import { measureStyles } from './measure.ts';
import { readAt } from './measureAt.ts';
import { leaveOut } from './pagePrivate.ts';
import type { PageSnapshots } from './pageSnapshots.ts';
import type { Picker } from './picker.ts';
import type { PinTracker } from './pins.ts';
import type { Previews } from './previews.ts';
import type { countReach } from './reachCount.ts';
import { readAgain, readMatches } from './readMatches.ts';
import { replyWhenStyled } from './readWhenStyled.ts';
import type { ElementRegistry } from './registry.ts';
import type { ScriptLoads } from './scriptLoads.ts';
import { withShown } from './shownText.ts';
import type { SimilarMarks } from './similarMarks.ts';
import { resolveSelector, snapshot } from './snapshot.ts';
import type { StyleChanges } from './styleChanges.ts';
import type { ThemeOverride } from './theme.ts';
import type { ThemeFollow } from './themeFollow.ts';
import type { readTokenReport, TokenPreview, TokenReport } from './tokens.ts';
import type { WheelFocus } from './wheel.ts';
import type { WindowUnits } from './windowUnits.ts';
import type { WorkingMark } from './working.ts';

/** The inspector's parts, as a message from the shell acts on them. */
export interface InspectorParts {
  send: (msg: InspectorMessage) => void;
  setMode: (mode: InspectMode) => void;
  registry: Pick<ElementRegistry, 'own' | 'idOf'>;
  previews: Pick<Previews, 'set' | 'reset' | 'props' | 'wears'>;
  picker: Pick<
    Picker,
    'clearHover' | 'pointAt' | 'pointTo' | 'pressAt' | 'report' | 'select' | 'selectParent' | 'selectChild'
  >;
  theme: Pick<ThemeOverride, 'set'>;
  /**
   * The page's elements for the Layers tab, and saying when they change; the inspector that only reads has none. Handed
   * in as functions, so that bundle carries neither.
   */
  tree?: { read: (ask: TreeAsk) => TreeAnswer; follow: (on: boolean) => void };
  /** Design tokens: what the page declares, and showing one with another value. The inspector that only reads has none. */
  tokens?: { preview: Pick<TokenPreview, 'set' | 'refresh'>; read: typeof readTokenReport };
  /** Telling the board when the page changes its own theme; the inspector that only reads has none. */
  themeFollow?: Pick<ThemeFollow, 'follow'>;
  /** Whether the page's stylesheets changed; the inspector that only reads has none. */
  styles?: Pick<StyleChanges, 'check'>;
  scripts?: Pick<ScriptLoads, 'lastAt'>;
  pins: Pick<PinTracker, 'track'>;
  working: Pick<WorkingMark, 'set'>;
  /** Outlining what is like the selection; a published board's inspector has none. */
  similar?: Pick<SimilarMarks, 'set' | 'mayReplace' | 'matches'>;
  instances?: Pick<InstanceMarks, 'set' | 'goTo'>;
  /** Counting a selected element's component for its switch; the inspector that only reads has none. */
  countReach?: typeof countReach;
  /** Whether the board is using this screen itself. */
  use: Pick<BoardUse, 'set'>;
  holdMotion: (hold: boolean) => void;
  windowUnits: Pick<WindowUnits, 'pin'>;
  measureHeight: () => void;
  /** Last-seen snapshots; the inspector that only reads has none. */
  snapshots?: Pick<PageSnapshots, 'start' | 'stop' | 'again' | 'now' | 'leftOutChanged'>;
  /** Whether a plain wheel scrolls in this screen or pans the board (wheel.ts). */
  wheel?: WheelFocus;
  /** Whether a press the board says the page never heard is done here: a last-seen snapshot's inspector only. */
  replayPresses?: boolean;
  /** Tells the board of the link at a point of a last-seen snapshot (`link-at`); that inspector only. */
  linkAt?: (x: number, y: number) => void;
}

/** What the project leaves out changed: a page written out before doesn't stand, nor what was said of the selection. */
function leaveOutNow({ snapshots, picker }: InspectorParts, selectors: string[]): void {
  if (!leaveOut(selectors)) return;
  snapshots?.leftOutChanged();
  picker.report();
}

/** Answer a request to describe an element: its snapshot, or null when there is none. */
function answerDescribe({ send, registry, previews }: InspectorParts, requestId: string, el: Element | null): void {
  const element = el ? snapshot(el, registry.idOf(el), previews.props(el)) : null;
  send({ type: 'described', requestId, element });
}

/** The element a question is about: asked with its markup, one whose classes changed since is found again. */
function describedBy(msg: Extract<ShellMessage, { type: 'describe' }>): Element | null {
  if (msg.certain) return certainElement(msg);
  return msg.html === undefined ? resolveSelector(msg.selector) : (resolveAnchor(msg)?.el ?? null);
}

function answerReach(
  { send, countReach }: InspectorParts,
  { ask, at }: Extract<ShellMessage, { type: 'count-instances' }>,
) {
  if (!countReach || !isInstancesAsk(ask)) return;
  const picked = at ? (resolveAnchor(at)?.el ?? null) : null;
  send({ type: 'reach-counted', requestId: ask.requestId, ...countReach(ask, picked) });
}

function answerMeasureAt({ send }: InspectorParts, msg: Extract<ShellMessage, { type: 'measure-at' }>): void {
  const find = (at: NonNullable<typeof msg.not>) => resolveAnchor(at)?.el ?? null;
  const { found, ...about } = readAt(msg, msg.not ? find(msg.not) : null, msg.owns?.map(find));
  const instances = found.map(({ el, ...how }) => {
    const { styles, wanted } = measureStyles(el, msg.want);
    return { styles, wanted, ...how };
  });
  send({ type: 'measured-at', requestId: msg.requestId, instances, ...about });
}

/** Read what Show similar has here, or the ones asked about again. */
function answerMatches(
  { send, similar, previews }: InspectorParts,
  { requestId, again }: Extract<ShellMessage, { type: 'read-matches' }>,
): void {
  if (!similar) return;
  const els = again ? [] : similar.matches();
  const matches = again
    ? readAgain(again, (el) => previews.wears(el), {
        arrived: pageArrived(),
        isSheet: sheetAt(location.pathname) !== null,
      })
    : readMatches(els);
  send({ type: 'matches-read', requestId, matches, ...(els.length > matches.length && { count: els.length }) });
}

/** Offer the elements most like one that can't be found, for a person to pick from. */
function answerCandidates(
  { send, registry, previews }: InspectorParts,
  msg: Extract<ShellMessage, { type: 'find-candidates' }>,
): void {
  const elements = candidatesFor(msg).map((el) => withShown(el, snapshot(el, registry.idOf(el), previews.props(el))));
  send({ type: 'candidates', requestId: msg.requestId, elements });
}

/** Answer a request for the page's elements as rows. */
function answerTree({ send, tree }: InspectorParts, requestId: string, ask: TreeAsk): void {
  if (tree) send({ type: 'tree-read', requestId, answer: tree.read(ask) });
}

/** Outline the element of a row the board is pointing at, if the page still has it. */
function pointTo({ registry, picker }: InspectorParts, id: string): void {
  const el = registry.own(id);
  if (el?.isConnected) picker.pointTo(el);
}

/** How to find the element of a reset in a page that never knew its id. */
function resetAnchor({ selector, text, html, sibling }: Extract<ShellMessage, { type: 'reset' }>) {
  return selector ? { selector, text, html, ...(sibling && { sibling }) } : undefined;
}

/** What each message from the shell does. A flat list of cases on purpose: one place to read the protocol's other half. */
export function handleShellMessage(msg: ShellMessage, parts: InspectorParts): void {
  const { send, registry, previews, picker } = parts;
  switch (msg.type) {
    case 'set-mode':
      parts.setMode(msg.mode);
      picker.clearHover();
      break;
    case 'set-style':
      previews.set(msg);
      break;
    case 'reset':
      previews.reset(msg.id, resetAnchor(msg));
      picker.report();
      break;
    case 'select': {
      const el = registry.own(msg.id);
      if (el?.isConnected) picker.select(el);
      break;
    }
    case 'select-anchored':
      findLater(
        () => {
          const el = resolveAnchor(msg)?.el ?? null;
          return el && msg.replaced && parts.similar?.mayReplace(el) === false ? null : el;
        },
        (el) => picker.select(el),
      );
      break;
    case 'find-candidates':
      answerCandidates(parts, msg);
      break;
    case 'select-parent':
      picker.selectParent();
      break;
    case 'select-child':
      picker.selectChild();
      break;
    case 'deselect':
      picker.select(null);
      break;
    case 'set-theme':
      parts.theme.set(msg.theme, msg.value);
      picker.report();
      break;
    case 'set-token':
      parts.tokens?.preview.set(msg.name, msg.value, msg.selector);
      picker.report();
      break;
    case 'read-tokens':
      parts.tokens?.preview.refresh();
      if (parts.tokens) {
        const { requestId } = msg;
        const { read } = parts.tokens;
        let report: Omit<TokenReport, 'tokens'> = { omitted: 0 };
        const tokensOf = () => {
          const { tokens, ...rest } = read(document, undefined, msg.scopes);
          report = rest;
          return tokens;
        };
        replyWhenStyled(document, tokensOf, (tokens) => send({ type: 'tokens-read', requestId, tokens, ...report }));
      }
      break;
    case 'follow-root':
      parts.themeFollow?.follow(msg.on);
      break;
    case 'check-styles':
      if (parts.styles) {
        const scriptAt = parts.scripts?.lastAt() ?? undefined;
        send({ type: 'styles-changed', count: parts.styles.check(), requestId: msg.requestId, scriptAt });
      }
      break;
    case 'probe-classes':
      send({
        type: 'classes-probed',
        requestId: msg.requestId,
        viewport: window.innerWidth,
        answers: probeClasses(document, msg.asks),
      });
      break;
    case 'describe':
      answerDescribe(parts, msg.requestId, describedBy(msg));
      break;
    case 'press-at':
      if (parts.replayPresses) picker.pressAt(msg.x, msg.y);
      break;
    case 'link-at':
      parts.linkAt?.(msg.x, msg.y);
      break;
    case 'describe-at':
      answerDescribe(parts, msg.requestId, picker.pointAt(msg.x, msg.y));
      break;
    case 'point-away':
      picker.clearHover();
      break;
    case 'point-to':
      pointTo(parts, msg.id);
      break;
    case 'read-tree':
      answerTree(parts, msg.requestId, msg.ask);
      break;
    case 'follow-tree':
      parts.tree?.follow(msg.on);
      break;
    case 'pin-window':
      parts.windowUnits.pin(msg.height);
      break;
    case 'fit-height':
      parts.measureHeight();
      break;
    case 'reload':
      location.reload();
      break;
    case 'track-pins':
      parts.pins.track(msg.pins);
      break;
    case 'set-motion':
      parts.holdMotion(msg.hold);
      break;
    case 'working':
      parts.working.set(msg.selector);
      break;
    case 'show-similar':
      parts.similar?.set(msg.ask);
      break;
    case 'read-matches':
      answerMatches(parts, msg);
      break;
    case 'measure-at':
      answerMeasureAt(parts, msg);
      break;
    case 'count-instances':
      answerReach(parts, msg);
      break;
    case 'show-instances':
      parts.instances?.set(msg.ask);
      break;
    case 'go-to-instance':
      parts.instances?.goTo(msg.ask);
      break;
    case 'busy':
      parts.use.set(msg.busy);
      break;
    case 'set-focus':
      parts.wheel?.setFocus(msg.focused);
      break;
    case 'board-wheel':
      parts.wheel?.boardWheel();
      break;
    case 'scroll-on':
      parts.wheel?.scrollOn(msg.wheel);
      break;
    case 'leave-out':
      leaveOutNow(parts, msg.selectors);
      break;
    case 'keep-snapshots':
      parts.snapshots?.start(msg.delay, msg.leaveOut, msg.zoom);
      break;
    case 'snapshot-again':
      parts.snapshots?.again();
      break;
    case 'snapshot-now':
      parts.snapshots?.now();
      break;
    case 'stop-snapshots':
      parts.snapshots?.stop();
      break;
    case 'measure': {
      const el = resolveAnchor(msg)?.el ?? null;
      send({
        type: 'measured',
        requestId: msg.requestId,
        found: !!el,
        ...(el ? measureStyles(el, msg.want) : { styles: {}, wanted: {} }),
      });
      break;
    }
  }
}
