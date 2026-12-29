# Stories as Screens Implementation Plan

**Status: built.** What it does now is in [SPEC.md](../SPEC.md), phase 7, and its limits are in [gaps.md](gaps.md).

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. Run every executing agent on Sonnet.

**Goal:** With the canvas in front of a running Storybook, add a component's existing stories to the board in one go: one screen per state, one row per component, under a heading.

**Architecture:** Storybook is the canvas's target, like any app, so a story is an ordinary page at `/iframe.html?id=…&viewMode=story` and the proxy, inspector, edits, comments and snapshots need no change. The server reads Storybook's `/index.json` and gives the shell a checked list. Which component a screen belongs to is read from its path and never saved, so the board's format doesn't change.

**Tech Stack:** The repo's own: TypeScript, React, Vitest, Playwright. No new dependency.

**Spec:** [SPEC.md](../SPEC.md), "Phase 7: components (planned)". This is the first item of its *Order*: "stories as screens with a sheet layout first, which is useful with no contract".

## Scope

**In:** listing stories, choosing them by component, the row layout and headings, Claude listing and adding them, and an edit naming its story's files.

**Not in:** contracts, `.canvas/components/`, drafted states, *Build*, runs side by side, marking a state verified, writing stories, a project with no Storybook, controls for a story's args, and stories beside the app's own screens (below).

### The limit to accept: one target per canvas

A canvas frames one target. In this slice a board shows an app *or* its Storybook. Two consequences:

- `.canvas/board.json` belongs to the project, not the target. Opening the canvas on Storybook in a project that already has an app board shows that board, with the app's screens failing to load. Storybooks in a package of their own are unaffected. The README says this (Task 6).
- Mixing them needs Storybook proxied on an origin of its own, since both serve files from the root (`/@vite/…`). That touches the handshake, verification and snapshots, so it is the slice after this one, if this one proves useful.

## What was tried first

On 2026-12-27, Storybook 11.1 (`@storybook/react-vite`) behind the canvas as it is on `main`, in Chrome:

| Tried | Result |
|---|---|
| Two stories as Mobile screens | Rendered and connected; each fitted to the 200 px minimum height |
| A CSS change in the source | Reached the screen by hot update, story address unchanged |
| A story that throws, and an id that doesn't exist | Storybook's error page. It is fixed to the window, so the screen stays 200 px and cuts it off |
| Snapshots | The error pages were kept as if they were good (fixed in Task 2) |
| `/index.json` | `v: 5`. A `!dev` story is listed, with no `dev` tag |
| An unknown story id | The server answers 200, so `add_screen` can't tell it's missing (Task 5) |

Not tried: other Storybook versions, webpack builds, sending an edit, a built Storybook.

## Global Constraints

- Framework-agnostic: nothing may depend on the project using React. Only Storybook's index and address are read.
- The index is untrusted: bounded in size, count and text, and never joined into an address without `encodeURIComponent`.
- The index is fetched only through `appFetcher`, only where `named.app()` in `server/canvas.ts` isn't null (a target on this machine, no `--no-app`, not a deployed site).
- `board.version` and the saved shapes in `src/shell/board.ts` don't change.
- A board holds `MAX_SCREENS` (50).
- Cognitive complexity at most 15 per function. New logic goes in plain modules with unit tests.
- `npm run lint`, `npm run typecheck`, `npm test` and `npm run test:e2e` pass before each merge.
- UI text: *Component states…* (menu), *Component states* (form title), *Add N screens* (button).

## Review Focus

1. **Older Storybook with no `dev` tag anywhere:** every story is offered, not none. Task 1.
2. **Hundreds of stories, or more chosen than fit:** the list filters, and the form says how many fit rather than dropping some silently. Task 4.
3. **The target isn't Storybook, but answers `/index.json`** with its own JSON or a fallback page: no menu item and no error. Tasks 1 and 4.
4. **Titles or ids with non-Latin letters, `&` or `#`:** the right story loads. Task 1.
5. **Tidy up or `arrange_screens` afterwards:** components keep their rows and headings. Task 3.

## Files

| File | Responsibility |
|---|---|
| `src/shared/stories.ts` (new) | The `Story` type, parsing the index and the server's answer, a story's path, the component a path belongs to |
| `server/stories.ts` (new) | Fetching the index |
| `src/shell/storyPicking.ts` (new) | Grouping, filtering, and which screens a choice makes |
| `src/shell/storySheet.ts` (new) | Placing the new screens in rows with their headings |
| `src/shell/AddStoriesForm.tsx`, `useStories.ts` (new) | The form and its fetch |
| `server/mcp/storyTools.ts` (new) | `list_stories`, and why a story can't be added |
| `fixtures/storybook/` (new) | A small server that answers as Storybook does |
| `boardArrange.ts`, `tidyGrid.ts` | A component's stories share a row |

---

### Task 1: Read the stories

**Files:**
- Create: `src/shared/stories.ts`, `server/stories.ts`
- Modify: `server/canvas.ts` (beside `pageSuggester`), `server/routes/project.ts`, `RouteOptions` in `server/routes.ts`
- Test: `src/shared/stories.test.ts`, `server/stories.test.ts`

**Interfaces:**
- Produces:

```ts
export const MAX_STORIES = 2000;
export interface Story {
  id: string;         // "forms-button--default"
  title: string;      // "Forms/Button"
  name: string;       // "Default"
  file?: string;      // "src/Button.stories.jsx"
  component?: string; // "src/Button.jsx"
}
export function parseStoryIndex(body: unknown): Story[];  // Storybook's index.json
export function parseStories(body: unknown): Story[];     // our server's { stories }
export function storyPath(id: string): string;
export function storyId(path: string): string | null;
export function componentKey(path: string): string | null; // "forms-button", for a story's path
// server/stories.ts
export function storyReader(o: { app: SuggesterOptions['app']; fetchApp: AppFetch }): () => Promise<Story[]>;
```

- `GET /__canvas/api/stories` answers `{ stories: Story[] }`.

- [ ] **Step 1: Write the failing tests.** In `stories.test.ts`:

```ts
expect(storyPath('forms-button--default')).toBe('/iframe.html?id=forms-button--default&viewMode=story');
expect(storyId(storyPath('入力--既定'))).toBe('入力--既定');
expect(storyId(storyPath('a&b--c#d'))).toBe('a&b--c#d');
expect(storyId('/iframe.html?id=x--docs&viewMode=docs')).toBeNull();
expect(storyId('/orders?id=a--b')).toBeNull();
expect(componentKey(storyPath('forms-button--default'))).toBe('forms-button');
expect(componentKey('/iframe.html?args=size:2&id=forms-button--big')).toBe('forms-button');
```

  And for `parseStoryIndex`, one test each:
  - keeps index order, and drops `type: 'docs'` and `subtype: 'test'`
  - drops a story without `dev` in `tags` when any other entry has it
  - keeps every story when no entry has the `dev` tag, or there are no `tags`
  - `./src/Button.jsx` becomes `src/Button.jsx`; a path that is absolute, has a `..` part or doesn't start with `./` is left out, and the story is kept
  - drops an entry whose `id` isn't a string, lacks `--`, holds a control character or is over 300 characters
  - cuts `title` to 200 characters and `name` to 100; stops at `MAX_STORIES`
  - gives `[]` for `null`, `[]`, `{ entries: [] }` and `{ name: 'my-api' }`

  In `server/stories.test.ts`, with a fake `fetchApp`: it asks for `/index.json` on the live origin; gives `[]` for a refusal, an HTML body, bad JSON and `app()` null; never throws.

- [ ] **Step 2: Run** `npx vitest run src/shared/stories.test.ts server/stories.test.ts`. Expected: FAIL, modules not found.
- [ ] **Step 3: Implement** both modules. `componentKey` is the id up to its **last** `--`. Give the reader an `appFetcher` of its own at 5 MB (`STORY_INDEX_MAX`) with the `'asset'` want. Read it afresh on each request, as `api('pages')` does.
- [ ] **Step 4: Run** the same command. Expected: PASS.
- [ ] **Step 5: Commit** `feat: read the stories of a Storybook target`

### Task 2: A failed story is a broken page

**Files:**
- Modify: `src/inspector/devOverlays.ts` (`frameworkErrorShown`)
- Test: `src/inspector/devOverlays.test.ts`

- [ ] **Step 1: Write the failing test.** `frameworkErrorShown` is true for a body with class `sb-show-errordisplay` that contains `#storybook-root`; false for `sb-main-padded sb-show-main`; false for the error class with no `#storybook-root`.
- [ ] **Step 2: Run** `npx vitest run src/inspector/devOverlays.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** it from the class and the element, not the message text.
- [ ] **Step 4: Run** it again. Expected: PASS.
- [ ] **Step 5: Commit** `fix: keep no snapshot of a story that failed to render`

### Task 3: One row per component

**Files:**
- Create: `src/shell/storySheet.ts`
- Modify: `src/shell/boardArrange.ts` (`cellsOf`, `pageOrder`), `src/shell/tidyGrid.ts` (`unitsOf`), `src/shell/useBoard.ts`, `src/shell/domains.ts`
- Test: `storySheet.test.ts`, `boardArrange.test.ts`, `tidyGrid.test.ts` in `src/shell/`

**Interfaces:**
- Consumes: `componentKey`, `storyPath`.
- Produces:

```ts
export interface StoryScreen extends NewScreen { title: string } // the component's title, for its heading
export function storySheet(b: Board, sizes: Record<string, Size>, screens: StoryScreen[], heights?: Heights):
  { frames: FrameModel[]; headings: Heading[]; origin: { x: number; y: number }; riding: Riding };
// BoardApi
addStories: (screens: StoryScreen[]) => FrameModel[];
```

- [ ] **Step 1: Write the failing tests.**
  - `arrangeScreens` by page: three stories of `forms-button` and two of `forms-input` give two rows, the states left to right in the order they came. At two devices, a row holds all its Laptop states, then all its Mobile ones.
  - `arrangeScreens` by page with `pages: [<an input story>]` puts the input row first.
  - The existing tests for ordinary pages pass unchanged.
  - Tidy keeps a component's stories in one row, in x order, even past `TIDY_ROW_WIDTH`.
  - `storySheet` makes one heading per component, its text the title cut to `MAX_HEADING_TEXT`, size `s`, its left edge at the row's first screen and clear of that screen's name; no heading overlaps a screen.
  - `storySheet` makes no heading for a component that already has a story on the board.
  - Running `arrangedBoard` over the result keeps each heading over its own row.
- [ ] **Step 2: Run** `npx vitest run src/shell/storySheet.test.ts src/shell/boardArrange.test.ts src/shell/tidyGrid.test.ts`. Expected: the new tests FAIL.
- [ ] **Step 3: Implement.**
  - In `cellsOf`, by page, a frame's row key is `componentKey(path) ?? pageKey(path)`. The existing count of screens sharing a cell then gives each state its column.
  - In `unitsOf`, a frame with no `sizeSet` uses its component key as its unit.
  - `storySheet` places frames as `newScreensAt` does, then lays them out with `arrangeWith`, passing the headings as `above` riders so rows leave room.
  - `addStories` adds frames and headings in one board change and calls `trackGrid` with `riding`, so the sheet closes up once the pages are measured.
- [ ] **Step 4: Run** the same command. Expected: PASS.
- [ ] **Step 5: Commit** `feat: lay a component's stories out in a row under its name`

### Task 4: Choose them from the Add menu

**Files:**
- Create: `src/shell/storyPicking.ts`, `useStories.ts`, `AddStoriesForm.tsx`; `fixtures/storybook/{serve.mjs,package.json}`; `e2e/stories.spec.ts`
- Modify: `src/shell/AddMenu.tsx`, `BoardArea.tsx`, `boardAdding.ts`, `playwright.config.ts`
- Test: `src/shell/storyPicking.test.ts`

**Interfaces:**
- Consumes: `parseStories`, `storyPath`, `StoryScreen`, `addStories`.
- Produces:

```ts
export interface StoryGroup { title: string; stories: Story[] }
export function storyGroups(stories: Story[], query?: string): StoryGroup[];
export function storyScreens(frames: FrameModel[], chosen: Story[], devices: string[]):
  { screens: StoryScreen[]; left: number }; // left: how many the board has no room for
```

- [ ] **Step 1: Write the failing tests.**
  - `storyGroups` keeps index order, and a query matches the title or a state's name, ignoring case. A title match keeps every state; a name match keeps only those states.
  - `storyScreens` names a screen `Button / Disabled` (the title's last part, then the state), 60 characters at most; leaves out a story already shown at that size; and with 48 screens on the board and 5 chosen gives 2 screens and `left: 3`.
- [ ] **Step 2: Run** `npx vitest run src/shell/storyPicking.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** the module, the hook and the form.
  - The hook fetches when the Add menu opens. *Component states…* is in the menu only once there are stories.
  - The form follows `AddPagesForm`: a filter field, a checkbox per component (mixed when some of its states are chosen) with its states under it, *on the board* notes, and sizes starting at Mobile alone.
  - With `left` above 0 it says *Room for N more. M won't be added.*
- [ ] **Step 4: Run** the unit test. Expected: PASS.
- [ ] **Step 5: Write the fixture.** `serve.mjs` on port 5230 answers `/index.json` (Forms/Button with Default, Disabled, one `!dev` and one that throws; Forms/Input with Default and Error; one docs entry), and `/iframe.html` with `#storybook-root`, Storybook's body classes, and a 200 error page for an unknown id. Its canvas uses 4710 to 4712. Check those four ports are still free first: some flows count up from a base port per worker.
- [ ] **Step 6: Write the flow** in `e2e/stories.spec.ts`:
  - choose both components and add them: five screens in two rows under two headings, and one undo takes them all off
  - *Tidy up* keeps the two rows
  - a colour changed on Default's button previews there
  - on the canvas at 4410, whose target isn't Storybook, the menu has no *Component states…*
- [ ] **Step 7: Run** `npx playwright test e2e/stories.spec.ts`. Expected: PASS.
- [ ] **Step 8: Commit** `feat: add a component's states to the board from its stories`

### Task 5: Claude can use them

**Files:**
- Create: `server/mcp/storyTools.ts`
- Modify: `server/mcp/boardTools.ts` (`add` in `registerAddTools`), `server/mcp/server.ts`, `server/canvas/mcpEndpoint.ts`, `server/mcp/resources.ts`, `server/mcp/instructions.ts`, `README.md`, `docs/index.html`
- Test: `server/mcp/storyTools.test.ts`, `server/mcp/sourceContext.test.ts`

**Interfaces:**
- Consumes: `storyReader`, `storyId`, `storyPath`.
- Produces: MCP tool `list_stories({ query? })` giving `[{ component, file?, states: [{ name, page }] }]`; `whyStoryMissing(page: string, stories: Story[]): string | null`; `story: { title, name, file?, component? }` in `canvas://edits/{id}/context`.

- [ ] **Step 1: Write the failing tests.**
  - `list_stories` groups by component, gives each `page` as `storyPath` does, and with no stories says the target isn't a Storybook.
  - `add_screen` for a story id not in the index is refused, naming the other states of its component if there are any. `allow_missing` still adds it. When the index is empty nothing is refused.
  - An edit on a story's page has `story` in its context, with relative files only. An edit on any other page has no `story` key.
- [ ] **Step 2: Run** `npx vitest run server/mcp`. Expected: the new tests FAIL.
- [ ] **Step 3: Implement.** Use a run's existing `whyNotKnown` check before anything new. In the guide for edits, say that a change belongs in the component's file, not its story, unless the story itself sets the value. Keep the instructions under `INSTRUCTIONS_LIMIT`.
- [ ] **Step 4: Run** `npx vitest run server/mcp server/docs.test.ts`. Expected: PASS. The docs test fails until both docs name the tool.
- [ ] **Step 5: Commit** `feat: let Claude list stories and name the one an edit is on`

### Task 6: Check a real Storybook, and write it down

**Files:**
- Create: `scripts/testStorybook.ts`
- Modify: `package.json` (`test:storybook`), `SPEC.md`, `CLAUDE.md`, `README.md`, `docs/index.html`, `docs/gaps.md`

- [ ] **Step 1: Write the check.** In a temporary folder it installs the current Storybook with React and Vite, and a second with Vue, starts each behind a built canvas on free ports, and checks: the list has the expected stories; a story connects and fits; a CSS change arrives by hot update; an edit marked applied after its source changed becomes verified; a throwing story leaves no snapshot. The two run at the same time. It stops only what it started. It needs the network, so it stays out of `npm test`, like `test:pack`.
- [ ] **Step 2: Run** `npm run test:storybook`. Expected: both pass. Record the versions in SPEC.md.
- [ ] **Step 3: Write the docs.** README: start Storybook, then `canvas --target http://localhost:6006`, with the shared-board limit above. SPEC.md: the slice under phase 7, and "partly done" in the phases table. `docs/gaps.md`: one target per canvas; a failing story's screen is cut off at 200 px; a hidden (`!dev`) story isn't offered; only a Storybook at the root of its address is found; an edit previews in its own story only (Show similar counts the rest).
- [ ] **Step 4: Run** lint, typecheck, unit tests and browser flows. Expected: all pass.
- [ ] **Step 5: Commit** `docs: stories as screens`

## Order

Task 1 first. Tasks 2 and 3 are independent of each other. Task 4 needs 3, Task 5 needs 1 only, Task 6 is last. Tasks 3 and 5 can run at once in worktrees, with no files in common.

## Later slices

1. Storybook beside the app on one board, on an origin of its own.
2. The contract in `.canvas/components/`, and states drafted before they're built.
3. *Build*, then runs side by side, then states ticked off by the canvas.
