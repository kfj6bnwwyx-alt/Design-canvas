# CLAUDE.md — Canvas

A framework-agnostic visual canvas: load any running web app (React, Angular, Vue, plain HTML) through a local proxy, tweak text size and spacing visually, and send the edits as structured data to Claude Code (via MCP) to apply to source.

**[SPEC.md](SPEC.md) is the source of truth** for goals, architecture, the edit payload format and phases. Read it before starting work, and update it when a decision changes.

## Principles

- Stay framework-agnostic: act on the DOM through the proxy. Don't add per-framework code unless it's an optional source-mapping plugin.
- Respect the project's CSS framework: express changes in its vocabulary (Tailwind/Bootstrap classes) and snap to its scale.
- Live previews must never mutate the target app's state; they're overrides that can be thrown away.
- The LLM applies edits to source, except a pure class swap the person asks the canvas to write, where it finds the one place with certainty (off until they turn it on). Keep the payload rich enough that it can find the element without `file:line`.

## Rules that are never broken

Each area's file says more, and has rules of its own about behaviour.

**Writing the project's source**
- Source is written only through `server/sourceFile.ts`, which can only put one class where another was. Never give it a function that takes text to write; never write through a link, in a hidden folder or in `node_modules`, or a file that changed since it was searched.
- A direct class swap is reached only by `POST edits/direct` and `edits/direct/put-back`, from the canvas's own page: a trusted click on that edit's button with the person's switch on, or the put-back of a write whose edit failed. Never add another way: no message from a screen, shortcut, batch, automatic apply or MCP tool. The routes take an edit or an id, never a file, place or text; never write while a run works or an edit is pending; Claude is never given a written edit.
- Source mapping is optional and nothing may need it. A place a page supplies is untrusted: never let it add a place, shorten the search or lift a refusal. Another framework is one more adapter, never code in the canvas.
- Undo never changes the source.

**The project's files**
- The canvas's files in a project go through `server/ownFile.ts`. Leave that so.
- A home folder or filesystem root gets no `.canvas/` without `--project`. A local file of `.canvas/` is in `LOCAL_FILES`, its writer calling `keepLocalFilesOutOfGit` first.
- A `board.json` or `tracked-edits.json` that can't be read is kept aside before it is replaced; a kept copy of the board is never written over by a different one.
- Project text is read as text, never run (configs, Sass, route files; git is never run), and no regex goes over it that can go back over it. No reader of project source looks in `.canvas-sheet/`, and a new one mustn't. A command joins `HARMLESS` (what a build may run for a component sheet) only if it can't copy a file, whatever it is given.
- The project context never emits an absolute path.
- What people typed or changed is never lost: two tabs' boards and edits are merged, never overwritten, typing in a draft survives a change on disk, and writing a document never refuses or throws it away.

**Trust**
- A route on the canvas's port that acts, any but a `GET`, is the canvas's own page's alone (`mayAct`), a new one without asking; a `GET` never changes or starts anything. Never add another way round it, nor a switch that turns it off: only MCP is outside it (`othersMayAct`).
- What a page, a screen's message, a fetched published board, an issue or a file in the project says is untrusted. The shell and inspector talk only over `postMessage` after the handshake; the proxied app keeps its own origin; the published viewer only reads. A message that changes a page is never in `viewMessages.ts`'s `READING`. Markdown shows raw HTML as text, links only `http` and `https`, and loads another site's image only on a click.
- The inspector never wraps the page's `fetch`. Before a site elsewhere, a draft may have only what the site's own pages use, never what a draft names, and Claude's pictures of it lend and take no cookie.
- Nothing uncertain is claimed: an owner of a component, or that nothing moved.
- Only a person's trusted click answers Claude's question; an allow-for-run never covers the network, a fetch, another tool or a file that runs, and covers commands only where they run in the sandbox; the person's own deny rules come first; tests never read the real `~/.claude` (`CANVAS_CLAUDE_HOME`).
- `--source-here` and `--also` come from the command line only, never from a file, the environment or a request.
- A run's tools that load the site ask `whyNotKnown` first: a new tool that loads a page must ask it too.
- A new post that can start a run sends the chosen `run`, and its route checks it with `parseRunChoice`.
- What's hidden from Claude is asked of `stores.hiddenDocs`, never of the saved board alone.
- A page marked private is left out of snapshots; none are kept of a deployed site.

**Code**
- `src/model/` holds what a board and an edit are, and the rules about them: no React, no browser, imports only from `src/shared/`. The server never imports from `src/shell/`. `scripts/layers.test.ts` holds what each folder may import.
- Edits are validated in one place, `src/shared/editParse.ts`. An edit's page is compared with `pages.same`, never by path.
- A token's value is never joined into rule text. Colours a page draws are compared by `sameDrawnColor`, never `sameColor`.
- View state (panel sizes, resting screens, what is open) is never saved in the board or undo. A new list of things a board holds goes in `COLLECTIONS` (`src/model/boardMerge.ts`).
- A screen is taken as gone only when `restingScreens.rest()` returns it as newly at rest, never because the plan chose it. Never read a frame's nodes from a record given to a callback of the page around it (`docObserver.ts`). Never `flushSync` from an effect.
- The tree of a page's elements is the *element tree*; `layers.ts` is the show/hide settings. What a turn took is shown as time and tokens, never money.
- Claude stays the default agent: don't change how it runs to suit the others.
- No stylesheet may use `var(--z)`. Small type is never under `--small` (11px) but counts and badges; white text sits on `--accent-fill`, never `--accent`.
- A new package goes in `devDependencies`: the tarball installs without them. A file the canvas reads from its own folder goes in `REQUIRED` (`scripts/packList.ts`).
- Don't build toward multiplayer or hosting (`docs/plan-hosting.md`) beyond the seams in the comments plan.
- A test that starts `canvas` names its ports (never the person's 4400), none a fixture canvas in `playwright.config.ts` has; browser flows import `test` from `e2e/test.ts`.

## Map

Read the file for the area before you change it.

- [Board and camera](docs/code/board.md): the board and its camera, screens, panels, keys, the wheel, menus, undo, notes, lines, headings, layers tree, element bar, saving the board.
- [Edits and verification](docs/code/edits.md): tracked edits, verification, saved and merged edits, Show similar, param routes, finding an element.
- [Scales and frameworks](docs/code/scales.md): Tailwind, Bootstrap and plain CSS detection, class scales, the project context, radius, border, shadow, the colour picker.
- [Tokens](docs/code/tokens.md): design tokens: reading, editing, previewing, themes, the token menus.
- [Claude and its runs](docs/code/claude.md): runs from the board, approvals, the queue, two runs, who takes an edit, activity, other agents.
- [MCP tools](docs/code/mcp.md): what Claude puts on the board and reads from it: screens, notes, pictures, page suggestions, claimed commands.
- [Comments](docs/code/comments.md): threads, pins, mentions, comments on documents.
- [Documents and the editor](docs/code/documents.md): documents, Markdown, the formatted editor, the outline.
- [Drafts](docs/code/drafts.md): draft screens, `draft_screen`, `promote_draft`, typing in a draft.
- [Snapshots and resting screens](docs/code/snapshots.md): last-seen snapshots, resting screens, pictures that stand in for a page, hearing the code change.
- [Publishing and issues](docs/code/publishing.md): `canvas publish`, the viewer, `canvas issues`.
- [Review and deployed sites](docs/code/review.md): `--review`, `--source-here`, a target on another machine.
- [Files and safety](docs/code/safety.md): origins and the proxy, safe mode, the canvas's files, writing source (direct class swaps, source mapping), starting and installing.
- [Tests and ports](docs/code/tests.md): browser flows, fixtures, fake commands, helpers, packaging tests.
- [Components and stories](docs/code/components.md): the component label, the Components view and sheet, making one, options, reach of a change, Storybook stories.

## Working in this repo

- `npm run lint`, `npm run typecheck`, `npm test` and `npm run test:e2e` must pass before a commit. See README.md "Developing the canvas" for what each covers and the code conventions.
- `.github/workflows/check.yml` runs them on every pull request. It never uses `pull_request_target`, and its token only reads. It also runs `npm run audit:shipped`: a known problem in a bundled package. Every bundler records what it takes in (`scripts/bundled.mjs`), so a new build must record its own; `shippedPackages` there is the one list of what ships, for the audit and for the licence notices `npm run build` writes into the package (`scripts/notices.mjs`, `dist/THIRD-PARTY-NOTICES.txt`; a package with no licence file fails the build), and the viewer's share of them into `dist/viewer`, which `canvas publish` copies beside a board. Never `npm audit fix`.
- `README.md` and `docs/index.html` explain how to use the canvas, to people and to AI agents. Change them with what they describe; `server/docs.test.ts` fails if either misses a command-line option or an MCP tool. `docs/` is the public site: `npm run docs:publish` copies what is committed there to the public `Design-canvas-docs` repo, which GitHub Pages serves, leaving out `gaps.md`, the `plan-*.md` files and `docs/code/`. Publish after changing it, and write the rest for anyone to read.
- The canvas's files in a project go through `server/ownFile.ts`, and new routes on the canvas's port get its Origin check without asking (one that acts is its own page's alone): leave both that way.
- A project's source is written only through `server/sourceFile.ts`, which can only put one class where another was. Never give it a function that takes text to write.
- A panel, view, card, overlay or dialog fails by itself (`PartBoundary.tsx`; `CardBoundary.tsx` for what's on the board): mount a new one inside a boundary, name it as the person would, and keep what must not be lost outside it (`claudeDraft.ts`); a `resetKey` must stay the same between renders where nothing changed, and `data-part` stand-ins (`testParts.ts`) test a new mount. Screens' frames are never wrapped in one with something else.
- Keep `useShell.ts` a wiring of hooks and `App.tsx`, `BoardArea.tsx` and `Panel.tsx` a composition of components taking the domains in `domains.ts`; put new logic in a plain module with a unit test, or in the hook that owns that state. `npm run lint` refuses a function over cognitive complexity 15.
- Add a Playwright flow in `e2e/` for any new user-facing flow that crosses the shell/inspector boundary.
- The gaps are listed in [docs/gaps.md](docs/gaps.md); update it when you close or find one.
- A feature's detail goes in its area's file under `docs/code/`; this file changes only when a rule or the map does. `scripts/claudeMd.test.ts` holds its length, its links and the files both name.
