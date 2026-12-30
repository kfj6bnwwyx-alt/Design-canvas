# Edit everywhere or only here: implementation plan

**Status: built.** As built, and apart from the plan: the edit's field is `componentReach` (the edit's context already had `component`); the preview's extra fields are `alsoAt`, `beside` and `elsewhere`; the board counts with a message of its own (`count-instances`) rather than the component page's; the other instances are read by `measure-at`.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [x]`) syntax for tracking. Run every executing agent on Sonnet.

**Goal:** A change to a component says how far it goes, and can be kept to the one selected.

**Architecture:** An element edit carries the component and the choice. The inspector shows the change on every instance from the same place in source. Claude is told where to write, and checking looks at the others too.

**Tech Stack:** The repo's own: TypeScript, React, Vitest, Playwright. No new dependency.

**Spec:** Step 3 of [plan-components.md](plan-components.md). Drawn in `canvas.pen`, frame 3.

## Global Constraints

- Needs step 1, and step 2’s instances and page.
- Work on a branch `edit-component` in a worktree of its own. No push, pull request or merge until asked.
- What a page or a file says is untrusted: names are cut to 100 characters and shown as text. Routes answer the canvas’s own page only (`fromOwnPage`), and never give an absolute path.
- Purple (`#b79cf5` on `#2f2a42`) marks components. Blue still means selected.
- *Every* is what Claude is told today, so it’s the default and nothing changes for someone who never touches the switch.
- The switch is there only when the component is certain.
- Exact words: `Every Button`, `Only this one`, `9 found on the board, 14 files`, `Every row of this list`, `Edit component`, `Changes every Button`, `Changes only where this one is used`.
- `npm run lint`, `npm run typecheck`, `npm test` and `npm run test:e2e` pass before the work is called done. Never run browser tests beside the unit suite.
- Commits end with `Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>`.

## Checked already

- Elements of one tag in source share one `data-canvas-source`, so the same place means the same part of every instance.
- The page doesn’t say where `<Button>` itself was written, only the host tags. The nearest element around it written in another file is the best hint of where it’s used.
- `set-style` finds one element by selector. Reaching the others needs a field of its own.
- `swapsOf` in `src/shared/directSwap.ts` decides for shell and server alike which edits can be written directly, so the refusal goes there.

## Review Focus

1. **Rows of one list** share the place they’re used: *Only this one* reads *Every row of this list*. (Task 1)
2. **The switch is changed after the edit was sent:** the row reads *Changed since sent*, as any other change. (Task 1)
3. **A variant overrides the property:** the others differ, the edit still verifies, and its row says how many. (Task 3)
4. **A preview taken off** goes from every instance, and an instance added while it’s on gets it. (Task 2)
5. **Undo** takes the switch and the values back one step at a time. (Task 1)

---

### Task 1: The choice on the edit

**Files:** Modify `src/shared/edit.ts`, `editParse.ts`, `directSwap.ts`, `src/shell/edits.ts`, `editSending.ts`, `editOperations.ts` and tests. Create `src/shell/editReach.ts`.

**Interfaces:**
- Produces:
```ts
export interface EditComponent { name: string; file: string; line: number; reach: 'every' | 'one'; usedIn?: string; inList?: true }
```
  on `ElementEdit.component` and `TrackedEdit.component`
- `setReach(edits, elementId, reach)`; `usedIn` is a source place, checked by `isSourcePlace`

- [x] **Step 1: Write the failing tests**
  - Parsed as untrusted: a bad `reach`, file or line drops the field and keeps the edit. An old saved edit without it still loads.
  - Changing the reach is a step of undo, and makes a sent edit *Changed since sent*. `mergeEdits` takes the reach of the side that changed it.
  - Two edits of the same element can’t have different reaches: the switch is the element’s.
  - A class swap with `reach: 'one'` is refused for a direct write, with a reason: it would change every Button.
- [x] **Step 2: See them fail.** Run: `npx vitest run src/shared src/shell server/direct`
- [x] **Step 3: Implement.** The refusal covers the server’s own check, not only the button.
- [x] **Step 4: See them pass**, with `npm run typecheck` and `npm run lint`.
- [x] **Step 5: Commit** `feat: an edit says how far it goes`

---

### Task 2: The switch and the preview

**Files:** Create `src/shell/ReachSwitch.tsx`. Modify `src/shell/ComponentLabel.tsx`, `ComponentPage.tsx`, `EditRow.tsx`, `editPreviews.ts`, `src/shared/protocol.ts`, `src/inspector/overrides.ts` and tests.

**Interfaces:**
- Produces: `set-style` and `reset` take `alsoAt?: string`, a source place: every element with exactly that mark is styled with it.

- [x] **Step 1: Write the failing tests**
  - A `radiogroup`, like the width switch. The first option says `9 found on the board, 14 files`. With no source marks it says only the files, and that the preview is on this one.
  - `alsoAt` styles every match, in open shadow roots too, and those added later. Taking it off restores each element’s own inline style. A place that isn’t one is ignored.
  - Every connected screen is sent it. A variant’s edit stays in the variant.
  - *Edit component* selects one on the board with *Every* chosen. With none there, it opens *Add pages* on the pages that use it.
  - The edit’s row says which was chosen.
- [x] **Step 2: See them fail.** Run: `npx vitest run src/inspector src/shell`
- [x] **Step 3: Implement.** Use one observer for new matches, only while there is such an edit. The live preview must still never touch the app’s state.
- [x] **Step 4: See them pass**, with `npm run typecheck` and `npm run lint`.
- [x] **Step 5: Commit** `feat: a component’s change shows on every one`

---

### Task 3: Claude writes it, and the canvas checks

**Files:** Modify `server/mcp/instructions.ts`, `resources.ts`, `editTools.ts`, `src/shell/verify.ts`, `useVerification.ts`, `verdict.ts`, `EditRow.tsx`, `e2e/components.spec.ts` and tests.

**Interfaces:**
- Produces: `OthersSay` (`{ note }` or `{ failed }`) from `lookAtOthers` in `src/shell/otherChecks.ts`; the counts stay inside it (`Outcome` has no `others`)

- [x] **Step 1: Write the failing tests**
  - The guide says: *every* changes the component’s file; *one* changes where it’s used, by a prop or variant it has, else a class passed in, else `mark_failed` with why. Never a copy of the component.
  - The selected element decides verified or failed, as now. Others that differ add *2 of 9 look different, perhaps a variant* and fail nothing.
  - With *one*, which is one use in the code, another instance that changed too fails the edit only where it is certainly another use; otherwise the row says so. Not in a list.
  - Browser: change every Button’s radius and see them all change before sending. Apply it to the fixture’s file, and see it verified. Then only one, applied where it’s used.
- [x] **Step 2: See them fail.** Run: `npx vitest run server/mcp src/shell/verify.test.ts src/shell/verdict.test.ts`
- [x] **Step 3: Implement.** Read the others before sending and again after, by the same place. Where the place’s line moved, count by the component’s new lines from a fresh index.
- [x] **Step 4: See them pass**, with `npm run typecheck` and `npm run lint`.
- [x] **Step 5: Commit** `feat: check a component’s change on every one`

---

### Task 4: The whole check and the documents

**Files:** `README.md`, `docs/index.html`, `SPEC.md`, `docs/gaps.md`, `CLAUDE.md`, the plan this belongs to, `scripts/publishDocs.test.ts`

- [x] **Step 1:** Say what it does in `README.md` and `docs/index.html`, how it works in `SPEC.md` and `CLAUDE.md`, and its limits in `docs/gaps.md`.
- [x] **Step 2:** Commit this file and its plan with the branch, listed in `scripts/publishDocs.test.ts`. Mark the step built in the plan.
- [x] **Step 3:** Run lint, types, unit tests, then the browser suite, one after another. All pass.
- [x] **Step 4:** Look at it in the running canvas beside its drawing.
- [x] **Step 5: Commit** `docs: edit everywhere or only here`

## Order

One task after another, with a review after each.
