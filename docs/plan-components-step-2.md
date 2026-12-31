# The Components view: implementation plan

**Status: built.** Where it differs: the routes are `POST components/list`, `components/one` and `components/slots`; `slotsOf` runs on the server, which has the index; the inspector answers a page with no source marks with `marked: false` instead of saying nothing; *Go to one* waits for a resting screen before it asks; an empty slot reads *Nothing shown*; and a component whose root is another component says it can't be counted.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. Run every executing agent on Sonnet.

**Goal:** Every component in the project is listed, each with a page saying what it’s made of, what’s really used and where.

**Architecture:** The server’s index gains props and used values, read as text. The right panel gains a view with a list and a page. The inspector counts and outlines instances by their source mark.

**Tech Stack:** The repo's own: TypeScript, React, Vitest, Playwright. No new dependency.

**Spec:** Step 2 of [plan-components.md](plan-components.md). Drawn in `canvas.pen`, frames 2 and 10.

## Global Constraints

- Needs step 1.
- Work on a branch `components-view` in a worktree of its own. No push, pull request or merge until asked.
- Project files are read as text, never run, within `sourceSearch.ts`’s budget and by its walk, so packages, builds, hidden folders and links are left out as they are there.
- What a page or a file says is untrusted: names are cut to 100 characters and shown as text. Routes answer the canvas’s own page only (`fromOwnPage`), and never give an absolute path.
- Purple (`#b79cf5` on `#2f2a42`) marks components. Blue still means selected.
- What can’t be read says *See the file*. Never a guess.
- No component’s list, page or parts are saved or part of undo.
- Exact words: `Components`, `Search`, `On the board`, `Outline them`, `Go to one`, `Variants`, `States`, `Content`, `Slots`, `Tokens`, `Other props`, `Used in`, `See the file`, `Change…`, `Add…`, `Empty`, `Ask Claude to describe it`, `Many slots. It may be easier as two components.`
- `npm run lint`, `npm run typecheck`, `npm test` and `npm run test:e2e` pass before the work is called done. Never run browser tests beside the unit suite.
- Commits end with `Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>`.

## Checked already

- The right panel’s views are pure in `src/shell/panels.ts` (`RightTab`, `RightView`) and its tabs in `RightTabs.tsx`. Comments is an icon tab already, so a second fits the pattern.
- In the drawing the five tabs fit 240 px only with 8 px between them, and overflow at 10.
- `readTag` in `server/detect/routeJsx.ts` skips strings and braces properly. Used values can be read the same way for any tag name.
- `docTools.ts` and `storyTools.ts` show how a listing tool answers. `server/docs.test.ts` fails if a new tool isn’t in the README and `docs/index.html`.

## Review Focus

1. **A prop’s type comes from another file or `ComponentProps<'button'>`:** what can be read is shown, then *See the file*. (Task 1)
2. **A Card inside a Card** counts as two, and a Card whose root is another component as one. (Task 3)
3. **A value worked out in code** counts as *set in code*, not as its text. (Task 1)
4. **A component’s file is deleted while its page is open:** back to the list with a line saying so. (Task 2)
5. **A panel at its narrowest** still shows every tab and the close button, with 99+ comments. (Task 2)

---

### Task 1: Props, parts and used values

**Files:** Create `server/components/propsOf.ts`, `usesOf.ts`, `partsOf.ts`, `server/detect/jsxTag.ts` (lifted from `routeJsx.ts`) and tests. Modify `src/shared/components.ts`.

**Interfaces:**
- Produces:
```ts
export type PartKind = 'variant' | 'state' | 'content' | 'slot' | 'other';
export interface Part { name: string; kind: PartKind; values?: string[]; fallback?: string; used: { value: string; count: number }[]; inCode: number; unset: number }
export interface ComponentDetail extends ComponentInfo { about: string | null; parts: Part[]; unread: boolean; tokens: string[]; usedIn: { file: string; count: number; route?: string }[] }
export function detailOf(root: string, index: ComponentIndex, id: string): Promise<ComponentDetail | null>;
```

- [x] **Step 1: Write the failing tests**
  - Read: a destructured first argument, a type or interface in the same file, `&` between two of those, `cva` variants with their defaults, Vue’s `defineProps`, Svelte’s `export let` and `$props()`, Astro’s `Props`.
  - `'a' | 'b'` is a variant; `boolean` a state; `string` and `number` content; `ReactNode`, `ReactElement`, `children` and a `<slot>` a slot; a function or an object other.
  - A type from another file sets `unread`, and the props that were read stay. An `onClick` is under *Other props*.
  - Used values: `size="md"`, `size={'md'}`, `disabled` alone, `label={name}` as in code, a spread as in code for every prop. What is put between the tags is `children`: a component’s name, or text.
  - `about` is the comment straight above the component, with no `*`, `@param` or licence text, 300 characters at most.
  - `routeJsx.ts`’s own tests pass unchanged after the lift.
- [x] **Step 2: See them fail.** Run: `npx vitest run server/components server/detect`
- [x] **Step 3: Implement.** `GET components` answers the list and `GET components/one?id=` the detail, both for the own page only. An `id` is looked up in the index and never used as a path.
- [x] **Step 4: See them pass**, with `npm run typecheck` and `npm run lint`.
- [x] **Step 5: Commit** `feat: read what a component is made of`

---

### Task 2: The list and the page

**Files:** Create `src/shell/ComponentsView.tsx`, `ComponentPage.tsx`, `Components.css`, `useComponents.ts`, `componentsList.ts` and tests. Modify `src/shell/panels.ts`, `RightTabs.tsx`, `PanelViews.tsx`, `ComponentLabel.tsx`, `icons.tsx`, `names.ts`.

**Interfaces:**
- Consumes: Task 1.
- Produces:
  - `RightTab` gains `'components'`, an icon tab between Controls and Comments
  - `ComponentsApi`: `list`, `query`, `open: ComponentDetail | null`, `show(id)`, `back()`, `loading`
  - `componentsList(list, query)`: by uses then name, matched on name and file

- [x] **Step 1: Write the failing tests**
  - Tab, arrows and `aria` as for the other tabs. A pick on the board still turns the panel to *Controls*. The tab isn’t there for a canvas with no project code.
  - The list says `14 files`, `1 file` or `No uses found`. An incomplete read says so in one line. None found says that.
  - The page shows only the parts there are, in the plan’s order. Over four slots shows the advice. A state is `on or off`.
  - *Copy name* gives `Button · src/ui/Button.tsx`. A file that is a page on the board goes to its screen; any other is text.
  - The label opens the component’s page. Back goes to the list where it was, with its search.
  - It reads again when the code changes, and keeps the place.
- [x] **Step 2: See them fail.** Run: `npx vitest run src/shell`
- [x] **Step 3: Implement.** A token’s row goes to it in the Tokens list. *Ask Claude to describe it* is an ordinary request with a fixed prompt.
- [x] **Step 4: See them pass**, with `npm run typecheck` and `npm run lint`.
- [x] **Step 5: Commit** `feat: a view of the project’s components`

---

### Task 3: Instances on the board

**Files:** Create `src/shared/instances.ts`, `src/inspector/instances.ts`, `src/shell/useInstances.ts` and tests. Modify `src/shared/protocol.ts`, `src/inspector/overlay.ts`, `ComponentPage.tsx`.

**Interfaces:**
- Produces:
  - `show-instances` `{ ask: { requestId; file; from; to; users: string[]; outline: boolean } | null }`, answered by `instances-found` `{ requestId; count; capped }`
  - `go-to-instance` `{ requestId }`: selects the first shown one and brings it into view
- An element is an instance when it's written in the component's lines, and going up from it no other such element is met before one written in a file that uses the component. Siblings that qualify under one parent are one.

- [x] **Step 1: Write the failing tests**
  - A button counts one. A Card in a Card two. A Card whose root is a Panel, with a heading and text of its own, one. Two roots side by side, one.
  - At most `MAX_MATCHES`, then `capped`. Open shadow roots are looked in. A change in the page counts again, as Show similar does.
  - No answer from a page with no source marks: the page of the component says `The canvas can’t count these here`, and *Outline them* turns on Show similar when one is selected.
  - None of these messages is in `viewMessages.ts`’s `READING`. A malformed ask is ignored.
- [x] **Step 2: See them fail.** Run: `npx vitest run src/inspector src/shell/useInstances.test.ts`
- [x] **Step 3: Implement.** The outline is the similar marks’, in purple and with no ×. Wake resting screens through `wakeToTell`, two at a time.
- [x] **Step 4: See them pass**, with `npm run typecheck` and `npm run lint`.
- [x] **Step 5: Commit** `feat: count and outline a component’s instances`

---

### Task 4: Slots of a selected one, and Claude’s tool

**Files:** Create `src/shell/SlotRows.tsx`, `server/mcp/componentTools.ts` and tests. Modify `SelectionPanel.tsx`, `server/mcp/server.ts`, `instructions.ts`, `e2e/components.spec.ts`.

**Interfaces:**
- Produces:
  - `list_components` `{ query? }`: name, file, uses, parts; 50 at most, with a note when there are more
  - `slotsOf(detail, instance)`: each slot with a component's name, `text`, or `Empty`, or nothing where it can't be told

- [x] **Step 1: Write the failing tests**
  - *Controls* shows slots only for a certain component that has some. What is in one is told from source marks: an element in the instance written in a using file, by the component whose lines hold it.
  - Which slot it is in can be told only when the component has one. With several, the rows say what the code usually puts there and not what this one has.
  - *Change…* and *Add…* open the ask box on the element with a sentence begun, and send nothing.
  - `list_components` works with no board open. Browser: open the tab, search, open Button, outline, go to one, then see Card’s slot holding a Button.
- [x] **Step 2: See them fail.** Run: `npx vitest run server/mcp src/shell server/docs.test.ts`
- [x] **Step 3: Implement.** Names from the project’s code go to Claude as data, as `storyTools.ts` gives them.
- [x] **Step 4: See them pass**, with `npm run typecheck` and `npm run lint`.
- [x] **Step 5: Commit** `feat: slots in Controls, and list_components`

---

### Task 5: The whole check and the documents

**Files:** `README.md`, `docs/index.html`, `SPEC.md`, `docs/gaps.md`, `CLAUDE.md`, the plan this belongs to, `scripts/publishDocs.test.ts`

- [x] **Step 1:** Say what it does in `README.md` and `docs/index.html`, how it works in `SPEC.md` and `CLAUDE.md`, and its limits in `docs/gaps.md`.
- [x] **Step 2:** Commit this file and its plan with the branch, listed in `scripts/publishDocs.test.ts`. Mark the step built in the plan.
- [x] **Step 3:** Run lint, types, unit tests, then the browser suite, one after another. All pass.
- [x] **Step 4:** Look at it in the running canvas beside its drawing.
- [x] **Step 5: Commit** `docs: the components view`

## Order

One task after another, with a review after each.
