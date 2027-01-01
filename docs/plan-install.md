# Easy install: implementation plan

**Status: Tasks 1 to 5 are built, but for Task 5's trial with a fresh Claude Code session (Step 5). Nothing is released, and Task 6 is not started.**

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. Run every executing agent on Sonnet.

**Goal:** A designer who has Claude Code gets from nothing to their own app on the board, without help.

**Architecture:** The package already installs without a build, so this is mostly about serving it and what happens next. `canvas` with no address finds the app that is running from this folder, or offers to start it. Setup, the plugin and the docs then all point at the same short path.

**Tech Stack:** The repo's own: TypeScript, Vitest, `npm run test:pack`, GitHub Actions. No new dependency.

**Spec:** "Easy to install, for a designer" in [PRD.md](../PRD.md).

## What the person does

**With Claude**, in their app's folder, they paste one sentence:

> Install the design canvas from https://github.com/kfj6bnwwyx-alt/Design-canvas and open it on this app.

Claude installs it, runs the check, starts it and opens the board.

**Or in a terminal**, once:

```text
npm install -g https://github.com/kfj6bnwwyx-alt/Design-canvas/releases/latest/download/design-canvas.tgz && canvas setup
```

Then, in any app's folder, `canvas`. The board opens in the browser.

## What stands in the way today

| Now | After |
|---|---|
| The documented install clones the repo, builds it and links it | One address |
| The three public releases hold no package, so that address answers 404 | Each release has it |
| `canvas` alone prints about 45 lines, mostly options, and stops | It opens the board on this folder's app |
| The person must know their dev server's address | The canvas finds it |
| Setup ends with an example address that may be wrong | It ends with `canvas` |
| The plugin has Claude clone the repo | It installs the package |

## Not in this plan

- **npm.** `canvas` and `design-canvas` are taken there; the package’s own name, `visual-canvas`, was free on 30 December 2026. A release address needs no account, and moving to npm later changes one line.
- **An app to double-click.** Worth it only if designers get stuck on the terminal. The trial in Task 6 will say.
- **Checking for updates by itself.** The canvas would have to call out to the network. Installing again updates it.
- **Windows.** It has never been tried there. The docs will say macOS and Linux.

## Global Constraints

- Work on a branch `easy-install` in a worktree of its own. No push, tag, release, pull request or merge until asked: a release is public.
- Never use `sudo`, or suggest it.
- The app's script runs only from a click on *Run* on the board, as now. Finding the app must run nothing of the project's.
- An app that belongs to another folder is never opened as this one's.
- `canvas --target …` and every other option do exactly what they do today, and open no browser.
- `npm run lint`, `npm run typecheck`, `npm test`, `npm run test:e2e` and `npm run test:pack` pass before the work is called done, one after another.
- Commits end with `Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>`.

## Checked already

- The 0.4.5 package was installed into an empty prefix, cache and home folder: about a second, 19 MB. `canvas setup --check` ran and passed there.
- `release.yml` has never run because it was added after the last tag, `v0.4.2`. It is active, and Actions are allowed on the repository. It attaches the package under a fixed name, to a draft a person then publishes.
- On macOS, `lsof` lists the servers this person is running in 0.04 s, and gives the folder each was started from.
- `DevServer` already offers to start the project's `dev` or `start` script, shows what it runs, and follows it to whatever port it prints.
- The package holds the canvas's own licence and none for the code bundled in it.
- `engines` says Node 20, which stopped getting updates in April 2026. The package has only been run on Node 24.
- Not checked: Linux, any Node but 24, and an install over an existing link from a clone.

## Review Focus

1. **Another project's app is on the port this one usually has:** it isn't opened. (Task 1)
2. **An app and its API both run from this folder:** the one that serves a page is used. With two pages, the person is asked to choose. (Task 1)
3. **A canvas is already running for this folder:** its address is given and the browser opened, with no second one started. (Task 2)
4. **npm's global folder isn't the person's own:** the docs and Claude use `--prefix ~/.local`, never `sudo`, and say so if that isn't on the PATH. (Tasks 4 and 5)
5. **An install from a clone is there already:** the new one replaces the link, and the clone is left alone. (Task 3)

---

### Task 1: Find this folder's app

**Files:** Create `server/findApp.ts`, `server/listening.ts` and tests.

**Interfaces:**
- Consumes: `servesPage` in `server/devFollow.ts`; `findDevCommand` in `server/devServer.ts`.
- Produces:
```ts
export interface Listening { port: number; hostname: string; folder: string }
/** This person's own servers. Null where the system can't say. */
export function listening(): Promise<Listening[] | null>;
export type FoundApp =
  | { kind: 'running'; url: URL }
  | { kind: 'several'; urls: URL[] }
  | { kind: 'startable'; url: URL; script: string }
  | { kind: 'none' };
export function findApp(folder: string, probes?: FindProbes): Promise<FoundApp>;
```

- [x] **Step 1: Write the failing tests**
  - A server started from this folder, or from a folder inside it, is this folder's (since narrowed: one inside counts only where this folder's own script started it). One from a parent, a sibling (`shop` and `shop-2`) or anywhere else isn't. Links in both paths are followed first.
  - One that serves a page wins over one that answers with JSON. Two pages are `several`, in port order.
  - The canvas's own servers are never found.
  - Nothing running, with a `dev` or `start` script: `startable`, at a port the script names (`--port 5999`, `-p 5999`), else the framework's own: Vite and SvelteKit 5173, Next, Nuxt and Remix 3000, Astro 4321, Angular 4200, Storybook 6006, else 3000.
  - That port is taken by another project: the next free one is used, so its app isn't shown.
  - No `package.json` and nothing running: `none`.
  - `listening()` reads `lsof` on macOS, and `/proc` on Linux. Missing, slow (2 s) or unreadable gives null, and `findApp` then goes by the script alone.
- [x] **Step 2: See them fail.** Run: `npx vitest run server/findApp.test.ts server/listening.test.ts`
- [x] **Step 3: Implement.** `lsof` is run with a list of arguments and no shell. Reading the project is text only.
- [x] **Step 4: See them pass**, with `npm run typecheck` and `npm run lint`.
- [x] **Step 5: Commit** `feat: find the app that runs from this folder`

---

### Task 2: `canvas` on its own opens the board

**Files:** Create `server/bareStart.ts`, `server/openBrowser.ts` and tests. Modify `server/cli.ts`, `server/otherCanvas.ts`. Test `e2e/bareStart.spec.ts`.

**Interfaces:**
- Consumes: Task 1.
- Produces: `bareStart(found, …): { target: URL } | { noApp: true } | { say: string; code: number }`; options `--open` and `--no-open`

- [x] **Step 1: Write the failing tests**
  - `running`: says `Found your app at http://localhost:5173`, and starts on it.
  - `startable`: says `Your app isn't running. Start it from the board.`, and starts. The board's own notice has the *Run* button.
  - `several`: lists each as a command to copy (`canvas --target http://localhost:3000`), and ends with code 1.
  - `none`: `No app here. Go to your app's folder and run canvas again, or run canvas --no-app for drafts only.`, with code 1 and none of the options list. `canvas --help` still has it.
  - Other options go with it: `canvas --safe` finds the app too. `--review` and `--source-here` still need an address.
  - A canvas already running for this folder: gives its address, opens it, and ends with code 0. For another folder on the same port: the next free set of three ports is used and said, since the default was the canvas's choice and not the person's.
  - The browser opens for `canvas` alone in a terminal, or with `--open`. Never with `--no-open`, with `--target`, or with no terminal. Failing to open is no error.
  - The lines printed at the start are the board's address and the app's. The rest shows with `--target`, as now.
- [x] **Step 2: See them fail.** Run: `npx vitest run server/bareStart.test.ts server/openBrowser.test.ts`
- [x] **Step 3: Implement.** `open` on macOS, `xdg-open` on Linux, with the address as an argument and no shell. On another port the board still works; Claude's own session is connected to 4400, so the message gives `canvas setup --port` too.
- [x] **Step 4: See them pass**, then the browser flow: a fixture app started from its folder is found, and one that isn't running is started with *Run*.
- [x] **Step 5: Commit** `feat: canvas alone opens the board on this folder's app`

---

### Task 3: A package fit to hand out

**Files:** Create `scripts/notices.ts` and its test. Modify `scripts/build.mjs`, `scripts/packList.ts`, `scripts/testPack.ts`, `package.json`, `server/setup/checks.ts`, `.github/workflows/release.yml`.

**Interfaces:**
- Produces: `dist/THIRD-PARTY-NOTICES.txt`, in `REQUIRED`; `engines.node` `>=22`

- [x] **Step 1: Write the failing tests**
  - Every package whose code is in a built bundle is in the notices, with its version and its licence's text. The list comes from what the bundlers say they included, not from `package.json`.
  - A bundled package with no licence file fails the build and names it.
  - `checkNode` refuses 20 and 21, and accepts 22 and 24.
  - `test:pack` also installs over a link from a clone: `canvas --version` is the new one's, and the clone's files are unchanged.
  - `test:pack` also runs `canvas --no-open` in a folder with a small app, and finds it.
- [x] **Step 2: See them fail.** Run: `npx vitest run scripts/notices.test.ts server/setup/checks.test.ts`
- [x] **Step 3: Implement.** In `release.yml`, a first job runs `test:pack` on Ubuntu and macOS with Node 22 and 24, and the package is attached only when all four pass. Let it also be started by hand, which attaches nothing.
- [x] **Step 4: See them pass**, with `npm run test:pack`.
- [x] **Step 5: Commit** `feat: the package carries its notices, and is tested where it runs`

---

### Task 4: Setup that ends in the right place

**Files:** Modify `server/setup/checks.ts`, `server/setup/index.ts` and tests.

- [x] **Step 1: Write the failing tests**
  - What works is one line: `✓ Node, Claude Code, Chrome`. Only what needs doing gets lines of its own, each with one fix.
  - `gh`, the sandbox and other agents are told only with `--all`, or when something is wrong with one the person has.
  - It ends: `Ready. In your app's folder, run: canvas`. Run from an app's folder, it's `Ready. Run: canvas`.
  - With no Claude Code: `Claude Code isn't installed. You can look and change things, but Claude can't write them to your code.`
  - `--check` still changes nothing, and the exit codes are as now.
- [x] **Step 2: See them fail.** Run: `npx vitest run server/setup`
- [x] **Step 3: Implement.** Keep the checks. Change only what is said.
- [x] **Step 4: See them pass**, with `npm run typecheck` and `npm run lint`.
- [x] **Step 5: Commit** `feat: setup says less, and what to do next`

---

### Task 5: Claude does it, and the docs say so

**Files:** Modify `plugin/skills/canvas/SKILL.md`, `README.md`, `docs/index.html`, `PRD.md`, `SPEC.md`, `docs/gaps.md`, `CLAUDE.md`, `scripts/publishDocs.test.ts`.

- [x] **Step 1:** The skill installs with the release address after the person agrees, falls back to `--prefix ~/.local` when npm refuses permission, and starts with `canvas --open` in the background. The clone is only for working on the canvas itself. It updates by the same install command.
- [x] **Step 2:** The README starts with *What the person does* above, then the two plugin commands as an extra. A line near the top, for Claude, says to follow that section when asked to install. Everything about cloning moves to *Developing the canvas*.
- [x] **Step 3:** The public page's install section is the sentence, the command and a picture of the first board. It says macOS and Linux, and Node 22.
- [x] **Step 4:** Correct `docs/gaps.md`: releases exist, but none has the package. Close what this plan closes.
- [ ] **Step 5:** Try the sentence for real: a new Claude Code session, an empty home folder and a small app, with a local address standing in for the release. Write down every question it asked and every place it stopped, and fix those.
- [x] **Step 6:** Run the whole check. **Commit** `docs: installing takes one line`

Don't publish the docs before the release is out: they would point at an address with nothing there.

---

### Where the build differs

- `Listening` also gives the process's id, so that all three ports of a running canvas can be left out.
- `bareStart` has no `{ noApp: true }` answer: `--no-app` never comes to it.
- `--open` opens the board with `--target` too; without it, `--target` opens nothing.
- The notices are `scripts/notices.mjs`, not `.ts`, since the build runs it, and the list of what ships moved to `scripts/bundled.mjs` (`shippedPackages`), which the audit reads too.
- The plan has the script alone choose the port where the system can't say what is running. It doesn't: a port that answers is passed over and named, since the app there may be another project's.
- `canvas publish` also writes `THIRD-PARTY-NOTICES.txt` beside a board, for the viewer's bundled code.
- Setup also says when it has just connected Claude, and gives the command that takes an old connection off where Claude refuses a second one.

### Task 6: Release it, then watch someone use it

Each of the first three steps is public, so each needs the person's yes.

- [ ] **Step 1:** Merge, raise the version, and push its tag. The workflow makes a draft release with the package.
- [ ] **Step 2:** The person publishes the draft. Then install from the public address into an empty prefix, and check the version.
- [ ] **Step 3:** Publish the docs.
- [ ] **Step 4:** Two or three designers try it on their own app, with someone watching and not helping. Note where each stops, how long it takes to reach their app, and whether they change something and see it land in their code.

**It worked when** each reaches their own app on the board within ten minutes, with no help. Whatever stopped them is what gets planned next.

## Order

Tasks 1 and 2 go one after the other. Task 3 can run beside them in a worktree of its own. Task 4 follows 2, Task 5 follows all of them, and Task 6 is last. None of it touches the panels, so it can run beside the token and component work, apart from the documents.
