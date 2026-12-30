# Layout E: Claude on the left, controls at the element

**Status: built, in two pull requests: the panels, then the bar at the element.** Since then *Comments* is a tab again and Activity is in Claude's panel ([plan-controls-step-1.md](plan-controls-step-1.md)).

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. Run every executing agent on Sonnet.

**Goal:** Keep the conversation with Claude in view beside the board, and put everyday changes at the element they change.

**Architecture:** Two steps, each its own branch and pull request. Step 1 rearranges what exists: `ClaudePanel` becomes a panel of its own on the left, and the outline's two tabs join the controls in the right one. Step 2 adds a small bar over the board at the selected element, made of the panel's own fields, so both make the same edits.

**Tech Stack:** The repo's own: TypeScript, React, Vitest, Playwright. No new dependency.

**Spec:** This document, until Tasks 5 and 8 put the design in [SPEC.md](../SPEC.md). The drawing is frame **E** in `canvas.pen` (1440 × 900), kept outside this repo.

## Scope

**Step 1, the panels:** Claude on the left; *Board*, *Layers* and *Controls* on the right; a Comments button over the board; closing and opening either panel; narrow windows; a line in Claude's panel to send waiting edits.

**Step 2, the bar:** size, weight, colour and space at the selected element, a button for all the controls, and *Ask*.

**Drawn, but not in either step:** the two version cards and the "Last change checked" line in the conversation. Those are new things for Claude's panel to show, not a move. Versions are still picked on the board.

**Unchanged:** the published viewer, what is saved in `.canvas/`, every MCP tool, and undo.

### Decisions

| Question | Decision | Why |
|---|---|---|
| Where do comments go? | The button at the board's top right, with the count of open threads, shows them in the right panel in place of a tab. Any tab leaves them | The list needs a panel's height, and it needs no third panel |
| Is *Design* renamed? | Yes, to *Controls*, as drawn | |
| What does picking an element on a page do to the right panel? | It shows *Controls*, except when *Layers* shows, which stays. A click (not a drag) on a screen, note, heading, document card or line on the board does the same, but not with the Comment tool; a pick from the *Board* list stays on *Board* | The tree follows the selection, and leaving it on each click would make it useless |
| And if the right panel is closed? | It stays closed. Things that ask for it by name (`O`, the Comment tool, *Copy name*, a line's label) open it | The person closed it |
| What does `O` do? | Shows *Board* or *Layers*, whichever was last, with the focus in its filter. `Esc` in it goes back to *Controls*, as does `O` with the focus back on the board: in the filter, `O` is a letter | The key keeps its meaning. The toolbar's Outline button goes, since the tabs are always there |
| Is Claude's panel open to begin with? | Yes in a window 1440 px wide or more, where Claude can run. The person's own choice is kept in the browser after that | It was drawn at 1440 px; in less, the board gets too little |
| What in a narrow window? | Under 1040 px (320 + 240 and 480 for the board) one panel shows at a time, the last one opened. The other comes back when there is room | |
| Does the board jump as Claude's panel opens? | No. What is on the board stays where it is on the screen, then slides only as far as uncovers a screen the panel covers | As the outline does now |
| What if closing step through brings the panels back over the screen? | The board brings it in by the least move across; one too wide shows its left edge. A screen that is whole stays put | The panels take width, so a screen fitted to the whole window can be cut |
| Where is *Send*? | In a line above Claude's message box: *2 edits ready*, which opens *Controls*, and *Send*. With Claude's panel not showing, it stays at the foot of the edits | One Send on the screen at a time |
| Which fields are in the bar? | An element whose own text comes first: size, weight, text colour, space. Any other: fill, corner radius, space | A box has no use for a font size |
| What is *Space*? | Four numbers: the padding, or the margin where there is no padding. Pressing it opens both, as in the panel | The drawing's title has `0 0 4 0`, its margin |
| Can the bar be turned off? | Yes, *Bar at the element* in the show/hide menu, kept in the browser, on to begin with | It covers some of the page |

### Limits to accept

- *Layers* and *Controls* can't be seen together. The bar is what makes up for it, so between the two steps, someone who picks in *Layers* has to press *Controls* to change anything.
- With both panels open, 1440 px leaves 880 for the board: three phones, but not a laptop beside a phone.
- The bar covers what is just above the element.

## Global Constraints

- The published viewer looks and behaves as it does now: `OutlinePanel` stays a floating panel there, with no tabs.
- Panel state is view state: browser storage only, never the board, `.canvas/` or undo.
- A drag of a grabber re-renders only the grabber: sizes stay custom properties on the root.
- An approval or a question from Claude always brings its panel up, over a closed panel, a narrow window or a hidden interface.
- The bar changes nothing a snapshot shows, and makes edits only through `edits.change`, with the scope the panel has.
- No page can open, close or switch a panel but through what it can do today (`inspectorMessages.ts`).
- `App.tsx`, `Panel.tsx` and `BoardArea.tsx` stay compositions, `useShell.ts` a wiring of hooks. Logic goes in plain modules with a unit test. Complexity 15 at most.
- White text on `--accent-fill`; small type `--small`; `--faint` only on the panel's own ground.
- Each task ends with `npm run lint`, `npm run typecheck` and `npm test` passing, and a commit. The whole of `npm run test:e2e` runs once at the end of each step, never beside the unit tests.

## Review Focus

1. **Claude asks for a yes while its panel is closed, or in a narrow window showing the other panel:** the panel comes up. Task 2.
2. **Step through, then close it:** the camera is where it was, with both panels back, and no slide left over. Task 4.
3. **`⌫` with the focus left in *Board*, *Layers* or the bar:** nothing on the board is deleted. Tasks 3 and 7.
4. **A half-typed message, then the panel is closed and opened, or the window narrows and widens:** the text is still there. Task 2.
5. **An element taller than the board, partly out of view, or 2 px high:** the bar is whole, on the screen and clear of the toolbar, or not there at all when none of the element is in view. Task 6.

---

# Step 1: the panels

Branch `layout-panels`.

### Task 1: Which panels show

**Files:**
- Create: `src/shell/panels.ts`, `src/shell/panels.test.ts`, `src/shell/usePanels.ts`
- Modify: `src/shell/panelSizes.ts` and its test

**Produces**, in `panels.ts`:

```ts
export type RightTab = 'board' | 'layers' | 'controls';
export type RightView = RightTab | 'comments';
export type Side = 'claude' | 'right';

export interface PanelsState {
  claude: boolean;
  right: boolean;
  /** The last one opened, which is the one shown where there's room for one. */
  last: Side;
  view: RightView;
  /** What `O` goes to. */
  listTab: 'board' | 'layers';
}

export const BOTH_FIT = 1040;
export const CLAUDE_OPENS_FROM = 1440;

export function initialPanels(saved: unknown, width: number, claudeRuns: boolean): PanelsState;
export function shownPanels(s: PanelsState, width: number): { claude: boolean; right: boolean };
export function openSide(s: PanelsState, side: Side): PanelsState;
export function closeSide(s: PanelsState, side: Side): PanelsState;
/** Asked for by name: opens the right panel. */
export function showRight(s: PanelsState, view: RightView): PanelsState;
/** An element picked in a page: never opens it, and leaves Layers. */
export function pickedInPage(s: PanelsState): PanelsState;
/** What `O` does, by what shows now. */
export function toggleList(s: PanelsState, width: number): PanelsState;
```

`usePanels(claudeRuns: boolean)` holds it with the window's width, saves `{ claude, right }` as `canvas:panels`, and gives `{ shown, view, listTab, openClaude, closeClaude, showRight, closeRight, pickedInPage, toggleList }`, all stable functions. Until the server has said whether Claude can run (`unavailable` starts as *Connecting…*), Claude's panel waits and nothing is saved.

In `panelSizes.ts`, `DockKind` becomes `'panel' | 'claude' | 'activity'`. `claude` is `--claude-w`, 260 to 560, 320 to begin with, growing to the right. `panel` and `claude` may each take 0.4 of the window. `outline` goes, and a saved one is ignored.

- [x] **Step 1: Write the failing tests** in `panels.test.ts`:
  - nothing saved: 1440 with Claude opens both, `last` being `right`; 1439, or no Claude, opens the right one only
  - saved `{ claude: true }` at 1200 opens Claude's; `{ claude: 'yes' }` is as nothing saved
  - both open at 1039 shows only `last`; at 1040 shows both; the state itself is unchanged by the width
  - closing the one shown at 1039 shows the other if it is open
  - `pickedInPage`: `board` and `comments` go to `controls`, `layers` stays, a closed panel stays closed
  - `toggleList`: from `controls` to `listTab`; from `board` or `layers` to `controls`; from closed, opens on `listTab`; hidden by a narrow window counts as closed
- [x] **Step 2: Run** `npx vitest run src/shell/panels.test.ts`. Expected: FAIL, no such module.
- [x] **Step 3: Write `panels.ts`**, then the `panelSizes.ts` change with its test, then `usePanels.ts`.
- [x] **Step 4: Run** both test files. Expected: PASS.
- [x] **Step 5: Commit** `feat: which side panels show`

### Task 2: Claude's panel on the left

**Files:**
- Create: `src/shell/ClaudeSide.tsx`, `src/shell/ReadyEdits.tsx`, `src/shell/PanelButtons.tsx`, `e2e/layout.spec.ts`
- Modify: `App.tsx`, `Panel.tsx`, `ClaudePanel.tsx`, `Claude.css`, `EditsList.tsx`, `DesignPanel.tsx`, `useUiState.ts`, `useAskClaude.ts`, `useShell.ts`, `domains.ts`, `BoardArea.tsx`, `Grabber.css`, `styles/base.css`

**Interfaces:**
- Consumes: Task 1.
- Produces: `ViewDomain.panels`, what `usePanels` returns, in place of `panelView` and `setPanelView`. `useAskClaude(openClaude, reloadPage, project)`. `PanelButtons`, over the board: *Claude* at the top left when its panel isn't showing, with the count waiting for a yes, and a button at the top right that opens a closed right panel. Until Task 3 the right panel has the tabs *Controls* and *Comments*, and the outline floats as it does now.

What changes:
- `.app` has three columns: `min(var(--claude-w), 40vw) minmax(0, 1fr) min(var(--panel), 40vw)`, a column going when its panel isn't showing.
- `ClaudeSide` is an `<aside aria-label="Claude">` (the agent's name) with a grabber on its right edge. Its head has the name, the `RunPicker` moved up from the message box, and *Close*. It stays mounted while closed, `hidden`, so the message being typed and the place in the log are kept.
- `ReadyEdits` is above the message box: `needsSending(...)` counts, `sendLabel` words, and *Send* is `edits.send`. The foot of `EditsList` hides its own *Send* while `ReadyEdits` shows; its *write it here* switch stays.
- The rule in `useShell.ts` that a selection mustn't take the conversation away mid-run goes: it can't any more.
- *Close* gives the focus to the *Claude* button, and that button gives it to the message box.

- [x] **Step 1: Write the failing flows** in `e2e/layout.spec.ts`, at 1440 × 900:
  - both panels show at first, the board is 880 px wide, and a reload keeps Claude's closed once closed
  - selecting an element while a run is going shows *Controls* and leaves the conversation in view
  - with the panel closed, a run that needs a yes opens it; the same at 1000 px wide with the right panel showing
  - a half-typed message is there after closing and opening
  - an edit shows *1 edit ready* and one *Send* in the whole window; pressing it sends; with the panel closed the *Send* is at the foot of the edits
  - with `--no-claude` it starts with the panel closed. No browser flow has such a canvas yet: the spec starts its own, on ports 4750 to 4752, as `sourceHere.spec.ts` starts its canvases
- [x] **Step 2: Run** `npx playwright test e2e/layout.spec.ts`. Expected: FAIL.
- [x] **Step 3: Build it.** Move, don't rewrite: `ClaudePanel`'s log, queue and message box stay as they are.
- [x] **Step 4: Fix the flows that press the *Claude* tab** with a helper `openClaude(page)` in `e2e/helpers.ts`. Flows run at 1400 px, so the panel is closed as they start and the board is where it was. Asking Claude opens it and narrows the board, so a flow that asks and then points at the board by position may need its point measured afresh. Any other flow that breaks is a finding to report, not to patch over.
- [x] **Step 5: Run** the layout, `ask-claude`, `askingClaude`, `twoRuns` and `edits` flows. Expected: PASS.
- [x] **Step 6: Commit** `feat: Claude's panel on the left`

### Task 3: Board, Layers and Controls in one panel

**Files:**
- Create: `src/shell/OutlineBody.tsx`, `src/shell/RightTabs.tsx`
- Modify: `OutlinePanel.tsx`, `LayersTree.tsx`, `Panel.tsx`, `Panel.css`, `Outline.css`, `useOutline.ts`, `useLayersTab.ts`, `outlineFly.ts`, `outlineKeys.ts`, `useElementTree.ts`, `useBoardCamera.ts`, `BoardArea.tsx`, `BoardToolbar.tsx`, `Toolbar.tsx`, `BoardMenu.tsx`, `BoardStage.tsx`, `useCommentFocus.ts`, `useCommentFlow.ts`, `inspectorMessages.ts`, `canvasActions.ts`, `src/viewer/useViewerOutline.ts`

**Interfaces:**
- Consumes: `ViewDomain.panels`.
- Produces: `OutlineBody`, the board list with its filter and keys, used by the canvas's right panel and by `OutlinePanel`, which only the viewer uses now. `viewForEntry(entry, board, sizes, fitTo, inset)`: the canvas gives 0, the viewer `OUTLINE_INSET`.

What changes:
- `PanelButtons` gets *Comments* at the top right, with the count of open threads, and the *Comments* tab goes.
- `RightTabs` is one tab stop with the arrow keys along it, as `OutlineTabs` is today, and has *Close*. With comments showing no tab is selected and the first takes the focus.
- `inspectorMessages.ts` calls `pickedInPage()`. `useCommentFocus` and the *Comments* button call `showRight('comments')`. *Copy name*, by menu or key, and a line's label call `showRight('controls')`.
- The element tree is followed only while *Layers* shows and the panel does.
- What only a floating outline needed goes from the canvas: `panClearOfOutline` on opening, the measured inset in `useBoardCamera.ts`, `--outline-w`.
- Focus moves into a filter for `O`, never for a click on a tab.

- [x] **Step 1: Write the failing flows** in `e2e/layout.spec.ts`:
  - `O` from *Controls* shows *Board* with the filter focused; `Esc` goes back to *Controls*; after *Layers* was used, `O` shows *Layers*
  - with *Layers* showing, clicking an element on the page selects its row and *Layers* stays; with *Board* showing, it shows *Controls*
  - `⌫` after a click on a bare part of *Board* and of *Layers* deletes nothing
  - the *Comments* button shows the threads and its count; a tab leaves them; the Comment tool opens a closed panel on them
  - closed, then an element is picked: still closed
- [x] **Step 2: Run them.** Expected: FAIL.
- [x] **Step 3: Build it.**
- [x] **Step 4: Move the flows that open the outline** (`outline`, `docs`, `layers`, `panelSizes`, `snapshots`, `resting`, `stepThrough`, `twoTabs`: about 35 places) to a helper `openOutline(page)` that presses `O`. In `panelSizes.spec.ts` the outline's grabber flow becomes Claude's, and the small-window one expects 280. `publish.spec.ts` must pass untouched: it is what says the viewer didn't change.
- [x] **Step 5: Run** those files and `publish`. Expected: PASS.
- [x] **Step 6: Commit** `feat: Board, Layers and Controls in one panel`

### Task 4: The board holds still

**Files:**
- Create: `src/shell/usePanelShift.ts`, `src/shell/panelShift.ts`, `src/shell/panelShift.test.ts`
- Modify: `useShell.ts`

**Produces:** `shiftedView(view: View, moved: number, screens: Box[]): View`: the view for a stage whose left edge moved by `moved` px, first back by as much, then right by the least that leaves no screen partly under the left edge.

`usePanelShift` measures the stage's left edge in a layout effect when Claude's panel comes or goes, and sets the view. It does nothing for a drag of the grabber, whose edge the board follows, nor when the interface hides or shows, which fits the board already (`useFitOnLoad.ts`), nor while stepping. It reads where a running animation is heading.

- [x] **Step 1: Write the failing tests:** opening by 320 with every screen clear of it keeps each at its place on the screen; a screen 100 px under slides the board 100 px; closing (`moved` below 0) never slides; a screen wholly out of view to the left moves nothing.
- [x] **Step 2: Run** `npx vitest run src/shell/panelShift.test.ts`. Expected: FAIL.
- [x] **Step 3: Write both files and wire the hook.**
- [x] **Step 4: Add the flows:** a screen's box on the window is within 1 px before and after closing the panel; step through and back leaves the world's transform as it was, with the panel open. Run `layout` and `stepThrough`. Expected: PASS.
- [x] **Step 5: Commit** `feat: the board holds still as Claude's panel comes and goes`

### Task 5: Words, and the whole suite

**Files:** `README.md`, `SPEC.md`, `PRD.md`, `docs/index.html`, `docs/gaps.md`, `docs/assets/board.png`, `CLAUDE.md`, `scripts/publishDocs.test.ts`, this file

- [x] **Step 1:** Change *Design panel* and *Design* to *Controls*, and what says where the panels, the outline and Claude are, `O` included. Add the limits above to `docs/gaps.md`. Add `plan-layout.md` to the list of plans in `scripts/publishDocs.test.ts`, which names each one kept off the public site.
- [x] **Step 2:** Take `docs/assets/board.png` again at 1600 × 760, both panels open.
- [x] **Step 3:** Run lint, types and unit tests, then the whole browser suite. Any failure that isn't this change's is shown to be so on `main`, not assumed.
- [x] **Step 4:** Look at it in Chrome at 1440, 1200, 1000 and 700 px, with a run going, and with the example shop's board.
- [x] **Step 5: Commit** `docs: the new layout`, and ask before pushing.

---

# Step 2: the bar at the element

Branch `element-bar`, from `main` once step 1 is merged.

### Task 6: What is in the bar, and where it goes

**Files:**
- Create: `src/shell/elementBar.ts`, `src/shell/elementBar.test.ts`, `src/shell/elementFields.ts`
- Modify: `SelectionPanel.tsx`, `SelectedItem.tsx`

**Produces:**

```ts
// elementBar.ts
export type BarField = 'font-size' | 'font-weight' | 'color' | 'background-color' | 'border-radius' | 'space';
export function barFields(el: Pick<ElementSnapshot, 'html' | 'text'>): BarField[];
export function shownSpace(styles: ElementSnapshot['styles']): { of: 'padding' | 'margin'; text: string };
export interface BarSize { width: number; height: number }
export function barSpot(box: Box, view: View, stage: BarSize, bar: BarSize): { left: number; top: number } | null;

// elementFields.ts: what SelectionPanel builds for its groups today, for the bar to use too
export function groupProps(p: GroupInput): GroupProps;
```

`GroupInput` is the part of `SelectionPanel`'s props that its `group` object is made from. An element's own text comes first when what follows its opening tag in `html` isn't another tag.

`barSpot` centres the bar on the element, 10 px above it, or below where above is under 56 px from the top (the buttons' room), or, with room for neither, 10 px inside the top of the part of the element in view. It is kept 12 px from the sides and 72 px from the bottom. It is null when none of the element is on the stage.

- [x] **Step 1: Write the failing tests:**
  - `<h1>Hello</h1>` and `<a>Go <b>on</b></a>` get size, weight, colour, space; `<div><p>x</p></div>` and an `img` get fill, radius, space
  - padding `0 0 0 0` with margin `0 0 4px 0` reads `0 0 4 0`, of margin; padding 8 on every side reads `8`; `auto` is shown as it is
  - the spot: above; below at the top of the stage; inside for an element taller than the stage; kept in at each side; 2 px high; null when off the stage on each of its four sides
- [x] **Step 2: Run** `npx vitest run src/shell/elementBar.test.ts`. Expected: FAIL.
- [x] **Step 3: Write `elementBar.ts`**, and move the `group` object from `SelectionPanel.tsx` to `elementFields.ts` with nothing else changed.
- [x] **Step 4: Run** all unit tests. Expected: PASS.
- [x] **Step 5: Commit** `feat: what goes in the bar at an element, and where`

### Task 7: The bar

**Files:**
- Create: `src/shell/ElementBar.tsx`, `ElementBar.css`, `src/shell/SpaceMenu.tsx`, `src/shell/barSetting.ts`, `e2e/test.ts`, `e2e/elementBar.spec.ts`
- Modify: `AskBar.tsx`, `BoardOverlays.tsx`, `BoardArea.tsx`, `StyleGroups.tsx` (export `WeightField` and `Sides`), `ViewMenu.tsx`, `Toolbar.tsx`, `BoardToolbar.tsx`, `useUiState.ts`, `domains.ts`, and the import line of every `e2e/*.spec.ts`

**Interfaces:**
- Consumes: Task 6, `panels.showRight('controls')`, `edits.change`.
- Produces: `AskBar` takes `bar?: (ask: { open: () => void; button: RefObject<HTMLButtonElement> } | null) => ReactNode`, drawn in place of its icon; null where Claude can't run.

What it does:
- It shows in Inspect for an element selected in a live page. Not for a snapshot's, a screen, a note, with the interface hidden, while stepping, or while the ask box is open.
- Its fields are `NumberField`, `WeightField` and `ColorControl` with `groupProps`, so scale steps, tokens, warnings and the marks for changed fields come with them. Titles start with a word (`Size, font-size`) so that they differ from the panel's.
- *Space* opens the panel's two rows of sides as a dialog with the focus in its first field, placed by `menuSpot`, closed by `useOutsideClose`.
- *Ask* opens the box under the element, as the icon did, and `Esc` there brings the bar back with the focus on *Ask*. The icon stays for screens.
- `role="group"` (not a toolbar: its fields use the arrow keys), named *Quick controls*, and it takes no focus as it appears. Presses on it reach neither the board nor the page; a wheel over it pans the board.
- *Bar at the element* is in the show/hide menu, kept as `canvas:element-bar`.

- [x] **Step 1: Make the other flows run without it.** `e2e/test.ts` exports Playwright's `test` with an automatic fixture whose `context.addInitScript` sets `canvas:element-bar` to `off` where it isn't set, in the top window only; every spec imports `test` from it. Without this the bar would sit over the pages those flows click. Contexts a flow makes for itself (8 places) are looked at one by one.
- [x] **Step 2: Write the failing flows** in `e2e/elementBar.spec.ts`, with the bar on:
  - picking a title shows the bar above it with its size; `↑` in *Size* changes the page and the panel's field, as one edit
  - a token's name shows in the bar as in the panel; an off-scale value is marked in both
  - a card gets *Fill*, *Radius* and *Space*; changing the bottom margin in *Space* changes the page
  - the bar follows a pan and a zoom, and goes when the element is out of view
  - *All controls* opens a closed right panel on *Controls*; with *Layers* showing it leaves for *Controls*
  - *Ask* opens the box, and `Esc` brings back the bar with *Ask* focused; with `--no-claude` (the canvas `layout.spec.ts` starts) there is no *Ask*
  - `⌫` with a button of the bar focused deletes nothing
  - turned off in the menu it is gone, also after a reload, and the ask icon is back
  - none on a last-seen snapshot
- [x] **Step 3: Run them.** Expected: FAIL.
- [x] **Step 4: Build it.**
- [x] **Step 5: Run** `elementBar`, `edits`, `tailwind`, `fieldTokens`, `ask-claude`, `askingClaude` and `snapshots`. Expected: PASS.
- [x] **Step 6: Commit** `feat: everyday controls in a bar at the element`

### Task 8: Words, and the whole suite

**Files:** as Task 5, but for `scripts/publishDocs.test.ts`

- [x] **Step 1:** Describe the bar and its setting in the README, `docs/index.html`, SPEC.md and `CLAUDE.md`; put its limits in `docs/gaps.md`; mark this plan built.
- [x] **Step 2:** Take `docs/assets/board.png` again with the bar showing.
- [x] **Step 3:** Lint, types and unit tests, then the whole browser suite, as in Task 5.
- [x] **Step 4:** Look at it in Chrome on the example shop: a heading, a button, a pot (an `svg`), the checkout's fields, something at each edge of a screen, and at 20% and 200% zoom.
- [x] **Step 5: Commit** `docs: the bar at the element`, and ask before pushing.
