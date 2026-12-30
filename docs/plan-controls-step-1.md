# Tidy the side panels: implementation plan

**Status: approved, being built.**

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. Run every executing agent on Sonnet.

**Goal:** The Activity tabs always fit, a draft goes by its name, Comments is a tab that turns up when you're commenting, and Activity sits with Claude.

**Architecture:** One pure function, `pageName`, turns a page's address into what a person calls it. The shell gives it to the right panel through a React context, as it does the agent's name, so no component takes a new prop. Activity's tabs get fixed words, and one pure function decides what its empty list says. Which panel shows stays pure in `panels.ts`. Activity moves whole into Claude's panel, over the conversation, which stays mounted.

**Tech Stack:** The repo's own: TypeScript, React, Vitest, Playwright. No new dependency.

**Spec:** Step 1 of [plan-controls.md](plan-controls.md).

## Global Constraints

- Work on a branch `tidy-panels` in a worktree of its own. No push, pull request or merge until asked.
- Only what the shell shows changes. Stored pages, the activity log, what is sent to Claude, MCP replies and the published viewer stay as they are.
- `samePage` is still what compares pages. Never compare the names.
- Exact words: `All pages`, `This page`, `Nothing on this page yet.`, `Nothing on this page since you cleared it.`, `Draft · <name>`.
- `npm run lint`, `npm run typecheck`, `npm test` and `npm run test:e2e` pass before the work is called done. Never run browser tests beside the unit suite.
- Commits end with `Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>`.

## Review Focus

- A draft no longer on the board, still in the log: its row says `Draft · <slug>`, never the raw address. (Task 1)
- A draft shown by a variant as well: it takes the screen's name, never `Variant A`. (Task 1)
- A 60-character name with no spaces, at the panel's narrowest: it wraps inside the panel. (Task 5)
- *This page* chosen, then *Clear*, then a new event: the tabs come back with *This page* still chosen. (Task 2)
- *Laptop only* stays blue, since it warns that an edit is limited. (Task 2)
- A thread opened in the panel, then the Comment tool left (moving a pin does this by itself): the thread stays. (Task 3)
- The right panel closed by the person, then a comment left with the tool: it stays closed. (Task 3)
- Claude asks for a yes while Activity shows: the request must be seen. (Task 4)
- Something typed to Claude, Activity opened and closed: the text is still there. (Task 4)

---

### Task 1: Call a page what a person calls it

**Files:**
- Create: `src/shell/pageName.ts`, `src/shell/pageName.test.ts`
- Modify: `src/shared/comment.ts:165` and `src/shared/comment.test.ts` (`describeAnchor`)
- Modify: `src/shell/App.tsx` (the provider)
- Modify: `src/shell/ActivityList.tsx:100`, `CommentsPanel.tsx:65`, `ThreadItem.tsx:35`, `ThreadView.tsx:103`, `DetachedNote.tsx:11`, `FramePanel.tsx:247`

**Interfaces:**
- Produces:
  - `pageName(page: string, frames: readonly Pick<FrameModel, 'path' | 'name' | 'variant'>[]): string`
  - `PageNameContext: Context<(page: string) => string>`, whose default is `(page) => pageName(page, [])`
  - `usePageName(): (page: string) => string`
  - `describeAnchor(a: CommentAnchor, nameOf: (page: string) => string = (page) => page): string`

- [ ] **Step 1: Write the failing tests** in `src/shell/pageName.test.ts`

```ts
import { expect, test } from 'vitest';
import { draftPage } from '../shared/drafts.ts';
import { pageName } from './pageName.ts';

const PAGE = draftPage('placed-html-order-placed-celebration');

test('a page of the app is its address', () => {
  expect(pageName('/basket.html', [{ path: '/basket.html', name: 'Basket' }])).toBe('/basket.html');
});

test('a draft is called what its screen is', () => {
  expect(pageName(PAGE, [{ path: PAGE, name: ' Order placed – celebration ' }])).toBe(
    'Draft · Order placed – celebration',
  );
});

test('a draft no named screen shows is its file name', () => {
  const slug = 'Draft · placed-html-order-placed-celebration';
  expect(pageName(PAGE, [])).toBe(slug);
  expect(pageName(PAGE, [{ path: PAGE, name: '  ' }])).toBe(slug);
});

test('a variant’s name is not the page’s', () => {
  const variant = { path: PAGE, name: 'Mine', variant: { of: 'a', name: 'Variant A' } };
  expect(pageName(PAGE, [variant, { path: PAGE, name: 'Celebration' }])).toBe('Draft · Celebration');
});
```

  In the `describeAnchor` tests of `src/shared/comment.test.ts`:

```ts
it('says the page as it is told to', () => {
  const nameOf = (page: string) => `<${page}>`;
  expect(describeAnchor({ kind: 'screen', page: '/p', offset: { x: 0, y: 0 } }, nameOf)).toBe('</p>');
  expect(describeAnchor(el('a'), nameOf)).toBe('“a” · </a>');
});
```

- [ ] **Step 2: See them fail**

Run: `npx vitest run src/shell/pageName.test.ts src/shared/comment.test.ts`
Expected: FAIL. `pageName.ts` doesn't exist, and `describeAnchor` ignores its second argument.

- [ ] **Step 3: Write `pageName.ts`, and give `describeAnchor` its second parameter**

  Use `draftSlug` to tell a draft and `samePage` to find its screens. The first non-variant screen with a name wins. `describeAnchor`'s default keeps the viewer, the issues and the MCP tools as they are.

- [ ] **Step 4: Provide it in `App.tsx`**, inside `SeenPagesContext.Provider`, around the whole layout: `(page) => pageName(page, ready.board.frames)`. `App` returns early when there is no board, so make the function after that return, with no hook.

- [ ] **Step 5: Use it** through `usePageName()` in the six components listed.
  - `ActivityList`: each row's `e.page`.
  - `CommentsPanel`: `Only this page (${nameOf(page)})`.
  - `ThreadItem` and `ThreadView`: `describeAnchor(t.anchor, nameOf)`.
  - `DetachedNote`: `t.edit.element?.page`, which stays optional.
  - `FramePanel`: only the hint *The other versions of … are kept*. The Page field keeps the real address.

- [ ] **Step 6: See them pass**

Run: `npx vitest run src/shell src/shared && npm run typecheck && npm run lint`
Expected: all pass.

- [ ] **Step 7: Commit** `feat: the panel calls a draft by its name`

---

### Task 2: Activity's tabs and what an empty list says

**Files:**
- Modify: `src/shell/activityView.ts`, `src/shell/activityView.test.ts`
- Modify: `src/shell/ActivityList.tsx`
- Create: `src/shell/ActivityList.test.ts`
- Modify: `src/shell/Panel.css:163-192`, `src/shell/SelectionPanel.tsx:102`

**Interfaces:**
- Consumes: `usePageName()` from Task 1.
- Produces: `emptySays(onlyPage: boolean, isCleared: boolean): string`

- [ ] **Step 1: Write the failing tests**

  In `src/shell/activityView.test.ts`:

```ts
it('an empty list says why it is empty', () => {
  expect(emptySays(false, false)).toBe('Nothing yet: sending an edit starts the log.');
  expect(emptySays(false, true)).toBe('Nothing since you cleared it.');
  expect(emptySays(true, false)).toBe('Nothing on this page yet.');
  expect(emptySays(true, true)).toBe('Nothing on this page since you cleared it.');
});
```

  In `src/shell/ActivityList.test.ts` (happy-dom, `render` from `testRender.ts`, elements made with `createElement`), with `view` an open `ActivityViewApi` and one event on `/a`:

  - `'the tabs are fixed words, whatever the page'`: `page` is a draft's address. The radios' text is `['All pages', 'This page']`, and the second one's `title` is `Draft · <slug>`.
  - `'with nothing listed there are no tabs'`: `shown: []`. No `[role="radiogroup"]`, and the text is `Nothing yet: sending an edit starts the log.`
  - `'a page with no events says so while others have some'`: `page: '/b'`, press *This page*. No `li`, the text is `Nothing on this page yet.`, and the tabs are still there.
  - `'the choice is kept while the list is empty'`: `page: '/a'`, press *This page*, rerender with `shown: []`, then with the event again. *This page* has `aria-checked="true"`.
  - `'an emptied list goes by the whole log'`: from *This page*, rerender with `shown: []` and `isCleared: true`. The text is `Nothing since you cleared it.`

- [ ] **Step 2: See them fail**

Run: `npx vitest run src/shell/activityView.test.ts src/shell/ActivityList.test.ts`
Expected: FAIL. `emptySays` isn't exported, and the second tab shows the address.

- [ ] **Step 3: Change `ActivityList.tsx`**
  - The second radio reads `This page`, with `title={nameOf(page)}`.
  - The radio group renders only when `events.length > 0`.
  - The hint is `emptySays(onlyPage && events.length > 0, isCleared)`.
  - The radio group goes in a small component of its own, `PageScope`, in the same file, to keep `ActivityList` within the lint's complexity limit.

- [ ] **Step 4: Change the styles in `Panel.css`**
  - `.scope`: `grid-template-columns: repeat(2, minmax(0, 1fr))`.
  - `.scope button`: add `min-width: 0`, `padding: 0 6px`, `overflow: hidden`, `text-overflow: ellipsis` and `white-space: nowrap`.
  - `.scope button.on:last-child` becomes `.scope.limits button.on:last-child`. `SelectionPanel.tsx` gives its group `className="scope limits"`. Activity and Comments don't, so theirs is grey on either side.

- [ ] **Step 5: See them pass**

Run: `npx vitest run src/shell && npm run typecheck && npm run lint`
Expected: all pass.

- [ ] **Step 6: Commit** `fix: Activity's tabs fit, and an empty page says so`

---

### Task 3: Comments is a tab, and follows the Comment tool

**What is wrong.** Only a change of tool turns the panel. Once another tab is picked, neither pressing Comment again nor commenting on the page brings the threads back. Leaving the Comment tool leaves the panel on Comments. No tab is lit while it shows, because Comments isn't one.

**Files:**
- Modify: `src/shell/panels.ts`, `src/shell/usePanels.ts`, `src/shell/RightTabs.tsx`, `src/shell/PanelViews.tsx`, `src/shell/PanelButtons.tsx`, `src/shell/Panel.css`
- Modify: `src/shell/useCommentFocus.ts`, `src/shell/useCommentFlow.ts` (`placeComment`), `src/shell/BoardToolbar.tsx:71`, and `useShell.ts` for the wiring
- Test: `panels.test.ts`, `panelHandOn.test.ts`, `e2e/layout.spec.ts`, `e2e/comments.spec.ts:159`, `showComments` in `e2e/helpers.ts`

**Interfaces:**
- Produces, in `panels.ts`:
  - `PanelsState.byTool: boolean`: the Comment tool turned the panel to the threads. Any other turn of the view clears it.
  - `commentToolOn(s: PanelsState): PanelsState`: shows the threads, opening the panel
  - `commented(s: PanelsState): PanelsState`: shows the threads where the panel is, never opening it
  - `commentToolOff(s: PanelsState, threadOpen: boolean): PanelsState`: back to `s.tab`, only when `byTool` and no thread is open in the panel
- Removes: `toggleComments`

- [ ] **Step 1: Write the failing tests** in `panels.test.ts`, with its `both`

```ts
describe('the Comment tool', () => {
  const layers = showRight(both, 'layers');
  it('shows the threads, and goes back to the tab when it is left', () => {
    const on = commentToolOn(layers);
    expect(on).toMatchObject({ right: true, view: 'comments', tab: 'layers' });
    expect(commentToolOff(on, false).view).toBe('layers');
  });
  it('brings them back when a comment is left from another tab', () => {
    const away = showRight(commentToolOn(layers), 'controls');
    expect(commentToolOff(commented(away), false).view).toBe('controls');
  });
  it('leaves an open thread, and Comments picked by hand', () => {
    expect(commentToolOff(commentToolOn(layers), true).view).toBe('comments');
    expect(commentToolOff(showRight(layers, 'comments'), false).view).toBe('comments');
  });
  it('never opens a panel for a comment', () => {
    expect(commented({ ...both, right: false }).right).toBe(false);
  });
});
```

  In `layout.spec.ts`, the test that expects no Comments tab now expects one, named `Comments, 1 open`. It is lit while the threads show, and the arrow keys reach it. A new flow does this: press `C`; pick *Controls*; click the page; Comments shows. Pick *Controls*; press Comment in the toolbar; Comments shows. Press `V`; *Controls* shows.

- [ ] **Step 2: See them fail.** Run: `npx vitest run src/shell/panels.test.ts`

- [ ] **Step 3: Implement.** The tab is the comment icon with the count of open threads, last in the row, titled `Comments`. The button over the board stays only while the right panel is closed, so the count is never out of sight and never shown twice. The toolbar's Comment calls `commentToolOn` on every press, since pressing the tool already chosen changes no state. `placeComment` calls `commented`, so a click on a page, a document's card or the empty board all count.

- [ ] **Step 4: See them pass.** Run: `npx vitest run src/shell && npm run typecheck && npm run lint && npm run build && npx playwright test e2e/layout.spec.ts e2e/comments.spec.ts e2e/docComments.spec.ts`

- [ ] **Step 5: Commit** `feat: Comments is a tab, and follows the Comment tool`

---

### Task 4: Activity sits with Claude

**Agreed.** *Send* is in Claude's panel, so what became of a send should be there too. *Controls* then ends with the edits themselves, and the right panel loses its second scroll area and a grabber.

```
Claude   [Opus ▾]        [clock 2] [×]
──────────────────────────────────────
Activity                         Clear     in place of the conversation
[ All pages ] [ This page ]
10:42  Claude applied an edit …
──────────────────────────────────────
2 edits ready                     Send     these stay
Message Claude…
```

**Files:**
- Modify: `src/shell/ClaudeSide.tsx`, `src/shell/ClaudePanel.tsx`, `src/shell/ActivityList.tsx`, `src/shell/useActivityView.ts`, `src/shell/activityView.ts`, `src/shell/DesignPanel.tsx:97`, `src/shell/icons.tsx`, `Claude.css`, `Panel.css`
- Modify: `src/shell/panelSizes.ts`, `Grabber.tsx`, `useDockSize.ts` (the `activity` size goes)
- Test: `ActivityList.test.ts`, `panelSizes.test.ts`, `e2e/activityView.spec.ts`, `e2e/panelSizes.spec.ts`

**Interfaces:**
- Consumes: Task 2's `ActivityList`.
- Produces: `ClaudePanel` takes `over?: ReactNode`, shown in place of the conversation. The conversation is `hidden`, never unmounted, so its place in the log is kept.

- [ ] **Step 1: Write the failing tests**
  - The header's button is named `Activity`, or `Activity, 2 new`, with `aria-pressed` for whether it shows. Pressed again, or on Esc in the list, the conversation is back with the focus on the button.
  - Sending a message, or an approval or a question arriving, goes back to the conversation.
  - Where Claude can't run, the button and the list still work.
  - Whether it's open is no longer saved: an old `open: true` in `canvas:activity:<project>` is ignored, and the canvas starts on the conversation. What was cleared and seen is kept.
  - `canvas:panel-sizes` with an old `activity` entry still loads the other two sizes.

- [ ] **Step 2: See them fail.** Run: `npx vitest run src/shell`

- [ ] **Step 3: Implement.** While Claude's panel is closed there is no badge for activity. The *Claude* button's count keeps its one meaning: a yes is waiting.

- [ ] **Step 4: See them pass.** Run: `npx vitest run src/shell && npm run typecheck && npm run lint && npm run build && npx playwright test e2e/activityView.spec.ts e2e/panelSizes.spec.ts e2e/layout.spec.ts e2e/askingClaude.spec.ts`

- [ ] **Step 5: Commit** `feat: Activity is in Claude's panel`

---

### Task 5: See it in the browser, and the docs

**Files:**
- Modify: `e2e/activityView.spec.ts`
- Modify: `src/shell/Comments.css` (`.comments-filter`), and any row the flow shows overflowing
- Modify: `README.md:403,412`, `docs/index.html:223-227`, `SPEC.md:66`, `docs/plan-layout.md` (a line saying Comments is a tab again), `CLAUDE.md`, `docs/plan-controls.md`, `scripts/publishDocs.test.ts:8` (its list of plan files)

- [ ] **Step 1: Write the flow**: `'a draft with a long name fits the panel at its narrowest and widest'`
  1. `open(page)`, then `sendAnEdit(page)`, so the log has something in it.
  2. Draw a draft with `connectClaude()` and `draft_screen`. Its name is `LONG = 'Orderplacedcelebration'.repeat(3).slice(0, 60)`: 60 characters, no spaces. Remove `fixtures/vite-react/.canvas/drafts` after the test, as `drafts.spec.ts` does.
  3. Leave a comment on the draft by `POST /__canvas/api/comments`, as `drafts.spec.ts` does, for a row that carries its name. Call `clearComments` before and after.
  4. Click the draft's `.device-label` and open Activity in Claude's panel.
  5. Focus the grabber *Resize Claude's panel* and press `End`, then `Home`. After each, check the following:
     - Both tabs' `scrollWidth` and `scrollHeight` are no more than their `clientWidth` and `clientHeight`.
     - The `.activity-inner` element's `scrollWidth` is no more than its `clientWidth`.
     - The newest row contains `Draft · ${LONG}`.
     - `.activity` doesn't contain the text `__canvas-draft`.
  6. `showComments(page)`. At the right panel's narrowest and widest, by its grabber *Resize the panel*, `.comments` is no wider inside than out, and doesn't contain `__canvas-draft`.

- [ ] **Step 2: Run it**

Run: `npm run build && npx playwright test e2e/activityView.spec.ts`
Expected: the Activity checks pass. The Comments check fails at the narrowest width, because the filter's text can't break.

- [ ] **Step 3: Fix what overflows**: `overflow-wrap: anywhere` on `.comments-filter` and `flex: none` on its checkbox. `.thread-meta` and `.thread-where` already end in an ellipsis; leave them.

- [ ] **Step 4: Run what this touches**

Run: `npm run build && npx playwright test e2e/activityView.spec.ts e2e/comments.spec.ts e2e/docComments.spec.ts e2e/drafts.spec.ts e2e/panelSizes.spec.ts e2e/tailwind.spec.ts e2e/reanchor.spec.ts`
Expected: all pass.

- [ ] **Step 5: Update the docs.** In `README.md` and `docs/index.html`, Activity's paragraph says that *All pages* and *This page* choose what is listed, and that a draft goes by its screen's name. Both, and `SPEC.md`, say where Activity and Comments are now. In `plan-controls.md`, step 1 is marked built.

- [ ] **Step 6: Add the plan files to the list in `scripts/publishDocs.test.ts`**, in its order: `plan-controls-step-1.md`, `plan-controls-step-2.md` and `plan-controls.md`. That test names every plan that stays off the public site, and fails until they are there. Commit the three plans with this task.

- [ ] **Step 7: Take before and after screenshots** of the right panel at 200 px and 240 px with the long draft selected, and of Claude's panel with Activity open. Send them to the person. Don't commit them.

- [ ] **Step 8: Run everything**, one after the other: `npm run lint`, `npm run typecheck`, `npm test`, `npm run test:e2e`.

- [ ] **Step 9: Commit** `test: a long draft name fits the panel`

## How to run it

One agent does the tasks in order, since each builds on the last, then one fresh review of the whole branch. Task 4 can be left out without changing the others: Task 5's flow then opens Activity in *Controls*, as now.
