# Layers Panel Implementation Plan

**Status: built.** What it does now is in [SPEC.md](../SPEC.md), "Layers", and its limits are in [gaps.md](gaps.md).

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. Run every executing agent on Sonnet.

**Goal:** A read-only tree of the elements in the selected screen, to find and select one without clicking the page.

**Architecture:** A second tab in the outline panel. The page's inspector does the reading: the board sends the ids of the rows that are open, and the inspector answers with the rows to show, already in order. While the tab shows, the inspector says when the page changes and the board asks again. Picking a row uses the selection that exists, so the Design panel, comments and Ask Claude work as they do for a click.

**Tech Stack:** The repo's own: TypeScript, React, Vitest, Playwright. No new dependency.

**Spec:** This document, until Task 5 puts the design in [SPEC.md](../SPEC.md). The idea came from [Doop](https://github.com/doop-design/doop)'s layers panel. Doop is AGPL-3.0: take no code from it.

## Scope

**In:** the tree, its filter, selecting from it and following the selection, outlining a row's element on the page, the keyboard, and live pages and drafts.

**Not in:** hiding, locking, renaming, reordering or moving elements, multi-selection, a right-click menu on rows, published boards, last-seen snapshots, and anything Claude can call. Each waits for its own yes.

### Decisions

| Question | Decision | Why |
|---|---|---|
| Where is it? | Two tabs in the outline panel, *Board* and *Layers* | Designers look for layers at the left, and the outline's list stays as it is, flat and shared with the viewer |
| Which screen? | The selected one, or the one an element is selected in | One tree at a time, and it follows what you're doing |
| Why *Layers*, when nothing can be dragged? | It's the word designers look for | The rows don't drag and show no grip. A line in the README says to ask Claude to move things |
| What is a row called? | Its `aria-label` or `alt`, else its own text, else its tag and first class | A section's whole text would name it after its first paragraph |
| What is left out? | Scripts, styles and other things that show nothing, the canvas's own elements, and what is inside an `svg` or a frame | None is something to pick here |
| What about wrappers? | A plain `div` or `span` with one child, no text and no look of its own is folded into that child | Real pages nest deeply. Selecting one with `⇧↵` still shows it |
| Does the arrow key select? | No. It moves the cursor and outlines the element; `↵` selects | Selecting measures the element and changes the panel |
| Is anything saved? | No | It's a way of looking |

### Limits to accept

- A page that loads again closes what was open: its elements are new ones.
- An element scrolled out of sight inside its own page is selected, but the page isn't scrolled to it.
- Closed shadow roots, and pages inside a frame, can't be read.
- An element hidden by an inline style set from script is marked hidden at the next reading, not at once.
- With the app down there are no layers, only a line saying so.

## Global Constraints

- The inspector writes nothing to the page and changes nothing in it.
- Nothing is written to `.canvas/` or browser storage, and there is no step of undo.
- `src/shell/layers.ts` already means the show/hide settings. In code this is the *element tree*: `elementTree`, `read-tree`. *Layers* is only what the person reads.
- What a page answers is untrusted: every row is checked in `inspectorParse.ts` against the limits in `src/shared/elementTree.ts`, and is only ever shown as text.
- None of the new messages goes in `READING` or `SNAPSHOT_ONLY` in `src/inspector/viewMessages.ts`.
- The published viewer's outline looks and behaves as it does now, with no tabs.
- Limits: 1,000 rows in an answer, 200 children of one element, 5,000 elements looked at and 200 matches for a filter, 80 characters of a name, 100 of a query, 500 open ids. What is left out is said.
- The observer runs only while the tab shows, and tells the board at most twice a second.
- Cognitive complexity at most 15 per function. New logic goes in plain modules with unit tests; `useShell.ts` stays a wiring of hooks.
- Text: tabs *Board* and *Layers*; *Select a screen to see its layers*; *Layers need the app running*; *This screen isn't answering*; *Filter layers*; *Nothing matches*; `12 more not shown`; and `Only the first 5,000 elements were searched`.
- Type is `--small` (11px) or larger; `--faint` only on the panel's ground, `--muted` on a hover or a tint; no stylesheet may use `var(--z)`.
- `npm run lint`, `npm run typecheck`, `npm test` and `npm run test:e2e` pass before the merge. Run lint in a worktree of its own: in the main checkout Biome stops at the other worktrees' configurations.

## Review Focus

1. **An app that draws all the time** (a ticker, a live table): the tree keeps its open rows, cursor and scroll, and doesn't flicker. Tasks 2 and 3.
2. **The element picked has gone** by the time its row is clicked: nothing is selected and the tree reads again, with no error. Tasks 3 and 4.
3. **A very large or deep page**, 5,000 elements or 60 levels: it opens at once, and says what it left out. Tasks 1 and 4.
4. **A letter typed in the tree** goes to the filter, never to a board tool; `⌫` deletes nothing. Task 4.
5. **The screen is resting, or is taken off the board while its layers show:** it wakes for the first, and the tab says to select a screen for the second. Tasks 3 and 4.

## Files

| File | For |
|---|---|
| `src/shared/elementTree.ts` (new) | The row's shape, the limits and the check |
| `src/inspector/elementTree.ts` (new) | Rows from the page: children, names, folding, hidden, filter |
| `src/inspector/treeWatch.ts` (new) | Saying the page's elements changed, while asked |
| `src/shell/treeState.ts` (new) | Open rows, cursor and keys, apart from drawing them |
| `src/shell/useElementTree.ts` (new) | Asking the screen, asking again, picking and pointing |
| `src/shell/LayersTree.tsx`, `LayersTree.css` (new) | The tab's contents |
| `src/shared/protocol.ts`, `src/shell/inspectorParse.ts`, `src/inspector/shellMessages.ts`, `src/shell/inspectorMessages.ts` | The messages |
| `src/inspector/picker.ts`, `registry.ts`, `index.ts` | Pointing at an element, ids that don't pile up, wiring |
| `src/shell/OutlinePanel.tsx`, `Outline.css`, `outlineFly.ts`, `useShell.ts`, `BoardArea.tsx`, `domains.ts` | The tabs and wiring |
| `e2e/layers.spec.ts`, `fixtures/vite-react/layers-tree.html` (new) | The flows |

Every new file but the React components and CSS gets a unit test beside it.

---

### Task 1: Reading the tree in the page

**Files:**
- Create: `src/shared/elementTree.ts`, `src/inspector/elementTree.ts`, and a test for each
- Modify: `src/inspector/registry.ts`, `src/inspector/similarMarks.ts:41` (export `counts`)

**Interfaces:**
- Consumes: `counts(el)`; `label(el)` and `parentOf(el)` from `snapshot.ts`; `ElementRegistry.idOf` and `own`; `clip` from `src/shared/text.ts`.
- Produces, in `src/shared/elementTree.ts`:

```ts
export const MAX_TREE_ROWS = 1000;
export const MAX_TREE_CHILDREN = 200;
export const MAX_TREE_LOOKED = 5000;
export const MAX_TREE_MATCHES = 200;
export const MAX_TREE_OPEN = 500;
export const MAX_TREE_QUERY = 100;
export const MAX_TREE_NAME = 80;

export type TreeKind = 'box' | 'text' | 'image' | 'drawing' | 'control' | 'frame';

export interface TreeRow {
  id: string;
  /** From 0. Every match of a filter is 0. */
  depth: number;
  kind: TreeKind;
  name: string;
  /** `div.card`, where the name says something else. */
  tag?: string;
  /** null: nothing in it to open. */
  open: boolean | null;
  hidden?: true;
  /** Children of this row past MAX_TREE_CHILDREN. */
  more?: number;
}

export interface TreeAsk {
  open: string[];
  /** Open what is above this element, and never fold it or cut it off. */
  reveal?: string;
  /** The selected element: never folded or cut off where its parents are open, but opens nothing. `reveal` does this too. */
  keep?: string;
  query?: string;
}

export interface TreeAnswer {
  rows: TreeRow[];
  /** Rows, or matches, past the limit; at least this many. */
  omitted: number;
  /** A filter that looked at MAX_TREE_LOOKED elements and went no further. */
  stopped?: true;
}

export function isTreeAnswer(v: unknown): v is TreeAnswer;
```

- Produces, in `src/inspector/elementTree.ts`: `readTree(doc: Document, registry: Pick<ElementRegistry, 'idOf' | 'own'>, ask: TreeAsk): TreeAnswer`

**Rules the tests fix:**
- The top rows are the body's children. An open shadow root's children come first, then the host's own.
- Folded: a `div` or `span` with exactly one listed child, no text of its own, no `id`, `role` or `aria-label`, and computed background transparent with no background image, border, shadow or padding.
- *Own text* is the text nodes directly in the element, its spaces collapsed.
- `hidden` is `checkVisibility({ visibilityProperty: true })` being false.
  An element with `display: contents` has no box, so it is judged by its parent and its own `visibility` instead.
- What a page can shadow is read through the prototype: a form with a field named `children` or `parentElement` must neither throw nor loop.
- `rows` never has more than MAX_TREE_ROWS: room is held for the way to `reveal` and `keep`, so they are in it however far down they are.
- A filter matches name or tag, ignoring case, in every listed element, open or not.

- [ ] **Step 1: Write the failing tests** in `src/shared/elementTree.test.ts`:
  - `takes an answer within the limits`
  - `refuses too many rows, a name that is too long, a depth that isn't a whole number from 0, and an unknown kind`
- [ ] **Step 2: Write the failing tests** in `src/inspector/elementTree.test.ts`, on small documents:
  - `lists the body's children, closed`: `<main><p>Hi</p></main><script></script>` gives one row, `main`, `open: false`
  - `opens what it is asked to, in order, each a level deeper`
  - `names by label, then own text, then tag and class`: `<img alt="Logo">` is `Logo`; `<p>Hello <b>you</b></p>` is `Hello`; `<div class="card big"><p>x</p><p>y</p></div>` is `div.card`
  - `folds a plain wrapper into its child, and keeps one with padding`
  - `shows a folded wrapper when it is the one to reveal`
  - `keeps a selected wrapper unfolded in later readings, and opens nothing for it`
  - `opens the way to the element to reveal, through a shadow root`
  - `keeps the element to reveal when it is past the 200th child`: 250 items, reveal the 240th; it is there and `more` is `49`
  - `lists nothing inside an svg or a frame`, both with `open: null`
  - `finds a match that isn't open, at depth 0`
  - `stops at 1,000 rows and says how many it left out`
  - `leaves out the canvas's own elements`
- [ ] **Step 3: Write the failing test** in the registry's test: `forgets elements that are gone`. Give the constructor a way to make its references, so the test decides which are dead.
- [ ] **Step 4: Run them.** `npx vitest run src/shared/elementTree.test.ts src/inspector/elementTree.test.ts` fails with the modules missing.
- [ ] **Step 5: Write both modules.** Walk only open rows; compute styles only for rows that will be in the answer or may fold.
- [ ] **Step 6: Make the registry drop dead references.** When `byId` has doubled since it was last looked through, and has 1,000 or more, take out the entries whose reference is empty. Until now only picked elements had ids; now each row has one.
- [ ] **Step 7: Run the tests again.** All pass, and so does `npx vitest run src/inspector`.
- [ ] **Step 8: Commit:** `feat: read a page's elements as a tree`

### Task 2: The messages

**Files:**
- Create: `src/inspector/treeWatch.ts` and its test
- Modify: `src/shared/protocol.ts`, `src/shell/inspectorParse.ts`, `src/inspector/shellMessages.ts`, `src/inspector/picker.ts`, `src/inspector/index.ts`, `src/shell/inspectorMessages.ts`, `src/shell/restingScreens.ts:22`
- Test: `inspectorParse`, `shellMessages`, `viewMessages` and `restingScreens`, in their own test files

**Interfaces:**
- Consumes: Task 1.
- Produces, to the page:

```ts
| { type: 'read-tree'; requestId: string; ask: TreeAsk }
| { type: 'follow-tree'; on: boolean }
| { type: 'point-to'; id: string }
```

- Produces, from the page: `{ type: 'tree-read'; requestId: string; answer: TreeAnswer }` and `{ type: 'tree-changed' }`.
- Produces: `Picker.pointTo(el: Element): void`, which outlines as `pointAt` does; `point-away` clears it. `class TreeWatch { constructor(doc: Document, changed: () => void, gap?: number); follow(on: boolean): void }`. `onTreeRead` and `onTreeChanged(frameId)` on `MessageContext`.

- [ ] **Step 1: Write the failing tests:**
  - `treeWatch.test.ts`: `says so once for many changes within half a second`; `hears a change in an open shadow root`; `ignores the canvas's own elements`; `ignores a style attribute`; `watches nothing until asked, and nothing after it is told to stop`
  - `inspectorParse`: `refuses a tree answer that breaks a limit`
  - `shellMessages`: `points at an element it still has, and does nothing for one that is gone`
  - `viewMessages`: `the inspector that only reads takes none of the tree's messages`
  - `restingScreens`: `read-tree needs the live page`
- [ ] **Step 2: Run them** and see each fail for its own reason.
- [ ] **Step 3: Write `TreeWatch`.** One `MutationObserver` over the document, with `ShadowWatch` for open roots: child lists, text, and the attributes `class`, `id`, `hidden`, `open`, `role`, `aria-label` and `alt`. Use `pageChanged` to leave out our own. `gap` is 500 ms.
- [ ] **Step 4: Add the messages** to the protocol, the check, both handlers and `NEEDS_PAGE` (`read-tree` only: pointing at a resting screen mustn't wake it).
- [ ] **Step 5: Wire** `onTreeRead` and `onTreeChanged` in `useShell.ts` to do nothing until Task 4, and `readTree` and `TreeWatch` in `src/inspector/index.ts` as optional parts, so `view.ts` has neither.
- [ ] **Step 6: Run** `npx vitest run src/inspector src/shell src/shared` and `npm run typecheck`. Both pass.
- [ ] **Step 7: Commit:** `feat: ask a screen for its element tree`

### Task 3: The tree's state in the shell

**Files:**
- Create: `src/shell/treeState.ts` and its test, `src/shell/useElementTree.ts`
- Modify: `src/shell/outlineFly.ts` and its test

**Interfaces:**
- Consumes: `useRequests`, `restingScreens.whenLive`, `ReadPacer`, `movedBy` from `outlineKeys.ts`, `outlineInset`.
- Produces, in `treeState.ts`:

```ts
export interface TreeView {
  open: ReadonlySet<string>;
  /** The row the keys are on, by id, so a new reading doesn't move it. */
  cursor: string | null;
}
export type TreeStep =
  | { kind: 'move'; to: string }
  | { kind: 'toggle'; id: string; open: boolean }
  | { kind: 'pick'; id: string }
  | { kind: 'to-filter' }
  | { kind: 'close' }
  | { kind: 'none' };

export function treeKeyStep(key: string, typed: boolean, rows: readonly TreeRow[], cursor: string | null): TreeStep;
/** After a new reading: open ids that are gone are dropped, and a cursor that is gone goes to the row now at its place. */
export function settled(view: TreeView, before: readonly TreeRow[], after: readonly TreeRow[]): TreeView;
export function sameRows(a: readonly TreeRow[], b: readonly TreeRow[]): boolean;
```

- Produces, in `outlineFly.ts`: `viewShowing(view: View, box: Box, stage: Size, inset: number): View | null`. It is the least pan that brings the box in sight clear of the panel, at the same zoom; null when it is in sight already. A box larger than the room is lined up at its top left.
- Produces, in `useElementTree.ts`:

```ts
export interface ElementTreeApi {
  state: 'no-screen' | 'app-down' | 'reading' | 'silent' | 'ready';
  screenName: string | null;
  rows: TreeRow[];
  omitted: number;
  stopped: boolean;
  cursor: string | null;
  selectedId: string | null;
  query: string;
  setQuery: (q: string) => void;
  toggle: (id: string, open: boolean) => void;
  moveTo: (id: string) => void;
  point: (id: string | null) => void;
  pick: (id: string) => void;
}
```

**Behaviour:**
- It asks only while the Layers tab shows: on opening, when the screen or query changes, when a row is opened or closed, on `tree-changed`, and on the page's `ready`.
- A new selection in the screen is sent as `reveal`, once, so the person can close its parents again afterwards. Every other reading sends it as `keep`.
- An answer to an older question is dropped. An answer equal to the rows shown changes nothing (`sameRows`).
- `pick` sends `select`. When `selected` comes back, the board pans by `viewShowing` if the element is out of sight. A pick made on the page itself never moves the board.
- If no `selected` comes back within half a second, the element has gone: nothing is selected and the tree is read again.
- No answer in 2 s is `silent`. The next `ready` or `tree-changed` asks again.

- [ ] **Step 1: Write the failing tests** in `treeState.test.ts`:
  - `right opens a closed row, and goes into an open one`
  - `left closes an open row, and goes to the parent from a closed one`
  - `left on a top row that is closed does nothing`
  - `up and down stop at the ends`
  - `Enter picks, a letter goes to the filter, Escape closes`
  - `keeps the cursor on its element when rows come in above it`
  - `moves the cursor to the row now in its place when its element is gone`
- [ ] **Step 2: Write the failing tests** for `viewShowing`: in sight already is null; off the right edge moves only sideways; under the panel moves clear of it; larger than the room lines up its top left.
- [ ] **Step 3: Run them**, see them fail, write both, run them again.
- [ ] **Step 4: Write `useElementTree`**, small, with the deciding left in `treeState.ts`. It sends `follow-tree` on and off as the tab opens, closes or changes screen, and again on `ready`.
- [ ] **Step 5: Run** `npx vitest run src/shell` and `npm run typecheck`. Both pass.
- [ ] **Step 6: Commit:** `feat: keep the element tree's open rows and cursor`

### Task 4: The panel

**Files:**
- Create: `src/shell/LayersTree.tsx`, `LayersTree.css`, `e2e/layers.spec.ts`, `fixtures/vite-react/layers-tree.html`
- Modify: `src/shell/OutlinePanel.tsx`, `Outline.css`, `useShell.ts`, `BoardArea.tsx`, `domains.ts`, `useUiState.ts`, `icons.tsx`

**Interfaces:**
- Consumes: `ElementTreeApi`.
- Produces: an optional `layers?: { tab: 'board' | 'layers'; onTab: (tab: 'board' | 'layers') => void; tree: ElementTreeApi }` on `OutlinePanel`. Without it, as in the viewer, there are no tabs. The tab is kept in `useUiState` for the session.

**What it is:**
- The head has the two tabs in place of the word *Outline*, as a `tablist`, with left and right between them. The panel is still named *Outline*, and `O` still opens and closes it.
- *Layers* has the screen's name, a filter, and a `tree`: one tab stop, `aria-activedescendant`, and rows as `treeitem` with `aria-level`, `aria-expanded` and `aria-selected`. A hidden row says *hidden* in its name as well as looking faint.
- A row is an arrow, an icon for its kind, the name, and the tag after it. Indenting stops growing at 12 levels. A long name ends in an ellipsis, whole in its title.
- Pointing at a row, or the cursor resting on it, outlines the element. Leaving the tree, closing it or changing tab clears that.
- Rows use `content-visibility: auto` with a fixed row height, so 1,000 of them scroll smoothly.

The fixture has a header, a 250-item list, a card fully covered by a sheet, a hidden drawer, plain nested wrappers, a component with an open shadow root, and a button that adds an item every 100 ms while pressed on. It is a page of the running React fixture, so no new port is needed.

- [ ] **Step 1: Write the failing flows** in `e2e/layers.spec.ts`:
  1. `shows the selected screen's elements, and selects the one picked`
  2. `selects an element covered by another`, by keyboard alone from `O` to `↵`, and the Design panel shows it
  3. `picking on the page opens the way to its row`
  4. `outlines the row's element on the page, and stops when the pointer leaves`
  5. `finds an element by its text that isn't open`
  6. `keeps its open rows and cursor while the page adds items`
  7. `typing goes to the filter, and ⌫ deletes nothing`: the board has as many screens as before
  8. `with nothing selected it says to select a screen, and so when the screen is deleted`
  9. `picking a row whose element has just gone selects nothing, and the row goes`: take the element out from the test and click its row in the same step, before the tree reads again
  10. `says layers need the app running while the app is down`, in `e2e/snapshots.spec.ts`, which already stops an app
  11. `a published board's outline has no tabs`, in `e2e/publish.spec.ts`
- [ ] **Step 2: Run them:** `npx playwright test e2e/layers.spec.ts`. They fail for want of the *Layers* tab.
- [ ] **Step 3: Build the panel** and wire it. Add no new animation.
- [ ] **Step 4: Add a resting flow** to `e2e/resting.spec.ts`, with its shortened wait: select a resting screen with *Layers* open, and its rows come once it is live.
- [ ] **Step 5: Run** `e2e/layers.spec.ts`, `outline.spec.ts`, `publish.spec.ts`, `resting.spec.ts`, `snapshots.spec.ts` and `stepThrough.spec.ts`. All pass.
- [ ] **Step 6: Look at it.** Take pictures at 1440 and 700 px wide, with the panel at its narrowest and widest, on the fixture and on a real app. Read them: names are legible, the tree isn't mostly `div`, and nothing is cut off.
- [ ] **Step 7: Measure it.** On a page of 5,000 elements, time `readTree` for the first reading and for 1,000 open rows. The aim is under 50 ms. If it is over, cut the style reads first and record the figure in `docs/gaps.md`.
- [ ] **Step 8: Commit:** `feat: a Layers tab in the outline`

### Task 5: Documents and the whole check

**Files:**
- Modify: `SPEC.md`, `README.md`, `docs/index.html`, `docs/gaps.md`, `PRD.md`, `CLAUDE.md`, `src/shared/input.ts` (`O`'s label), `scripts/publishDocs.test.ts` (add `plan-layers.md`)

- [ ] **Step 1:** SPEC.md: a section *Layers*, with the messages, the folding rule, the limits, and why nothing is dragged.
- [ ] **Step 2:** README and `docs/index.html`: how to open it and its keys, and that Claude moves things, not the panel.
- [ ] **Step 3:** `docs/gaps.md`: the limits above and the time measured. PRD.md: one line under *What it does today*, and *Not goals* unchanged. CLAUDE.md: one short paragraph naming the modules.
- [ ] **Step 4:** Run lint, typecheck, `npm test`, `npm run test:pack` and then the whole of `npm run test:e2e`. All pass. Don't run the browser suite beside another heavy job: timing tests fail on a loaded machine.
- [ ] **Step 5: Commit:** `docs: the Layers tab`

## Done when

- A covered element on a large page can be selected from the keyboard alone, without touching the page.
- An app that redraws all the time doesn't move the tree under the person's hand.
- With the tab closed, the page has no observer from this and the board asks it nothing.
- The published viewer hasn't changed.

## After this, each on its own yes

1. Hide an element from its row, as a preview or an edit to send.
2. Reorder and reparent in drafts, where the file is ours to write.
3. Layers on a published board, from the picture's element map.
