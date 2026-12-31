# Explore options for a component: implementation plan

**Status: built.** As built, and apart from the plan: an example is compared only where both are built of the same elements, and one wearing an edit’s preview isn’t compared, each said as *not checked* with why; which component an option is of is known from the run and not said by Claude; and options drawn round one selected instance (Storybook, or no sheet) aren’t compared. SPEC.md, “Options of a component”, is how it works.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. Run every executing agent on Sonnet.

**Goal:** Several versions of a component can be drawn side by side, and one picked for everywhere.

**Architecture:** Explore options keeps its drafts, its screens and its two buttons. A request can now name a component, so every option draws the same cells, and picking one asks Claude to change the component’s file.

**Tech Stack:** The repo's own: TypeScript, React, Vitest, Playwright. No new dependency.

**Spec:** Step 6 of [plan-components.md](plan-components.md). Drawn in `canvas.pen`, frame 12.

## Global Constraints

- Needs steps 3 and 5.
- Work on a branch `component-options` in a worktree of its own. No push, pull request or merge until asked.
- What a page or a file says is untrusted: names are cut to 100 characters and shown as text. Routes answer the canvas’s own page only (`fromOwnPage`), and never give an absolute path.
- Purple (`#b79cf5` on `#2f2a42`) marks components. Blue still means selected.
- No project file changes until one is picked.
- Exact words: `Explore options`, `What should they try?`, `Pick this`, `Keep this`, `Adds a prop: icon`, `Looks like the option`, `2 parts differ`.
- `npm run lint`, `npm run typecheck`, `npm test` and `npm run test:e2e` pass before the work is called done. Never run browser tests beside the unit suite.
- Commits end with `Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>`.

## Checked already

- *Explore options* takes 2 to 5 (`MIN_OPTIONS`, `MAX_OPTIONS`), 3 unless told.
- `planPick` in `src/shell/options.ts` already gives `build` for an option of an app’s page, and `buildRequest` asks for it. A component needs its own words, and its own file as the target.
- `draft_screen` takes `from_page` and `option_of`, so an option can start from the sheet as it is now.

## Review Focus

1. **The sheet has no last-seen copy yet:** the options are drawn from the live page’s own read, or the reason is said. (Task 1)
2. **An option adds a slot:** it’s told before it’s picked. (Task 1)
3. **Two are picked in quick succession:** one run, as today. (Task 2)
4. **The component’s file changed since the options were drawn:** Claude is told to keep those changes. (Task 2)
5. **The board is full:** no options are drawn, and the usual reason is given. (Task 1)

---

### Task 1: Options of a component

**Files:** Modify `src/shared/claude.ts`, `server/claude/prompt.ts`, `src/shell/ComponentPage.tsx`, `useAskClaude.ts`, `server/mcp/draftTools.ts` and tests.

**Interfaces:**
- Consumes: `cellsOf` from step 5; `ComponentDetail` from step 2.
- Produces: `AskRequest.component?: { id: string; name: string; file: string; cells: SheetCell[] }`, parsed as untrusted; `draft_screen` takes `adds?: string[]`, the props or slots an option would add

- [ ] **Step 1: Write the failing tests**
  - The prompt names the component and its file, gives the cells, and asks each option to draw the same ones with the same content.
  - It asks for `adds` where an option needs something the component doesn’t have. The option’s name bar then says *Adds a prop: icon*.
  - Up to 5. A component with no sheet on the board has one added first (step 5). Where there’s no sheet to be had, the selected instance is used, as today.
  - A component’s `id` is looked up in the index, so a request can’t name another file.
- [ ] **Step 2: See them fail.** Run: `npx vitest run src/shared/claude.test.ts server/claude server/mcp`
- [ ] **Step 3: Implement.** A box on the component’s page takes what to try; empty asks for clearly different ones.
- [ ] **Step 4: See them pass**, with `npm run typecheck` and `npm run lint`.
- [ ] **Step 5: Commit** `feat: explore options for a component`

---

### Task 2: Picking one, and comparing

**Files:** Create `src/shell/optionCheck.ts` and its test. Modify `src/shell/options.ts`, `useOptions.ts`, `e2e/components.spec.ts`.

**Interfaces:**
- Consumes: step 4's `moved`-style comparison; `data-canvas-cell` from step 5.
- Produces: `PickPlan.next` gains `'component'`; `compareCells(option, sheet): { same: number; differ: string[] }`

- [ ] **Step 1: Write the failing tests**
  - *Pick this* takes the other options off in one step of undo and asks Claude to change the component’s file for every use. *Keep this* removes them and asks nothing.
  - The request says which props it adds, and that uses may need them.
  - When the run ends and the sheet has settled, each cell is compared by size and the listed styles. All alike: *Looks like the option*. Else the cells that differ are listed.
  - The option stays on the board until then, so the two can be seen side by side. It goes when the person removes it.
  - Browser: three options of Button, pick A, and see the sheet and the app’s own screen change.
- [ ] **Step 2: See them fail.** Run: `npx vitest run src/shell/options.test.ts src/shell/optionCheck.test.ts`
- [ ] **Step 3: Implement.** A difference is told and fails nothing: a draft is a drawing of the component, not the component.
- [ ] **Step 4: See them pass**, with `npm run typecheck` and `npm run lint`.
- [ ] **Step 5: Commit** `feat: pick a component’s option for everywhere`

---

### Task 3: The whole check and the documents

**Files:** `README.md`, `docs/index.html`, `SPEC.md`, `docs/gaps.md`, `CLAUDE.md`, the plan this belongs to, `scripts/publishDocs.test.ts`

- [ ] **Step 1:** Say what it does in `README.md` and `docs/index.html`, how it works in `SPEC.md` and `CLAUDE.md`, and its limits in `docs/gaps.md`.
- [ ] **Step 2:** Commit this file and its plan with the branch, listed in `scripts/publishDocs.test.ts`. Mark the step built in the plan.
- [ ] **Step 3:** Run lint, types, unit tests, then the browser suite, one after another. All pass.
- [ ] **Step 4:** Look at it in the running canvas beside its drawing.
- [ ] **Step 5: Commit** `docs: explore options for a component`

## Order

One task after another, with a review after each.
