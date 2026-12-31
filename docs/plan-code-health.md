# Code health: implementation plan

**Status: step 1 is written and not yet run on GitHub, and steps 2, 3, 4, 5 and 6 are built. The other steps are not.**

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. Run every executing agent on Sonnet.

**Goal:** Fix what the review of 30 December 2026 found, without changing what the canvas does.

**Architecture:** Checks and updates come first, so everything after them is tested by a machine. Then the documents, then the code, in small moves that each leave the tests green.

**Tech Stack:** The repo's own, and GitHub Actions. No new dependency.

**Spec:** The review found the code sound, with no reason to rewrite any of it. This plan is about upkeep.

## The steps

Each is a branch of its own.

| Step | Fixes | When |
|---|---|---|
| 1. Checks on every change | Nothing tests a pull request. Lint won't start in the main folder | Before the easy install is released |
| 2. Safe libraries | Three libraries inside the package have known problems | Before the easy install is released |
| 3. Short instructions (built) | `CLAUDE.md` is about 36,000 tokens, read by every session | After the side panels merge |
| 4. Crashes stay small (built) | One panel's error takes the whole canvas away | Any time after 1 |
| 5. Split `useShell` (built) | One function calls 66 hooks | Before components step 2 |
| 6. One list of what a screen forgets (built) | Live state in 23 shared objects, each cleared in its own way | After 5 |
| 7. Board rules in their own folder (built) | The server imports from the interface's folder | Last, with no other branch open |

## Two corrections to the review

- **Three vulnerable libraries ship, not four:** `parse5`, `hono` and `@hono/node-server`. `cross-spawn`, `ws` and `vite` are only used in development.
- **Moving the shared code isn't mostly mechanical.** The server imports 13 files, but those need 18 more: 31 files and 3,800 lines, imported by 479 files. Four of them mention the browser. That is why it's last, and why step 1 comes first.

## Global Constraints

- No push, pull request, merge, release or change to the repository's settings until asked.
- Nothing a person sees changes, but for step 4's message and step 2's fixes. A test that has to change what it expects is a sign something else changed: stop and say so.
- Follow the comments in the code about hook order. They record bugs already met.
- Never run `npm audit fix`, even with `--dry-run`: on npm 11 that rewrites npm's record in `node_modules`. Update libraries by name.
- `npm run lint`, `npm run typecheck`, `npm test` and `npm run test:e2e` pass at the end of each step, one after another.
- Commits end with `Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>`.

## Review Focus

1. **A flaky browser test blocks every pull request:** only the quick checks are required. (Task 1)
2. **A pull request from a stranger's fork** runs with no secrets and can't write. (Task 1)
3. **A rule is lost as `CLAUDE.md` shrinks:** every sentence is moved or listed as dropped, with why. (Task 3)
4. **A panel that crashes with something half typed in another:** the other keeps it. (Task 4)
5. **A screen taken off the board and brought back by undo** starts with nothing remembered. (Task 6)

---

## Step 1: Checks on every change

### Task 1: Test pull requests, and let lint start

**Files:** Create `.github/workflows/check.yml`. Modify `biome.jsonc`, `docs/gaps.md`, `README.md`.

- [ ] **Step 1:** In `biome.jsonc`, add `"!.claude"` to `files.includes`. Run `npm run lint` in the main folder while worktrees are there. It failed before with *Found a nested root configuration*, and must now pass.
- [ ] **Step 2:** `check.yml` runs on pull requests and on pushes to `main`, with `permissions: contents: read`, and stops an older run of the same branch. Never `pull_request_target`.
  - `quick`: Ubuntu, Node 22. `npm ci`, lint, typecheck, `npm test`, and the library check from Task 2 once it exists.
  - `browser`: Ubuntu, its own Chrome, `npm run test:e2e` with `--shard` in six parts and two retries. It keeps the report when it fails.
- [ ] **Step 3:** Run it on a branch once the person has agreed to a push. The tests have only been run on a Mac, so expect some to fail on Linux. Fix the test where it assumes a Mac. Where the canvas is wrong on Linux, stop and say so.
- [ ] **Step 4:** Time each job. `quick` should end within 10 minutes.
- [ ] **Step 5:** Write down the tests that needed a retry in `docs/gaps.md`. Fix those that needed one in more than two runs of ten.
- [ ] **Step 6: Commit** `ci: check every pull request`

For the person: make `quick` required on `main`, in the repository's settings. Leave `browser` as advice until it has passed 20 runs in a row.

---

## Step 2: Safe libraries

### Task 2: Update them, and check what ships

**Files:** Create `scripts/shippedAudit.ts` and its test. Modify `package.json`, `package-lock.json`, `scripts/build.mjs`, `.github/workflows/check.yml`.

**Interfaces:**
- Produces:
```ts
export interface Shipped { name: string; version: string }
export function shippedIn(metafile: Metafile): Shipped[];
export function shippedProblems(shipped: Shipped[], audit: AuditReport): string[];
```
and `npm run audit:shipped`

- [ ] **Step 1: Write the failing tests**
  - `shippedIn` names each package once from esbuild's list of inputs, scoped and nested ones too.
  - A warning about a shipped package is a problem at any level. One about a package that isn't shipped isn't.
  - In `server/draftHtml.test.ts`: a page of 50,000 lone surrogates (`'\uDC00'`) is made safe and served. It throws *Invalid code point* with today's `parse5`.
- [ ] **Step 2: See them fail.** Run: `npx vitest run scripts/shippedAudit.test.ts server/draftHtml.test.ts`
- [ ] **Step 3: Implement.** Update by name:
  - `parse5` to 8.1.1 or newer. It's a major version, so read its notes, and check that `draftHtml`, `snapshotPage`, `namedPaths`, `rootedAddresses` and `draftPage` write the same bytes as before for every fixture and draft in the tests.
  - `hono`, `@hono/node-server` and `cross-spawn` within the range the MCP SDK allows. No override unless there's no other way.
  - `vite`, and `ws` through `happy-dom`.
  - The shell and the viewer are built by Vite: include what they bundle too.
- [ ] **Step 4: See them pass**, then `npm run audit:shipped` and `npm audit`, both with nothing found. Run the security flows: `npx playwright test e2e/publish-security.spec.ts e2e/drafts.spec.ts`.
- [ ] **Step 5: Commit** `fix: update libraries with known problems, and check what ships`

The easy install's licence notices ([plan-install.md](plan-install.md), Task 3) need the same list of what's bundled. Whichever is built second uses the first's.

---

## Step 3: Short instructions

### Task 3: A `CLAUDE.md` of rules and a map

**Files:** Modify `CLAUDE.md`. Create `docs/code/*.md`, `scripts/claudeMd.test.ts`. Modify `scripts/publishDocs.ts` and its test, so `docs/code/` stays off the public site.

- [x] **Step 1: Write the failing test**
  - `CLAUDE.md` is at most 12,000 characters (14,000 as built). It's 146,553 today.
  - Every file under `docs/code/` is linked from it, and every link in it leads somewhere.
  - Every file name in backticks in `CLAUDE.md` and `docs/code/` exists. This also finds what has gone out of date.
- [x] **Step 2: See it fail.** Run: `npx vitest run scripts/claudeMd.test.ts`
- [x] **Step 3: Move the text.** `CLAUDE.md` keeps the principles, *Working in this repo*, the rules that must never be broken, and a map: one line for each area, saying when to read its file.
  - The areas: board and camera; edits and verification; scales and frameworks; tokens; Claude and its runs; MCP tools; comments; documents and the editor; drafts; snapshots and resting screens; publishing and issues; review and deployed sites; files and safety; tests and ports.
  - The rules that stay whole are those worded *never*, *must* or *only*, such as who may cause a write to the source.
  - Text moves as it is first, in one commit. Shorten it in a second, so a reviewer can tell the two apart.
- [ ] **Step 4:** A second agent, given only the old and new text, lists every rule in the old one that can't be found in the new. The list must end empty.
- [ ] **Step 5:** Try it: ask a fresh session to plan a small change to the wheel's behaviour, and one to direct class swaps. Each must find and read the right file without being told.
- [x] **Step 6:** Add to *Working in this repo*: a feature's detail goes in its area's file, and `CLAUDE.md` changes only when a rule or the map does.
- [x] **Step 7: Commit** `docs: CLAUDE.md is rules and a map`

This waits for `tidy-panels` to merge, since that branch changes `CLAUDE.md` too.

Built with these differences: the limit is 14,000 characters, not 12,000, because a true and complete set of binding rules didn't fit, and the test also holds a few words of each rule. Components came after this plan was written, so they have a file of their own, `docs/code/components.md`. The area files hold the old text as it was, not shortened, so that nothing is lost; what was shortened is what `CLAUDE.md` says. Steps 4 and 5 need a second agent and a fresh session and are still to do; a script checked instead that every sentence, backticked name and file path of the old text is in the new files.

---

## Step 4: Crashes stay small

### Task 4: Each panel fails by itself

**Files:** Modify `src/shell/ErrorBoundary.tsx`, `ErrorBoundary.css`, `App.tsx`, `PanelViews.tsx`, `BoardArea.tsx`, `src/viewer/main.tsx`. Create `src/shell/ErrorBoundary.test.ts` if there is none, and `src/shell/PartBoundary.tsx`.

**Interfaces:**
- Produces: `<PartBoundary name="Controls" resetKey={…}>`, which shows `Controls stopped working.` and *Try again*

- [x] **Step 1: Write the failing tests**
  - An error in *Controls* leaves the board, Claude's panel and what's typed there as they were.
  - *Try again* draws it again. So does selecting something else, through `resetKey`.
  - Failing three times within ten seconds shows *Reload the canvas* in place of *Try again*.
  - An error in one note, heading or document card leaves the rest of the board. A screen's frame is never taken out by another item's error, since that would reload the page in it.
  - An approval waiting in Claude's panel can still be answered after an error in the list of turns.
  - The error is written to the console once, with the part's name.
  - The published viewer has a boundary around the whole. Today it has none.
- [x] **Step 2: See them fail.** Run: `npx vitest run src/shell/PartBoundary.test.ts src/shell/ErrorBoundary.test.ts`
- [x] **Step 3: Implement.** Boundaries go around: Claude's panel, each view of the right panel, each card, the overlays over the board, and each dialog. The outermost stays as it is.
- [x] **Step 4: See them pass**, with a browser flow that breaks one panel on purpose.
- [x] **Step 5: Commit** `feat: a part that fails doesn't take the canvas with it`

Built with these differences: `PartBoundary` also takes `wrap` and `onClose`, and `ErrorBoundary` takes `words` for the viewer. A card's boundary is `CardBoundary.tsx`, mounted in `Stage.tsx`, not `BoardArea.tsx`. What's typed to Claude is also kept outside its panel (`claudeDraft.ts`), so a panel drawn afresh still has it. What has none is in [gaps.md](gaps.md).

---

## Step 5: Split `useShell`

### Task 5: Five areas, one at a time

**Files:** Modify `src/shell/useShell.ts`. Create `useBoardShell.ts`, `useEditsShell.ts`, `useClaudeShell.ts`, `useCommentsShell.ts`, `useClaudeCommands.ts`, and `shellOrder.test.ts`.

**Interfaces:**
- Each new hook takes named values and gives back one object. None takes another whole area: it asks for the few fields it uses, as `domains.ts` does with `Pick`.

| Hook | Holds |
|---|---|
| `useBoardShell` | board, camera, layers, history, clipboard, menus, new screens, fitting |
| `useEditsShell` | editing, tokens, direct swaps, similar, names |
| `useClaudeShell` | asking, runs, options, status, panels opening for Claude |
| `useCommentsShell` | comments, documents, pins, lines' ends, pointing |
| `useClaudeCommands` | what Claude puts on the board: screens, notes, headings, lines, proposals, snapshots asked for |

- [ ] **Step 1: Pin what matters now.** `shellOrder.test.ts` records the order effects run in, on first draw and after a selection, with the server and screens faked. Commit it alone, passing.
- [ ] **Step 2:** Take out one area at a time, `useClaudeCommands` first since nothing depends on it. After each: `npx vitest run src/shell`, typecheck, lint, and a commit.
- [ ] **Step 3:** The two loops there are today stay, named where they meet: `events` (messages need everything below them) and `summonClaude` (Claude opens its panel, which waits to hear whether Claude can run).
- [ ] **Step 4:** Done when `useShell` is under 150 lines and only joins areas, and no new hook is over 150. If an area needs more than 12 values from another, the line is in the wrong place: move it, and say so.
- [ ] **Step 5:** Run the browser suite, and compare `scripts/measureBoard.ts` before and after. No worse by more than 5%.
- [ ] **Step 6: Commit** each area as `refactor: useShell hands the board to useBoardShell`, and so on

Built with these differences. An area is more than one hook where one call would have moved its effects past another area's: undo needs the edits, which need the board, for one. So the order `shellOrder.test.ts` recorded first never changed. The board's last hook has a file of its own, `useBoardViewShell.ts`. What agents say they're doing is started in `useBoardShell`, not `useClaudeShell`, and proposals and pointing are called from `useShell.ts`, all to keep that order. Components, their options and sheets, which came after this plan, are in `useClaudeShell.ts`. `useShell` is 137 lines, in a file of 187.

Don't make anything faster here. Whether the canvas redraws too much hasn't been measured, and it's a separate question.

---

## Step 6: One list of what a screen forgets

### Task 6: `screenLife.ts`

**Files:** Create `src/shell/screenLife.ts` and its test. Modify the objects that hold something for each screen, and `inspectorMessages.ts`, `useFrameStatus.ts`, `useResting.ts`, `screenActions.ts`.

**Interfaces:**
- Produces:
```ts
export type ScreenMoment = 'loaded' | 'leaving' | 'removed';
export interface PerScreen { name: string; on: Partial<Record<ScreenMoment, (frameId: string) => void>> }
export function screenLife(parts: PerScreen[]): (moment: ScreenMoment, frameId: string) => void;
```

- [x] **Step 1:** List the 23 objects in a table in the test: what each holds, and what it does today at each moment. Mark those that hold nothing for a screen. Some differences are on purpose: a snapshot's trail outlives a load.
- [x] **Step 2: Write the failing tests**
  - Every object that holds something for a screen is in the list. A new one that isn't fails the test, by looking for exported instances in `src/shell`.
  - After `removed`, none of them remembers that screen. Any that does today is a small leak: fix it and note it.
  - `loaded` and `leaving` do just what they do now, in the same order.
  - A screen removed and brought back by undo starts afresh.
- [x] **Step 3: See them fail.** Run: `npx vitest run src/shell/screenLife.test.ts`
- [x] **Step 4: Implement.** The objects stay where they are. Only who calls them changes: the calls spread over four files become one list, in order.
- [x] **Step 5: See them pass**, with the resting, snapshots and frames flows.
- [x] **Step 6: Commit** `refactor: one list of what is kept for a screen`

Built with these differences. The list has 33 parts, since more arrived after the plan was written, and seven of them are state in hooks, handed over by whoever tells the list (`tellScreen`). 28 of the 33 were never let go when a screen left the board, and the other five only in part. `removed` is told by the look in `useResting.ts` that finds a screen gone, so it covers undo and another tab's board as well as Delete; `useBoard.ts` no longer clears sizes itself. `screenActions.ts` is unchanged: a move within a page also ends a snapshot's way back, and only a screen sent elsewhere stops being heard, so neither is one of the three moments. The table of what each holds is in `screenLifeStores.test.ts`, with the stores that don't belong and why.

---

## Step 7: Board rules in their own folder

### Task 7: `src/model/`

**Files:** Move 31 files from `src/shell/` to `src/model/`, with their tests. Create `scripts/layers.test.ts`.

`src/model/` holds what a board and an edit are, and the rules about them, with no React and no browser. `src/shared/` stays for what's sent between parts.

- [x] **Step 1: Write the failing test.** `layers.test.ts` reads every import and allows only these:

| Folder | May import from |
|---|---|
| `shared` | nothing else |
| `model` | `shared` |
| `inspector` | `shared` |
| `shell`, `server` | `shared`, `model` |
| `viewer` | `shared`, `model`, `shell` |

  Tests are left out. What breaks the rule today is listed in the test by name, and the list may only get shorter.
- [x] **Step 2: Split the four that touch the browser** (`savedEdits.ts`, `viewport.ts`, `headingMeasure.ts`, `fit.ts`): what needs the browser stays in `shell`. One commit each.
- [x] **Step 3: Move the rest** with `git mv`, in one commit that changes import paths and nothing else. A script does it, and is thrown away after. Start with `board.ts`, `boardParse.ts`, `edits.ts` and what they need; check whether some of the 31 can stay by moving one function instead.
- [x] **Step 4:** `shared/published.ts` and `shared/headingCommands.ts` import board rules today. Move the parts that do into `model`.
- [x] **Step 5:** `snapshotMessages.ts` and `boardWheel.ts` import from the inspector. Move what they use to `shared`.
- [x] **Step 6:** Run the whole check, and compare the built files' sizes: within 1%.
- [x] **Step 7: Commit** `refactor: the board's rules have a folder of their own`

As built: `src/model/` has every module that fits the rule today (77, not 31), and `viewport.ts` moved whole, since it no longer touches the browser. Its `Size` came from `camera.ts` and `PinRects` from `pins.ts`, both types. What a published board is lives in `src/model/publishedBoard.ts`, a heading's request in `headingRequest.ts`, reading saved edits back in `savedEditsParse.ts`; the browser's share is in `src/shell/fitStore.ts`, `savedEdits.ts` and `measureHeadings.ts`. `layers.test.ts` also compiles the folder with no browser's names.

Do this on a day with no other branch open. It touches about 480 files, and any open branch would conflict.

---

## Order with the other plans

1. Finish and merge the side panels, which are being worked on now.
2. Steps 1 and 2 here.
3. The easy install, and its release.
4. Step 3 here, then step 4 beside the token and controls plans.
5. Step 5 here, before components step 2.
6. Step 6, then step 7 when the component steps are done.

The first branch adds this file to the list in `scripts/publishDocs.test.ts`. Each step ends by updating `docs/gaps.md` and this table.
