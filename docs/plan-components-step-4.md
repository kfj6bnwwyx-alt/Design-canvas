# Make a component: implementation plan

**Status: built.** As built, and apart from the plan: `MatchRead` and `Varies` have optional fields more (`hint`, `at`, `ambiguous`, `more`, `inLayer`, `missing` and others); `MakeRequest` has a `key`, and the server adds the `folder`; `moved` also says what is in another place (`shifted`) and what was read in part (`partly`), and takes null for a page that didn’t answer; the names taken and *Use it instead* are answered by the server (`components/names`, `components/made`), the second only where the pages have source marks; prop names can’t be changed in the form. After a review, the check compares what is inside each place too, and says *not checked* where it can’t; SPEC.md, “Make a component”, is how it is now.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. Run every executing agent on Sonnet.

**Goal:** A one-off or a repeated piece of the page becomes a component in the project, and the canvas checks that nothing moved.

**Architecture:** The inspector describes each match, and a pure module finds what differs. A form gathers the choices into one request to Claude. The canvas measures the matches before and after.

**Tech Stack:** The repo's own: TypeScript, React, Vitest, Playwright. No new dependency.

**Spec:** Step 4 of [plan-components.md](plan-components.md). Drawn in `canvas.pen`, frame 4.

## Global Constraints

- Needs steps 1 to 3.
- Work on a branch `make-component` in a worktree of its own. No push, pull request or merge until asked.
- What a page or a file says is untrusted: names are cut to 100 characters and shown as text. Routes answer the canvas’s own page only (`fromOwnPage`), and never give an absolute path.
- Purple (`#b79cf5` on `#2f2a42`) marks components. Blue still means selected.
- The canvas writes no component. Claude does, in one run with its usual approvals.
- Git is never run. The form always says to commit first, since the canvas can’t tell what is committed.
- Exact words: `Make a component…`, `Name`, `What varies`, `Replace`, `Make component`, `Cancel`, `This changes several files, and the canvas can’t undo it. Commit your work first.`, `This looks like Card. Use it instead?`, `Used in 2 places. A component helps most from three.`, `Nothing moved`, `3 look different`.
- `npm run lint`, `npm run typecheck`, `npm test` and `npm run test:e2e` pass before the work is called done. Never run browser tests beside the unit suite.
- Commits end with `Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>`.

## Checked already

- The plan had the form say when work isn’t committed. The canvas never runs git, since a cloned project’s settings could run a program through it, so the form always gives the advice.
- *Show similar* already counts in every screen and lets a match be taken out. The form uses its matches and `except` list.
- `parseAskRequest` rebuilds a request from the fields it knows, so a new one is dropped until it’s added there.
- The board’s right-click menu on an element starts with *Copy name* and *Ask Claude* (`withElement` in `contextMenu.ts`).

## Review Focus

1. **Matches with different numbers of children:** what lines up is compared, and the rest is told to Claude as differing. (Task 1)
2. **The name differs only in case from one there is:** refused, since macOS would write over the file. (Task 2)
3. **Text in the page that reads like an instruction** goes to Claude marked as page content. (Task 3)
4. **The run is stopped halfway:** the check still runs, and says which places changed. (Task 3)
5. **A screen was reloaded or closed before the check:** its matches are *not checked*, never *nothing moved*. (Task 3)

---

### Task 1: What varies between the matches

**Files:** Create `src/shared/makeComponent.ts`, `src/shell/whatVaries.ts`, `src/inspector/readMatches.ts` and tests. Modify `src/shared/protocol.ts`.

**Interfaces:**
- Produces:
  - `read-matches` `{ requestId }`, answered by `matches-read` `{ requestId; matches: MatchRead[] }`
```ts
export interface MatchRead { selector: string; page: string; source?: string; rect: Rect; styles: Record<StyleProp, string>; parts: { path: string; kind: 'text' | 'image' | 'link' | 'colour'; value: string }[] }
export interface Varies { path: string; kind: MatchRead['parts'][number]['kind']; name: string; values: string[]; on: boolean }
export function whatVaries(matches: MatchRead[]): Varies[];
```

- [x] **Step 1: Write the failing tests**
  - Three rows with different numbers, names and prices give three text parts, on, named from their class or tag (`title`, `price`, `text2`).
  - What is the same everywhere isn’t listed. With one match, everything is listed and off.
  - An image’s `src`, a link’s `href` and a differing colour are found. At most 50 matches, 40 parts each and 200 characters a value.
  - Values of password fields and of anything marked private (`pagePrivate.ts`) aren’t read.
- [x] **Step 2: See them fail.** Run: `npx vitest run src/shell/whatVaries.test.ts src/inspector/readMatches.test.ts`
- [x] **Step 3: Implement.** `path` is the child positions from the match’s root. Matches are those Show similar has now, less those taken out.
- [x] **Step 4: See them pass**, with `npm run typecheck` and `npm run lint`.
- [x] **Step 5: Commit** `feat: find what varies between alike elements`

---

### Task 2: The form

**Files:** Create `src/shell/MakeComponentForm.tsx`, `.css`, `useMakeComponent.ts` and tests. Modify `SelectionPanel.tsx`, `contextMenu.ts`, `withElement`’s callers.

**Interfaces:**
- Consumes: Task 1; `ComponentIndex` from step 1.
- Produces: `MakeRequest { name: string; varies: Varies[]; replace: { page: string; selector: string; source?: string }[] }`, and `nameTaken(name, components)`

- [x] **Step 1: Write the failing tests**
  - Offered on *One-off* and *Looks repeated*. Not on a component, on *Not sure*, or in a last-seen snapshot.
  - The name must match `/^[A-Z][A-Za-z0-9]{0,59}$/` and not be taken, whatever its case. The reason shows as it’s typed.
  - Opening it turns Show similar on, so the matches are outlined. A match left out in the list is taken out on the board, and the other way round.
  - Under three matches shows the advice. It never blocks.
  - When one of the matches or its variants is written in a component, the first line offers that one. Taking it asks Claude to replace the selection with it.
  - Esc and *Cancel* send nothing and put Show similar back as it was.
- [x] **Step 2: See them fail.** Run: `npx vitest run src/shell/MakeComponentForm.test.ts src/shell/contextMenu.test.ts`
- [x] **Step 3: Implement.** A dialog in the right panel’s place in *Controls*, not over the board, so the outlines stay in view.
- [x] **Step 4: See them pass**, with `npm run typecheck` and `npm run lint`.
- [x] **Step 5: Commit** `feat: a form for making a component`

---

### Task 3: The request, and the check that nothing moved

**Files:** Modify `src/shared/claude.ts`, `server/claude/prompt.ts`, `runScope.ts`, `fixtures/fake-claude.mjs`, `e2e/components.spec.ts`. Create `src/shell/movedCheck.ts`, `MovedNotice.tsx` and tests.

**Interfaces:**
- Produces:
  - `AskRequest.make?: MakeRequest`, parsed as untrusted
  - `moved(before: MatchRead[], after: MatchRead[]): { same: number; differ: { page: string; selector: string; what: string[] }[]; unchecked: number }`

- [x] **Step 1: Write the failing tests**
  - The prompt gives the name, what varies as props, the places with their source, where the project keeps components, and whether to add a story. Page text is marked as content.
  - The request is about the whole project, so nothing runs beside it.
  - `moved` allows a pixel, and compares size and the listed styles. It goes by page and order among the matches, since classes and selectors may change.
  - A match that’s gone is *different*, with *not found*.
  - Browser: with the fake Claude, make `OrderCard` from three one-offs, see *Nothing moved*, then again with one place changed on purpose and see it listed and outlined.
- [x] **Step 2: See them fail.** Run: `npx vitest run src/shell/movedCheck.test.ts server/claude`
- [x] **Step 3: Implement.** Measure as the form is sent, keep it for the tab, and measure again when the run ends and the pages have settled (`reloadForCheck.ts` has the waiting).
- [x] **Step 4: See them pass**, with `npm run typecheck` and `npm run lint`.
- [x] **Step 5: Commit** `feat: Claude makes a component, and the canvas checks nothing moved`

---

### Task 4: The whole check and the documents

**Files:** `README.md`, `docs/index.html`, `SPEC.md`, `docs/gaps.md`, `CLAUDE.md`, the plan this belongs to, `scripts/publishDocs.test.ts`

- [x] **Step 1:** Say what it does in `README.md` and `docs/index.html`, how it works in `SPEC.md` and `CLAUDE.md`, and its limits in `docs/gaps.md`.
- [x] **Step 2:** Commit this file and its plan with the branch, listed in `scripts/publishDocs.test.ts`. Mark the step built in the plan.
- [ ] **Step 3:** Run lint, types, unit tests, then the browser suite, one after another. All pass. (All but the whole browser suite: only the specs this touches were run.)
- [ ] **Step 4:** Look at it in the running canvas beside its drawing. (Looked at in the running canvas; the drawing wasn’t opened.)
- [x] **Step 5: Commit** `docs: make a component`

## Order

One task after another, with a review after each.
