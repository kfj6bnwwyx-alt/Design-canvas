# The component label: implementation plan

**Status: built.**

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. Run every executing agent on Sonnet.

**Goal:** With an element selected, Controls says whether it’s a component, a one-off, or something the canvas can’t tell.

**Architecture:** The server reads which file has which component and who uses it, as text. For a selected element it answers where it’s written, from the page’s source mark or a certain class search. The shell turns that and the count of similar ones into one label.

**Tech Stack:** The repo's own: TypeScript, React, Vitest, Playwright. No new dependency.

**Spec:** Step 1 of [plan-components.md](plan-components.md). Drawn in `canvas.pen`, frame 1.

## Global Constraints

- Can start any time.
- Work on a branch `component-label` in a worktree of its own. No push, pull request or merge until asked.
- Project files are read as text, never run, within `sourceSearch.ts`’s budget and by its walk, so packages, builds, hidden folders and links are left out as they are there.
- What a page or a file says is untrusted: names are cut to 100 characters and shown as text. Routes answer the canvas’s own page only (`fromOwnPage`), and never give an absolute path.
- Purple (`#b79cf5` on `#2f2a42`) marks components. Blue still means selected.
- Anything not certain is *Not sure*. A name that merely matches is never enough.
- No label with no project folder, under `--review`, or for a target on another machine without `--source-here`.
- Exact words: `Component: Card`, `Used in 6 files`, `Used in 1 file`, `No uses found`, `Looks repeated`, `5 alike`, `One-off`, `Not sure`.
- `npm run lint`, `npm run typecheck`, `npm test` and `npm run test:e2e` pass before the work is called done. Never run browser tests beside the unit suite.
- Commits end with `Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>`.

## Checked already

- `importAliases(root)` gives an aliased import’s possible files. It doesn’t try extensions or `index` files: that is this step’s.
- `routeReport` gives addresses, not files, so it can’t say which file is a page. `routeFiles` in `server/detect/routes.ts` has the files and isn’t exported.
- `readTag` in `routeJsx.ts` reads attributes safely but only for `<Route>`. Step 2 needs it for any tag, so it’s lifted out there and not here.
- `searchSource` gives `sole` only for one place, and `incomplete` when something may have been missed. Certain means `sole` with a `file`, and `incomplete` null.
- `ElementSnapshot.source` is where the tag itself is written. `sourceWithin` is only the nearest one around it, so it isn’t proof.
- Earlier tries: about a second for each of 15 project folders, and 202 of 203 exported React components readable by name.

## Review Focus

1. **Text a page passes into a card** is written in the page: *One-off*, though the card isn’t. (Task 3)
2. **A file with two components:** the one whose lines hold the element. A line in neither is *Not sure*. (Task 1)
3. **`export * from` in a circle** ends, and a component passed on by two index files counts each using file once. (Task 2)
4. **A component in an installed package:** *Not sure*, never *One-off*. (Task 3)
5. **The code changed after the index was read:** the next answer is from the new code. (Task 3)

---

### Task 1: Components and imports in one file

**Files:** Create `src/shared/components.ts`, `server/components/exportsOf.ts`, `server/components/importsOf.ts` and tests.

**Interfaces:**
- Produces:
```ts
export interface FoundComponent { name: string; line: number; end: number; isDefault: boolean }
export function componentsIn(file: string, text: string): FoundComponent[];
export interface ImportLine { from: string; names: { imported: string; local: string }[]; passesOn: boolean }
export function importsIn(text: string): ImportLine[];
```
- `imported` is `default`, `*` or the name.

- [x] **Step 1: Write the failing tests**
  - Found: `export function Card`, `export const Card = (…) =>`, `forwardRef(…)` and `memo(…)` around either, `export default function Card`, `function Card` with a later `export { Card }` or `export default Card`.
  - Not found: a lower-case name, `useCard`, a constant that isn’t a function (`export const SIZES = …`), a type, and anything inside a comment or a string.
  - `.vue`, `.svelte` and `.astro` give one, named for the file, over all its lines. A `.component.ts` gives its class.
  - An unnamed default export takes its file’s name, or its folder’s for `index`.
  - Two components in one file each have their own `line` and `end`.
  - Imports: named, renamed, default, namespace, both at once, over several lines, `import type` left out, `import('./Page')`, `export { A } from`, `export * from`.
- [x] **Step 2: See them fail.** Run: `npx vitest run server/components`
- [x] **Step 3: Implement.** Step over strings, comments and brackets with `stringAt` and `unitEnd` from `server/detect/jsLiteral.ts`. No parser is added.
- [x] **Step 4: See them pass**, with `npm run typecheck` and `npm run lint`.
- [x] **Step 5: Commit** `feat: read components and imports as text`

---

### Task 2: The index: who uses what, and which files are pages

**Files:** Create `server/components/resolveImport.ts`, `componentIndex.ts`, `pageFiles.ts` and tests. Modify `server/detect/routes.ts` to export what gives a route’s file.

**Interfaces:**
- Consumes: Task 1; `listSource`, `readAll`, `importAliases`.
- Produced, as first built. What there is now is `readProject` in `server/components/projectRead.ts`, with every component and the module graph, and the shapes in `src/shared/components.ts`:
```ts
export interface ComponentInfo { id: string; name: string; file: string; line: number; end: number; page: boolean; uses: string[] }
export interface ComponentIndex { components: ComponentInfo[]; pages: string[]; complete: boolean }
export function componentIndex(root: string): Promise<ComponentIndex>;
```
- `id` is `src/ui/Button.tsx#Button`. `uses` is the files that import it, each once, never its own. At most 500 components, those most used first.

- [x] **Step 1: Write the failing tests**
  - `./Button` finds `Button.tsx`, then `.ts`, `.jsx`, `.js`, `.vue`, `.svelte`, `.astro`, then `Button/index.*`. A `.js` import finds the `.tsx` it’s written for.
  - An alias from a tsconfig, a rename, a default import under another name, and one through two `index` files all count for the right component.
  - `import * as UI` counts for those written `<UI.Button`. A test or a story isn’t a use.
  - A circle of `export *` ends. A package’s name resolves to nothing.
  - Pages: a route file; the file of a component named in a `<Route element>`, `Component:` or `component:`, lazily loaded or not; and the entry an `index.html` loads, with the one component it renders when there’s only one. Those have `page: true`.
  - Out of budget: `complete` is false and what was read stands.
- [x] **Step 2: See them fail.** Run: `npx vitest run server/components server/detect/routes.test.ts`
- [x] **Step 3: Implement.** Read each file once and keep only what Task 1 gives, not its text.
- [x] **Step 4: See them pass**, with `npm run typecheck` and `npm run lint`.
- [x] **Step 5: Commit** `feat: index the project’s components and their uses`

---

### Task 3: Where a selected element is written

**Files:** Create `server/components/ownerOf.ts`, `server/routes/components.ts` and tests. Modify `server/routes.ts`, `server/canvas.ts`, `src/shared/context.ts`, `server/mcp/resources.ts`.

**Interfaces:**
- Produces:
```ts
export type Owner =
  | { kind: 'component'; id: string; name: string; file: string; line: number; uses: number }
  | { kind: 'page'; file: string; line: number }
  | { kind: 'unknown'; why: 'noSource' | 'several' | 'incomplete' | 'notFound' };
export function ownerOf(root: string, index: ComponentIndex, el: ElementAsked): Promise<Owner>;
```
- `POST components/owner` takes `{ classes, html, text, source }` and answers an `Owner`.
- `canvas://edits/{id}/context` gives `component` when the owner is certain. Today's guess by name stays as `components`, with `guessed: true`.

- [x] **Step 1: Write the failing tests**
  - A `source` in a component’s lines gives that component. In a page file’s, the page. In a file the index doesn’t know, or on a line in no component, unknown.
  - With no `source`, a certain class search gives the same. Two places, or an incomplete search, is unknown with its `why`. An element with no classes is `noSource`.
  - A `source` that isn’t a place (`isSourcePlace`), or names a file outside the project, is as if there were none.
  - The index is kept until the project’s code changes (`tellOfCode`), and one read serves questions asked together.
  - Another origin gets 403. No answer holds an absolute path.
- [x] **Step 2: See them fail.** Run: `npx vitest run server/components server/mcp server/origins.test.ts`
- [x] **Step 3: Implement.** `ownerOf` never uses `sourceWithin`. Add the route to `server/origins.test.ts` and `hostileClone.test.ts`, as the direct swaps’ are.
- [x] **Step 4: See them pass**, with `npm run typecheck` and `npm run lint`.
- [x] **Step 5: Commit** `feat: say which component an element is written in`

---

### Task 4: The label in Controls

**Files:** Create `src/shell/componentLabel.ts`, `ComponentLabel.tsx`, `ComponentLabel.css`, `useOwner.ts`, tests, `fixtures/components/` and `e2e/components.spec.ts`. Modify `src/shell/SelectionPanel.tsx`, `SelectedItem.tsx`, `domains.ts`, `playwright.config.ts`.

**Interfaces:**
- Produces:
  - `labelFor(owner: Owner | null, alike: number | null): Label | null`, with `Label = { kind: 'component' | 'repeated' | 'one-off' | 'unsure'; title: string; note?: string; why?: string }`
  - `useOwner(selection): Owner | null`: asks once for each element, and drops an answer for one no longer selected
- `alike` is Show similar's total once it has counted, else `el.similar`, less the element itself.

- [x] **Step 1: Write the failing tests**
  - A component is *Component: Card* and its uses, whatever `alike` is. A page with 0 alike is *One-off*, with 5 *Looks repeated · 5 alike*. Unknown with some alike is *Looks repeated*, else *Not sure* with a tooltip saying what would help.
  - While waiting there’s no label and no jump in height. A last-seen snapshot has the label too.
  - `fixtures/components` is a small Vite React app with the source plugin, a router with two pages, `Button`, `Card`, `Field` and one `OrderRow` list. `Card` takes `children`.
  - Browser: the button reads *Component: Button*, the text a page put in the card *One-off*, a row *Component: OrderRow*. *Select parent* from the button reaches the card.
- [x] **Step 2: See them fail.** Run: `npx vitest run src/shell/componentLabel.test.ts`
- [x] **Step 3: Implement.** Under the element’s name, above `SourceLine`. It’s plain text until step 2 gives it somewhere to go. The fixture takes ports nothing in `playwright.config.ts` has.
- [x] **Step 4: See them pass**, with `npm run typecheck` and `npm run lint`.
- [x] **Step 5: Commit** `feat: Controls says what is a component`

---

### Task 5: The whole check and the documents

**Files:** `README.md`, `docs/index.html`, `SPEC.md`, `docs/gaps.md`, `CLAUDE.md`, the plan this belongs to, `scripts/publishDocs.test.ts`

- [x] **Step 1:** Say what it does in `README.md` and `docs/index.html`, how it works in `SPEC.md` and `CLAUDE.md`, and its limits in `docs/gaps.md`.
- [x] **Step 2:** Commit this file and its plan with the branch, listed in `scripts/publishDocs.test.ts`. Mark the step built in the plan.
- [x] **Step 3:** Run lint, types, unit tests, then the browser suite, one after another. All pass.
- [x] **Step 4:** Look at it in the running canvas beside its drawing.
- [x] **Step 5: Commit** `docs: the component label`

## Order

One task after another, with a review after each.
