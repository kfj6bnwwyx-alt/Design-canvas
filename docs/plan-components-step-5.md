# The component sheet: implementation plan

**Status: built, with what [the trial](plan-components-step-5-trial.md) found as requirements, below.** As built, and apart from the plan: `cellsOf` gives the cells and how many were left out, and a cell also has its component’s `id`, whether it stands for the component (`each`) and whether its props were all read (`unread`); a grid has the first variant’s values down and the states across and no third axis, so another variant, such as a size, is at its default or the value used most; the server, not the shell, chooses the cells of a request; one page has every sheet, told apart by `?show=`; and a project’s build must be shown to leave the page out, any doubt being a no.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. Run every executing agent on Sonnet.

**Goal:** The project’s real components can be laid out on one screen, all together or one in its variants and states.

**Architecture:** A pure module chooses the cells. With Storybook they are its stories. In a Vite app Claude writes one development-only page that draws them, and each cell says whether it showed.

**Tech Stack:** The repo's own: TypeScript, React, Vitest, Playwright. No new dependency.

**Spec:** Step 5 of [plan-components.md](plan-components.md). Drawn in `canvas.pen`, frame 11.

## Global Constraints

- Needs step 2. *Every Button* on a sheet needs step 3.
- Work on a branch `component-sheet` in a worktree of its own. No push, pull request or merge until asked.
- Project files are read as text, never run, within `sourceSearch.ts`’s budget and by its walk, so packages, builds, hidden folders and links are left out as they are there.
- What a page or a file says is untrusted: names are cut to 100 characters and shown as text. Routes answer the canvas’s own page only (`fromOwnPage`), and never give an absolute path.
- Purple (`#b79cf5` on `#2f2a42`) marks components. Blue still means selected.
- **Do Task 1 first, and stop for the person’s answer if fewer than half the components show.**
- The sheet must never reach a production build.
- Exact words: `Show on a sheet`, `Component sheet`, `Button sheet`, `7 of 8 show`, `A sheet needs Storybook in this project.`
- `npm run lint`, `npm run typecheck`, `npm test` and `npm run test:e2e` pass before the work is called done. Never run browser tests beside the unit suite.
- Commits end with `Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>`.

## Checked already

- `StorySheet` and `storySheet.ts` already place a component’s stories in a row under its name.
- Vite builds only the pages it’s told of, `index.html` by default, so another HTML file at the root is served in development and left out of a build. A project that lists every HTML file as an input would include it: Task 1 checks for that.
- Hover and focus need a real pointer or keyboard, so they aren’t columns.

## Required by the trial

1. **The sheet’s own files are left out wherever components are read** (the list, owners, uses), so a page that shows every component never makes them all read as what may be pages.
2. **The sheet doesn’t touch the app’s stored state.** Claude is told to use no provider that reads or writes storage or the network unless a component can’t draw without one, and that the page must write to no storage. A cell says when it needed a provider. What can’t be guaranteed is said in `README.md` and `docs/gaps.md`.
3. **What draws outside its cell gets room in it.** Where it still doesn’t show, the cell says *Doesn’t show here* and why, and isn’t counted as showing.
4. **Nothing takes the focus as the sheet opens.** The page takes it back and says which cell tried.
5. **A component whose props can’t all be read is marked** on its cell and drawn only with what is known. It’s never offered as all its variants.

## Review Focus

1. **One component throws:** its cell says why and the rest still show. (Task 3)
2. **A component draws over everything** (a dialog, a toast): it’s kept in its cell. (Task 3)
3. **A project builds every HTML file it has:** no sheet page is written, and the reason is said. (Tasks 1 and 3)
4. **Five variants by four states by three sizes** is cut to 40 cells, those really used first. (Task 2)
5. **The sheet file exists already and isn’t the canvas’s:** it’s left alone, and the person is told. (Task 3)

---

### Task 1: Try it on two real projects

**Files:** Create `scripts/trySheet.ts` and `docs/plan-components-step-5-trial.md`. No product code.

**Interfaces:**
- Produces: how many components show in each project, why the others don't, and a yes or no to the rest of this plan.

- [ ] **Step 1: Write the failing tests**
  - There’s no test here: this is a measurement. Work on copies in a temporary folder and never in the projects themselves.
  - Use two Vite React projects of different kinds, one with a router and data. Name neither in any file.
  - For each, write a sheet by hand as Task 3 would, open it, and count the cells that show, throw or are empty. Then build, and check the output holds nothing of the sheet.
- [ ] **Step 2: See them fail.** Run: `npx tsx scripts/trySheet.ts <copy>`
- [ ] **Step 3: Implement.** Write down the counts and the commonest reasons. Half or more showing: go on. Fewer: stop, and ask the person whether to keep the Storybook part alone.
- [ ] **Step 4: See them pass**, with `npm run typecheck` and `npm run lint`.
- [ ] **Step 5: Commit** `docs: how many components show on a sheet`

---

### Task 2: Which cells

**Files:** Create `src/shared/componentSheet.ts` and its test.

**Interfaces:**
- Produces:
```ts
export interface SheetCell { component: string; row: string | null; column: string; props: Record<string, string | true> }
export function cellsOf(detail: ComponentDetail): SheetCell[];
export function oneOfEach(list: ComponentDetail[]): SheetCell[];
export type SheetWay = 'stories' | 'page' | 'none';
```

- [ ] **Step 1: Write the failing tests**
  - Button: primary, ghost, danger by default, disabled, loading is nine cells. No states is one column, no variants one row.
  - The first variant prop makes the rows. A second is shown at its default.
  - Over 40, the used combinations come first, then the declared order, and the number left out is given.
  - `SheetWay` is `stories` for a Storybook target, `page` for a Vite app on this machine, else `none`.
- [ ] **Step 2: See them fail.** Run: `npx vitest run src/shared/componentSheet.test.ts`
- [ ] **Step 3: Implement.** Pure. Props are strings and `true` only.
- [ ] **Step 4: See them pass**, with `npm run typecheck` and `npm run lint`.
- [ ] **Step 5: Commit** `feat: choose a component sheet’s cells`

---

### Task 3: The page Claude writes, and what the canvas hears

**Files:** Create `server/claude/sheetPrompt.ts`, `src/inspector/sheetCells.ts` and tests. Modify `src/shared/claude.ts`, `server/claude/prompt.ts`, `src/shared/protocol.ts`, `fixtures/fake-claude.mjs`.

**Interfaces:**
- Consumes: Task 2.
- Produces:
  - `AskRequest.sheet?: { cells: SheetCell[]; title: string }`, parsed as untrusted
  - Files in `.canvas-sheet/`: `sheet.tsx`, `index.html` and one page for each component’s sheet (`Button.html`), each starting with a comment that names the canvas. (First built as `canvas-sheet.html` and `src/canvas-sheet.tsx` with `?show=Button`: a dynamic import or a glob over `src` shipped the script, and a run’s tools take no address with a query)
  - Each cell is `data-canvas-cell="Button/primary/disabled"`, with `data-canvas-cell-error` when it failed; `sheet-cells` `{ shown; failed: { cell; why }[] }` reports them

- [ ] **Step 1: Write the failing tests**
  - The prompt asks for an error boundary round each cell, `contain: paint` and a fixed-position box kept inside it, example content from a real use, and only the providers needed to show.
  - It says not to add the page to a build input, a route, or a link. Where the project’s build takes every HTML file, it says to write nothing and answer why.
  - A file of that name without the canvas’s comment is not written over.
  - The reasons are cut to 200 characters and shown as text.
- [ ] **Step 2: See them fail.** Run: `npx vitest run server/claude src/inspector/sheetCells.test.ts`
- [ ] **Step 3: Implement.** One page for all sheets, so a second *Show on a sheet* adds cells and doesn’t add files.
- [ ] **Step 4: See them pass**, with `npm run typecheck` and `npm run lint`.
- [ ] **Step 5: Commit** `feat: a development page that shows the components`

---

### Task 4: On the board

**Files:** Create `src/shell/useComponentSheet.ts` and tests. Modify `ComponentsView.tsx`, `ComponentPage.tsx`, `useStories.ts`, `e2e/components.spec.ts`, `e2e/stories.spec.ts`.

**Interfaces:**
- Consumes: Tasks 2 and 3; `storySheet.ts`; `useNewScreen.ts`.

- [ ] **Step 1: Write the failing tests**
  - With stories, the button places the component’s states as *Component states…* does. Otherwise it asks Claude, then adds the page as a screen named `Button sheet`.
  - Asked again with the page there already, it adds the screen and doesn’t run Claude.
  - Where there’s no way to show one, the button is off and its title says *A sheet needs Storybook in this project.*
  - A cell is picked, commented on and published as any element is. With *Every Button* on, all its cells change.
  - Browser: Button’s sheet on the components fixture shows nine cells, and one component that throws says why.
- [ ] **Step 2: See them fail.** Run: `npx vitest run src/shell`
- [ ] **Step 3: Implement.** A sheet screen is an ordinary one: nothing new is saved on the board.
- [ ] **Step 4: See them pass**, with `npm run typecheck` and `npm run lint`.
- [ ] **Step 5: Commit** `feat: show components on a sheet`

---

### Task 5: The whole check and the documents

**Files:** `README.md`, `docs/index.html`, `SPEC.md`, `docs/gaps.md`, `CLAUDE.md`, the plan this belongs to, `scripts/publishDocs.test.ts`

- [ ] **Step 1:** Say what it does in `README.md` and `docs/index.html`, how it works in `SPEC.md` and `CLAUDE.md`, and its limits in `docs/gaps.md`.
- [ ] **Step 2:** Commit this file and its plan with the branch, listed in `scripts/publishDocs.test.ts`. Mark the step built in the plan.
- [ ] **Step 3:** Run lint, types, unit tests, then the browser suite, one after another. All pass.
- [ ] **Step 4:** Look at it in the running canvas beside its drawing.
- [ ] **Step 5: Commit** `docs: the component sheet`

## Order

One task after another, with a review after each.
