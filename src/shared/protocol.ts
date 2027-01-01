// Messages exchanged between the canvas shell and the inspector script injected
// into each screen's page. They're on different origins and talk only over
// window.postMessage; every message carries CHANNEL so unrelated messages from
// the app are ignored.

import type { ProbeAnswer, ProbeAsk } from './classProbe.ts';
import type { SheetRead } from './componentSheet.ts';
import type { Contents } from './components.ts';
import type { ThemeSwitch } from './context.ts';
import type { Corner } from './corners.ts';
import type { TreeAnswer, TreeAsk } from './elementTree.ts';
import type { Action, Wheel } from './input.ts';
import type { InstancesAsk } from './instances.ts';
import type { MatchRead, MatchRef } from './makeComponent.ts';
import type { PartReport, PartToken } from './partTokens.ts';
import type { RecordedUnder } from './privateSelectors.ts';
import type { ReachAsk, ReachPlace } from './reachCount.ts';
import type { Likeness, TakenOut } from './similar.ts';
import type { LiveToken } from './tokens.ts';

export const CHANNEL = 'canvas';

/** CSS properties the panel can change. */
export const STYLE_PROPS = [
  'font-size',
  'line-height',
  'font-weight',
  'padding-top',
  'padding-right',
  'padding-bottom',
  'padding-left',
  'margin-top',
  'margin-right',
  'margin-bottom',
  'margin-left',
  'gap',
  'width',
  'height',
  'overflow',
  'display',
  'flex-direction',
  'align-items',
  'justify-content',
  'text-align',
  'color',
  'background-color',
  'opacity',
  'border-radius',
  'border-width',
  'border-style',
  'border-color',
  'box-shadow',
  'visibility',
] as const;

export type StyleProp = (typeof STYLE_PROPS)[number];

/** A shape's own paint, which no other element has: named like the style props, but not one the panel edits. */
export const PAINT_PROPS = ['fill', 'stroke'] as const;
/** What a token or a class can be named for. */
export type NameProp = StyleProp | (typeof PAINT_PROPS)[number];

/** `comment`: like inspect (hover outlines, the app never sees clicks), but a click drops a comment pin. */
export type InspectMode = 'inspect' | 'interact' | 'comment';

/** An element a comment is pinned to, as the shell asks the inspector to follow it. */
export interface PinRef {
  /** The thread id. */
  id: string;
  selector: string;
  text: string;
  html: string;
}

/** Where a pinned element is now, in page client px; `moved` when found by a fallback rather than its selector. */
export interface PinRect {
  rect: Rect;
  moved: boolean;
}

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * What a proposed value comes to on one element, read from the page: `computed`
 * is in the same form as a measured style. `unresolved` says why it couldn't tell.
 */
export type ResolvedValue = { computed: string } | { unresolved: string };

/** Everything the shell knows about the selected element. */
/** An element as a right-click tells of it: what names it, and what finds it again. */
export type ClickedElement = Pick<ElementSnapshot, 'id' | 'tag' | 'selector' | 'classes' | 'text' | 'shown' | 'html'>;

export interface ElementSnapshot extends RecordedUnder {
  /** Inspector-assigned id, unique across page loads. Never written to the DOM. */
  id: string;
  tag: string;
  /** A best-effort CSS selector; ` >>> ` marks a shadow-root boundary. */
  selector: string;
  classes: string;
  text: string;
  /**
   * `text` as a reader sees it, with a space where blocks break, where that differs: for showing a name, never for
   * finding the element. Only on the selection, likely matches and a right-clicked element (`src/inspector/shownText.ts`).
   */
  shown?: string;
  /** outerHTML with long text and deep children trimmed. */
  html: string;
  /** The page it's on: path, query and hash. */
  page: string;
  /**
   * Where the page says the element is written, `src/Card.tsx:12:5`, where the project's dev build marks its elements
   * (`src/shared/sourcePlace.ts`). Page-supplied: a hint, checked for its shape alone.
   */
  source?: string;
  /** How many elements of the document or shadow root `source` puts on the page, this one included. Beside `source` only. */
  fromSource?: number;
  /** What is in it that was written elsewhere, on the selection's snapshot of an element that says where it is. */
  contents?: Contents;
  /** For an element that doesn't say, where the nearest one around it that does is written. Never beside `source`. */
  sourceWithin?: string;
  /** In a dialog, a menu, a popover or a fixed box: something a click opens, that closes as it's drawn again. */
  inLayer?: true;
  /** Current computed values (including any live overrides). */
  styles: Record<StyleProp, string>;
  display: string;
  rect: Rect;
  /** Short labels from the root down to the parent, for the breadcrumb. */
  ancestors: string[];
  /**
   * The page's own values of the props another instance's edit is previewed on here (`alsoAt`), which `styles` has as
   * previewed. The selection's snapshot only.
   */
  under?: Partial<Record<StyleProp, string>>;
  /** Props that currently carry a live override. */
  overridden: StyleProp[];
  /** The root element's computed font size in px: what one `rem` is here (the shell can't see it). */
  rootFontSize?: number;
  /** Elements on the page with the same tag and classes, this one included: >1 suggests a shared component. */
  similar: number;
  /** What an element like it looks like, for finding them in every screen (*Show similar*): the selection's snapshot only. */
  likeness?: Likeness;
  /**
   * For each prop whose value comes from one custom property (`background: var(--surface)`), that property's name:
   * a declaration that is whole one `var()` which the page confirmed (`src/inspector/usedTokens.ts`). A canvas
   * preview is an inline style, so a token chosen for a field is named here too.
   */
  tokens?: Partial<Record<NameProp, string>>;
  /**
   * For each prop the panel shows whose value comes from a rule that ends in a single class of the element's own
   * (`.p-3`, `.card .title`), that class's name, without the dot (`src/inspector/setByClass.ts`).
   */
  setBy?: Partial<Record<NameProp, string>>;
  /**
   * For each prop whose value the cascade takes from a class of the element's own under a variant (`dark:p-6`), that
   * class, as the page rests: not one that only the pointer or the focus brings about (`src/inspector/variantSetting.ts`).
   */
  variantSet?: Partial<Record<StyleProp, string>>;
  /** The computed `fill` and `stroke` of a shape inside an `svg` (a path, rect, circle...), which the style props leave out. */
  paint?: { fill: string; stroke: string };
  /** The token that is the element's whole `font` (`font: var(--font-body)`): no longhand field can be given it, but the type comes from it. */
  fontToken?: string;
  /**
   * The token each corner's radius comes from, where no one token is the whole radius (that one is in `tokens`): the
   * selection's snapshot only.
   */
  cornerTokens?: Partial<Record<Corner, string>>;
  /**
   * The width query (`(min-width: 900px)`) of a rule that sets the element's radius, at this width or another: the
   * selection's snapshot only (`src/inspector/radiusMedia.ts`).
   */
  radiusMedia?: string;
  /** The hosts of the page's stylesheets no script may read, so a token name may be missing: the selection's snapshot only. */
  unreadable?: string[];
  /**
   * The tokens declared on part of the page this element is in, or is (`.card { --pad }`), each as it comes to on the
   * element, so a field can be given it: the selection's snapshot only (`partsAround` in `src/inspector/partTokens.ts`).
   */
  partTokens?: PartToken[];
}

export type InspectorMessage =
  /** A framed page's inspector asking the canvas to switch it on (answered by `welcome`). */
  | { type: 'hello' }
  | { type: 'ready'; url: string; title: string }
  | { type: 'navigated'; url: string; title: string }
  /** Paths this page links to on its own site, for the canvas to suggest. */
  | { type: 'page-links'; links: string[] }
  /**
   * A link in a last-seen snapshot was clicked in Interact: its address as the snapshot's page has it. Only the board
   * can tell whether it is of the app, and whether it has a snapshot of that page to show (src/shell/snapshotLinks.ts).
   */
  | { type: 'link-clicked'; url: string }
  /** Someone changed text in place on a draft: the element's position under body, what it held and now holds. */
  | { type: 'draft-text'; path: number[]; text: string; html: string }
  /** Text is being typed in place on a draft, or that ended (after its `draft-text`, if it changed anything). */
  | { type: 'text-editing'; active: boolean }
  /**
   * What's selected in the page. `again` when it's the same selection measured again (the page resized, a preview or
   * theme changed it), not a new pick. `under` is the mode the screen was in for a click that picked, so the board can
   * tell a click made just as it changed the mode (its own message not yet there) from one meant as a pick:
   * the board's mode is the one that counts. `at` is where the click was in the page, so a click the board takes
   * for a comment (it had just entered Comment) can still drop its pin.
   * Not a new pick: the board updates what it shows and leaves the rest as it was.
   */
  | { type: 'selected'; element: ElementSnapshot; again?: boolean; under?: InspectMode; at?: { x: number; y: number } }
  /** The selected element's box alone, as it moves with nothing else about it said: its page scrolling, as a rule. */
  | { type: 'selected-rect'; id: string; rect: Rect; scrolled: boolean }
  /** Where the pointer is: over this page at all, and over what's selected in it. Sent when either changes. */
  | { type: 'pointer-over'; page: boolean; selection: boolean }
  /**
   * A right-click in the page while the inspector has the pointer (not in Interact), at page client `x`/`y`: the board
   * opens the screen's menu there, with rows for the `element` it was on when it was on one.
   */
  | { type: 'context-menu'; x: number; y: number; element?: ClickedElement }
  /** Nothing is selected here any more. `gone`: the app took the element out of its page; nobody let go of it. */
  | { type: 'deselected'; gone?: true }
  /**
   * A wheel the canvas owns (pan, or pinch/⌘-scroll zoom) that happened over
   * the page. `x`/`y` are page client coords.
   */
  | { type: 'wheel'; wheel: Wheel; x: number; y: number }
  /** A canvas shortcut pressed while focus was in the page. */
  | { type: 'shortcut'; action: Action }
  /** A middle-button drag in the page, in page px: the shell pans by it. */
  | { type: 'pan-by'; dx: number; dy: number }
  /** Space pressed/released in the page: the shell pans while it is held. */
  | { type: 'pan-key'; down: boolean }
  /**
   * Previews whose element couldn't be found again (by selector, tag and classes, or structure, each
   * confirmed by text) within a while of the page loading: their edits are detached on this page.
   */
  | { type: 'detached'; ids: string[] }
  /** A preview that was detached found its element after all. */
  | { type: 'attached'; id: string }
  /** The page is going (a reload, a link): the previewed elements it has as it does. */
  | { type: 'page-leaving'; ids: string[] }
  /** The answer to `find-candidates`: the likeliest elements for one that can't be found, for a person to pick from. */
  | { type: 'candidates'; requestId: string; elements: ElementSnapshot[] }
  /** The answer to `describe`: a snapshot of the element, or null when the selector finds nothing. */
  | { type: 'described'; requestId: string; element: ElementSnapshot | null }
  /**
   * The answer to `measure`: computed values, and what each wanted value comes to
   * on this element; or `found: false` when the element isn't on the page.
   */
  | {
      type: 'measured';
      requestId: string;
      found: boolean;
      styles: Partial<Record<StyleProp, string>>;
      wanted: Partial<Record<StyleProp, ResolvedValue>>;
      /** The props a class under a variant sets on the element as it is now, pointer and focus included. */
      variantSet?: Partial<Record<StyleProp, string>>;
    }
  /**
   * The answer to `read-tokens`: the tokens the page declares on its root, with what the page computes them to, at most
   * `MAX_TOKENS`; `omitted` is how many more it declares that aren't here (at least: absent from an inspector that
   * doesn't count).
   */
  | {
      type: 'tokens-read';
      requestId: string;
      tokens: LiveToken[];
      omitted?: number;
      unreadable?: string[];
      parts?: PartReport;
    }
  /** The answer to `read-tree`: the page's elements as rows, for the Layers tab. */
  | { type: 'tree-read'; requestId: string; answer: TreeAnswer }
  /** The page's elements changed, while the board follows them (`follow-tree`): at most twice a second. */
  | { type: 'tree-changed' }
  /**
   * The page's root changed its class or attributes by itself (a script toggling `.dark`), so its tokens may be in
   * another theme: sent while the board follows the root (`follow-root`), at most once every quarter second.
   */
  | { type: 'root-changed' }
  /**
   * How many times the page's own stylesheets have changed (a `<style>` or stylesheet `<link>` added, removed or
   * changed, `adoptedStyleSheets` replaced): sent when it changes, and as the answer to `check-styles`, which carries
   * its `requestId` and, as `scriptAt`, when the page last loaded a script of its own (ms since the epoch), if it has
   * since it was opened: what a hot update does.
   */
  | { type: 'styles-changed'; count: number; requestId?: string; scriptAt?: number }
  /**
   * The answer to `probe-classes`: for each class asked, what the property came to on a box of the inspector's own
   * wearing it, or null when the class did nothing on this page; `viewport` is the page's window width in px.
   */
  | { type: 'classes-probed'; requestId: string; viewport: number; answers: ProbeAnswer[] }
  /**
   * A click in Comment mode, at page client `x`/`y`: on `element`, or on the
   * page itself (null: the body, or nothing in particular).
   */
  | { type: 'comment-at'; x: number; y: number; element: ElementSnapshot | null }
  /** How tall the page's content is, in page px, and its window: sent when either changes, or on `fit-height`. */
  /** `layer`: a dialog is open over the page, laid out against the window, so the screen shows the device's height. */
  /** `rendered`: the page has drawn a frame since its window last changed, so what it did about it is in `height`. */
  | { type: 'page-height'; height: number; viewport: number; layer?: boolean; rendered?: boolean }
  /** Where each followed pin's element is, sent whenever one moves; null when it can't be found. */
  | { type: 'pin-rects'; rects: Record<string, PinRect | null> }
  /**
   * A focused screen kept a wheel to scroll in (at most every 50 ms): the board holds still for the rest of that
   * gesture if the pointer drifts off the screen. Taken only while the board sees the pointer on the screen.
   */
  | { type: 'wheel-kept' }
  /** A real press in the page: with focus moving into the screen, it's how a click in Interact chooses it. */
  | { type: 'pressed' }
  /**
   * The press that chose the screen landed on a frame no script can reach (another site's map or video), so it did
   * nothing there: the board says to click again, at `at` in page px. Null once focus has left the page's window.
   */
  | { type: 'click-again'; at: { x: number; y: number } | null }
  /** A real key in the page (the time is the board's own, nothing of the key is said): someone is typing in it. */
  | { type: 'keyed' }
  /**
   * A real Escape in Interact that the page didn't use (escapeKey.ts): the board lets go of the screen, as Esc on the
   * board does. Taken only from the screen whose iframe has focus.
   */
  | { type: 'escaped' }
  /**
   * The answer to `show-similar`: how many elements like the one described show here, less the one selected here, and
   * whether a cap stopped the count. Sent again when it changes; `settled` once the page has arrived, before which there
   * may be more to come.
   */
  | { type: 'similar-found'; requestId: string; count: number; variants?: number; capped: boolean; settled: boolean }
  /**
   * The answer to `read-matches`: each match read, or null for one asked about again that is gone. `count`: how many
   * there are, where that is more than are read.
   */
  | { type: 'matches-read'; requestId: string; matches: (MatchRead | null)[]; count?: number }
  /**
   * The answer to `measure-at`: the other instances of a component's element, in the page's order. `own` marks one that
   * another edit changes by itself, `like` one still of the kind the edit was made on, `usedIn` the nearest marked
   * element around one that another file wrote. For the edited element itself, where it is here: where it is written
   * now (`at`) and used. `more`: there are more than were measured. `lost`: the line moved, and which is theirs can't be told.
   */
  | {
      type: 'measured-at';
      requestId: string;
      instances: {
        styles: Partial<Record<StyleProp, string>>;
        wanted: Partial<Record<StyleProp, ResolvedValue>>;
        usedIn?: string;
        own?: true;
        like?: true;
      }[];
      at?: string;
      usedIn?: string;
      more?: true;
      lost?: true;
    }
  /** The answer to `count-instances`, with where the element asked about is used, on the page that has it. */
  | {
      type: 'reach-counted';
      requestId: string;
      count: number;
      unsure?: true;
      capped: boolean;
      marked: boolean;
      settled: boolean;
      place?: ReachPlace;
    }
  /** How many elements an edit's `alsoAt` found to preview on, said again when that changes; `settled` once the page arrived. */
  | { type: 'placed'; id: string; place: string; count: number; capped: boolean; settled: boolean }
  /**
   * The answer to `show-instances`: how many instances of the component show here. `unsure` where some were told apart
   * only by where they sit; `marked` false for a page with no source marks, where nothing can be counted. `told` where
   * the page's own build answers such questions (componentsAsked.ts): false when it doesn't know this component.
   */
  | {
      type: 'instances-found';
      requestId: string;
      count: number;
      unsure?: boolean;
      capped: boolean;
      marked: boolean;
      told?: boolean;
      settled: boolean;
    }
  /** The fonts a draft's words are to be in that didn't load, as `Inter 700`; said again when that changes (missingFonts.ts). */
  | { type: 'fonts-missing'; fonts: string[] }
  /** What a component sheet's page says of its cells, said again when that changes (sheetCells.ts). */
  | { type: 'sheet-cells'; sheet: SheetRead }
  /** The × on a match's outline was pressed: the board leaves it out from here on. */
  | { type: 'similar-taken-out'; page: string; selector: string }
  /** Whether anything in the page is held still while the screen isn't in use (idleMotion.ts): only for its mark. */
  | { type: 'motion-held'; held: boolean }
  /** Every module the page has loaded, by path, where that's known for certain, or null once it no longer is (pageModules.ts). */
  | { type: 'modules-loaded'; url: string; modules: string[] | null }
  /** The page as it shows now, written out with no scripts, for the screen's last-seen snapshot (pageSnapshots.ts). */
  | {
      type: 'page-snapshot';
      url: string;
      html: string;
      scrollY: number;
      /** The HTTP status the page's own load got, as the page says; the server takes the worse of it and its own. */
      status?: number | null;
      /** How many elements the page written out has. */
      elements?: number;
      /** Taken because the board asked (`snapshot-now`): sent at once, not held and spaced like the usual ones. */
      fresh?: boolean;
      /** The project's selectors it was written leaving out (privateSelectors.ts). */
      leftOut?: string[];
      /** The rules of the page's fonts that nothing on it uses (pageFonts.ts), for a draft made of the page. */
      faces?: string;
    };

export type ShellMessage =
  /** The canvas answering an inspector's hello, from the shell's origin. */
  | {
      type: 'welcome' /** A published draft's, sent back with every message (src/viewer/draftTickets.ts). */;
      ticket?: string;
    }
  /**
   * What the project leaves out of every copy of a page beside what the page marks (`.canvas/private.json`,
   * privateSelectors.ts): said before `welcome`, whatever the page and whether or not the board keeps snapshots, and
   * again whenever it changes. `*` is everything, while the setting can't be read.
   */
  | { type: 'leave-out'; selectors: string[] }
  | { type: 'set-mode'; mode: InspectMode }
  /** Ask how tall the page's content is (answered by `page-height`), even if it hasn't changed. */
  | { type: 'fit-height' }
  /** Load the page again: asked of the page itself when its address is one a browser told to go there wouldn't load. */
  | { type: 'reload' }
  /** The device's height: the page's window units stay this tall, however tall the frame is. */
  | { type: 'pin-window'; height: number }
  /**
   * Apply a live override; `value: null` removes it. With `media`, the override
   * only applies while the frame matches that query (a breakpoint edit).
   * `id` may belong to another frame or an earlier page load (a mirrored or
   * replayed edit): the element is then found by `selector`.
   */
  | {
      type: 'set-style';
      id: string;
      selector: string;
      /** The element's text and outerHTML when the edit was made, to find it again if the selector no longer does. */
      text?: string;
      html?: string;
      /**
       * The page is another address of the param route the edit was made on: the element is told by its selector, tag
       * and classes, since its text is another record's (inspector/anchors.ts).
       */
      sibling?: true;
      /** The page has just gone to this address by itself: what is found now may be the old one's, so it's followed. */
      moved?: true;
      prop: StyleProp;
      value: string | null;
      media: string | null;
      /**
       * A source place (sourcePlace.ts): every element written there gets the value too, for as long as the edit is
       * previewed. With `beside`, the component's lines, only those listed with the element; with `elsewhere`, the screen is on another page
       * and the element itself isn't looked for.
       */
      alsoAt?: string;
      beside?: { from: number; to: number };
      elsewhere?: true;
    }
  /**
   * Remove overrides from one element, or from every element when `id` is
   * omitted. `selector` finds the element in a screen that never saw that id.
   */
  | { type: 'reset'; id?: string; selector?: string; text?: string; html?: string; sibling?: true }
  /** Count the instances of the selected element's component; `at` is that element, on the page it was picked on. */
  | { type: 'count-instances'; ask: ReachAsk; at?: { selector: string; text: string; html: string } }
  /**
   * Measure the other instances of a component's element: those written at `place` with that tag (measureAt.ts), less
   * the element `not` anchors. `html` is the edited element's, for its kind; `owns` anchors those that another edit
   * changes by itself; `range` is the component's lines now, for where the element's own moved.
   */
  | {
      type: 'measure-at';
      requestId: string;
      place: string;
      tag: string;
      range?: { file: string; from: number; to: number };
      html: string;
      want: Partial<Record<StyleProp, string>>;
      not?: { selector: string; text: string; html: string };
      owns?: { selector: string; text: string; html: string }[];
    }
  /** Read what Show similar has here, with the selected element; or with `again`, those same ones as they are now. */
  | { type: 'read-matches'; requestId: string; again?: MatchRef[] }
  | { type: 'select'; id: string }
  /**
   * Select the element an anchor finds, for a selection made on a screen's last-seen snapshot that the live page,
   * back with the app, takes over. A page still drawing is given a moment to have the element. `replaced`: it stands
   * for one the app took out of this same page, so what was already there beside that one isn't it.
   */
  | { type: 'select-anchored'; selector: string; text: string; html: string; replaced?: true }
  | { type: 'select-parent' }
  | { type: 'select-child' }
  | { type: 'deselect' }
  /**
   * Read computed styles for verification, and what each value in `want` comes to
   * on the element (`1rem`, `50%`, `red`). The element is found by `selector`, or,
   * when the source change altered its classes, by the same structure and `text`.
   */
  | {
      type: 'measure';
      requestId: string;
      selector: string;
      text: string;
      html?: string;
      /** As for `set-style`; `changed` are the classes the edit has replaced in the source, which may be gone. */
      sibling?: true;
      changed?: string[];
      want: Partial<Record<StyleProp, string>>;
    }
  /** Snapshot an element by selector without selecting it (for a variant Claude proposes). */
  /** `certain`: only the element there is no doubt of (`certainElement`), or none. */
  | { type: 'describe'; requestId: string; selector: string; text?: string; html?: string; certain?: true }
  /** The elements most like one that can't be found again, answered with `candidates` (inspector/candidates.ts). */
  | { type: 'find-candidates'; requestId: string; selector: string; text: string; html: string }
  /**
   * What's at this point of the page (client px), for the end of a line dragged over the screen: outlined as the
   * pointer's hover would be, and answered with `described`; null for the page itself.
   */
  | { type: 'describe-at'; requestId: string; x: number; y: number }
  /** A press the board saw land on a snapshot's frame and the page never heard: done there as the click it was. */
  | { type: 'press-at'; x: number; y: number }
  /** A click the board saw on a snapshot's screen in Interact, where the frame takes no pointer: the link at this point, if any, is told back as `link-clicked`. */
  | { type: 'link-at'; x: number; y: number }
  /** The board has stopped pointing at the page: the outline `describe-at` left goes. */
  | { type: 'point-away' }
  /** Read the page's elements as rows, answered with `tree-read`. */
  | { type: 'read-tree'; requestId: string; ask: TreeAsk }
  /** Tell the board, or stop telling it, when the page's elements change (`tree-changed`): while the Layers tab shows. */
  | { type: 'follow-tree'; on: boolean }
  /** The board is pointing at a row of the tree: its element is outlined as `describe-at` does, until `point-away`. */
  | { type: 'point-to'; id: string }
  /** Follow these comment pins' elements, replacing the last list; answered with `pin-rects`. */
  | { type: 'track-pins'; pins: PinRef[] }
  /**
   * Whether to hold still what never stops moving (looping animations, silent looping video) while the
   * screen has nothing selected and the pointer is elsewhere. On until told otherwise. Throwaway, like previews.
   */
  | { type: 'set-motion'; hold: boolean }
  /**
   * Outline every element like the one described, and count them (answered with `similar-found`); null takes the
   * outlines off. What's sent is a description, not a selector, so a screen of any page can answer. Throwaway.
   */
  | { type: 'show-similar'; ask: { requestId: string; likeness: Likeness; except?: TakenOut[] } | null }
  /** Count the instances of a component, outlining them if asked (answered with `instances-found`); null stops. */
  | { type: 'show-instances'; ask: InstancesAsk | null }
  /** Bring the first counted instance into view and select it. */
  | { type: 'go-to-instance'; ask: InstancesAsk }
  /** Claude is working on this element: mark it, until told otherwise. */
  | { type: 'working'; selector: string | null }
  /**
   * The board is using this screen on its own account, so it counts as in use (src/inspector/inUse.ts) and what loops
   * in it runs: Claude working on the whole screen, or an edit being checked in it. Off until told.
   */
  | { type: 'busy'; busy: boolean }
  /**
   * Whether this screen is the one the person chose (selected on the board, or clicked into to interact): only then
   * does a plain wheel scroll in it rather than pan the board (src/inspector/wheel.ts). Off until told.
   */
  | { type: 'set-focus'; focused: boolean }
  /** The board is being panned or zoomed by a wheel just now: a wheel that comes onto this screen carries that on. */
  | { type: 'board-wheel' }
  /**
   * A scroll that began in this screen goes on with the pointer off it (the board's own wheel events, as they came):
   * the page scrolls the box that was scrolling, as the browser does for a scroll container. Not for the inspector
   * that only reads.
   */
  | { type: 'scroll-on'; wheel: Wheel }
  /** This board keeps last-seen snapshots: take them of this page from now on (pageSnapshots.ts). */
  | {
      type: 'keep-snapshots';
      /** How long to put each off once the page is still, the same for this screen on every load (snapshotDelay.ts). */
      delay?: number;
      /** The project's selectors to leave out, beside what the page marks private itself (privateSelectors.ts). */
      leaveOut?: string[];
      /** Draw the pictures for the board zoomed to this (restingSharpen.ts); not said, they're drawn for 100%. */
      zoom?: number;
    }
  /** The app is down: take no more of this page until told to keep them again. */
  | { type: 'stop-snapshots' }
  /**
   * Take the page again, even if it looks as it did: an edit on it has been verified, so a snapshot taken from now on
   * shows what the source has and the screen may rest on it (src/shell/restingNeeds.ts). Held to the usual spacing.
   */
  | { type: 'snapshot-again' }
  /** Take one now and send it marked `fresh` (the board asked for it; pageSnapshots.ts `now`). */
  | { type: 'snapshot-now' }
  /**
   * Show the page in one of the app's own themes by setting its class or
   * attribute on <html>; `value: null` restores what the page had. Throwaway, like previews.
   */
  | { type: 'set-theme'; theme: Exclude<ThemeSwitch, { kind: 'media' }>; value: string | null }
  /**
   * Show a design token (a custom property on the page's root) with another value, through a stylesheet the canvas owns
   * in the page; `value: null` takes it away. Throwaway, like previews, and the same in every screen (SPEC.md "Tokens").
   * With a `selector` it is the value of a theme's declaration (`.dark`) and shows only while the page's root matches it.
   */
  | { type: 'set-token'; name: string; value: string | null; selector?: string }
  /**
   * Read the tokens the page declares on its root, answered with `tokens-read`. `scopes` are the selectors of themes the
   * board has token edits in, whose declarations are read whether or not the root matches them.
   */
  | { type: 'read-tokens'; requestId: string; scopes?: string[] }
  /** Tell the board, or stop telling it, when the page's root changes its class or attributes (`root-changed`): while the Tokens panel shows. */
  | { type: 'follow-root'; on: boolean }
  /** Look at whether the page's stylesheets changed, answered with `styles-changed`. */
  | { type: 'check-styles'; requestId: string }
  /** Ask what some utility classes do to a property on this page (at most `MAX_PROBE`), answered with `classes-probed`. */
  | { type: 'probe-classes'; requestId: string; asks: ProbeAsk[] };

type Envelope<M> = M & { channel: typeof CHANNEL; ticket?: string };

export function isEnvelope<M>(data: unknown): data is Envelope<M> {
  return typeof data === 'object' && data !== null && (data as { channel?: unknown }).channel === CHANNEL;
}
