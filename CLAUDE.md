# CLAUDE.md — Canvas

A framework-agnostic visual canvas: load any web app (React, Angular, Vue, plain HTML) through a local proxy, tweak text size and spacing visually, and send the edits as structured data to Claude Code (via MCP) to apply to source.

**[SPEC.md](SPEC.md) is the source of truth** for goals, architecture, the edit payload format and phases. Read it first; update it when a decision changes.

## Principles

- Stay framework-agnostic: act on the DOM through the proxy. Don't add per-framework code unless it's an optional source-mapping plugin.
- Respect the project's CSS framework: write changes in its vocabulary (Tailwind/Bootstrap classes) and snap to its scale.
- Live previews must never mutate the target app's state; they can be thrown away.
- The LLM applies edits to source, except a pure class swap the person asks the canvas to write, where it finds the one place with certainty (off until they turn it on). The payload must find the element without `file:line`.

## Rules that are never broken

Each area's file has more.

**Writing the project's source**
- Source is written only through `server/sourceFile.ts`, which can only put one class where another was. Never give it a function that takes text to write; never write through a link, in a hidden folder or in `node_modules`, or a file that changed since it was searched.
- A direct class swap is reached only by `POST edits/direct` and `edits/direct/put-back`, from the canvas's own page: a trusted click on that edit's button with the person's switch on, or the put-back of a write whose edit failed. Never add another way: no message from a screen, shortcut, batch, automatic apply or MCP tool. The routes take an edit or an id, never a file, place or text; never write while a run works or an edit is pending; Claude is never given a written edit.
- The switch is browser storage, off to begin with, never set by a project's file; the routes aren't there with `--no-direct`, `--review`, `--no-app`, a remote target or a home or root folder.
- Source mapping is optional and nothing may need it. A place a page supplies is untrusted: in a direct swap it only picks among what the search found without it, never adding a place, shortening the search or lifting a refusal. Another framework is one more adapter, never code in the canvas.
- Undo never changes the source.

**The project's files**
- The canvas's files in a project go through `server/ownFile.ts`.
- A home folder or filesystem root gets no `.canvas/` without `--project`. A local file of `.canvas/` is in `LOCAL_FILES`, its writer calling `keepLocalFilesOutOfGit` first.
- A `board.json` or `tracked-edits.json` that can't be read is kept aside before it is replaced; a kept copy of the board is never written over by a different one.
- The project's config, Sass and route files are read as text, never run. The component readers go over a file once: no regex there may go back over project text. No reader of project source looks in `.canvas-sheet/`, and a new one mustn't. A command joins `HARMLESS` (what a build may run for a component sheet) only if it can't copy a file, whatever it is given.
- The project context never emits an absolute path.
- What people typed or changed is never lost: two tabs' boards and edits are merged, never overwritten, typing in a draft survives a change on disk, and writing a document never refuses (what can't be written stays unsaved and is asked about).

**Trust and privacy**
- What a page, a screen's message, a fetched published board, an issue or a file in the project says is untrusted. The shell and inspector talk only over `postMessage` after the handshake; the proxied app keeps its own origin; the published viewer only reads. A message that changes a page is never in `viewMessages.ts`'s `READING`.
- Any request on the canvas's port that isn't `GET` or `HEAD` needs the canvas's own Origin, checked once in the router (`mayAct`, `server/routes/route.ts`), new routes too; MCP is the only other way in. A `GET` answers a local program with no Origin, so nothing a `GET` does may matter. Never add another way round the check, nor a switch for it.
- Drafts and last-seen snapshots are served from the drafts' origin, never the canvas's, and none of their own scripts run (never widen `draftCsp` or `snapshotCsp`), nor a published draft's. A live page on a published board's own origin is framed without same-origin access.
- Markdown shows raw HTML as text, links only `http` and `https`, and loads another site's image only on a click. A publish redirect to a private address is refused. On a published board a key from a page never changes the tool, and while stepping through, a page can't start, move or end it, nor open anything.
- The inspector never wraps the page's `fetch`. Before a site elsewhere, a draft, or any request that isn't same-origin or a page being opened, may have only the stylesheets, fonts and images the site's pages loaded or a `from_page` read's markup and stylesheets name, never what a draft names; Claude's pictures of it lend and take no cookie.
- Snapshots mask what a page marks private and what `.canvas/private.json` names, and leave out field values and secret-named values; none is kept that misses a named part, while that file can't be read, or of a deployed site.
- What is published carries no source places, no frontmatter beyond `title` and `about`, and with `--without-hidden` nothing marked Hide from AI; a draft made from a page carries no source places.
- Whether a document is hidden from Claude is asked of `stores.hiddenDocs`, never of the saved board alone. A tool answers a hidden note or document, and its comments, as it would a missing one; a stale tab never unhides.
- A tool of the canvas's own (git, an agent, `open`) is started only by `startTool` (`server/tools.ts`), never by a bare name: a clone can bring its own. Only the project's scripts keep the PATH.

**Claude's runs**
- Text from an issue is never the request, whoever wrote it, but quoted (`server/comments/outside.ts`).
- A run is known by its own token: one unknown or stopped gets no approvals, and an ended run's approvals refuse everything. A deny rule that can't be read refuses all its tool does. Only a lone draft page's edit (`fileSlug`) goes unasked. `draft_screen` and `promote_draft` claim the draft's file (`RunAccess.claim`), as a yes to Claude's write does.
- Only a person's trusted click answers Claude's question; an allow-for-run never covers the network, a fetch, another tool or a file that runs, and covers commands only where they run in the sandbox; the person's own deny rules come first on what it asks for; tests never read the real `~/.claude` (`CANVAS_CLAUDE_HOME`).
- A run may call every canvas tool unasked (`server/claude/command.ts`), so a new tool must be safe to. One that loads a page asks `whyNotKnown` first.
- `--source-here` and `--also` come from the command line only, never from a file, the environment or a request.
- A new post that can start a run sends the chosen `run`, and its route checks it with `parseRunChoice`.
- Claude stays the default agent: don't change how it runs to suit the others.

**Code**
- `src/model/` (what a board and an edit are, and their rules) takes no package (React included), nothing only a browser has, and imports only itself and `src/shared/`. The server never imports from `src/shell/`. `scripts/layers.test.ts` says what each folder may import.
- A store of the shell's that holds anything by a screen's id goes in `screenParts` (`src/shell/screenLife.ts`), or in `screenLifeStores.test.ts`'s lists with why not.
- Edits are validated in one place, `src/shared/editParse.ts`. An edit's page is compared with `pages.same`, never by path.
- The preview never joins a token's value into rule text; where publish must, it passes `isTokenValue` first. What components draw is compared by `sameDrawnColor`, never `sameColor`.
- Nothing uncertain is claimed: an owner of a component, or that nothing moved.
- View state (panel sizes, resting screens, what is open) is never saved in the board or undo. A new list of things a board holds goes in `COLLECTIONS` (`src/model/boardMerge.ts`).
- Resting takes a screen as gone only when `restingScreens.rest()` returns it as newly at rest, never because the plan chose it. Never read a frame's nodes from a record given to a callback of the page around it (`docObserver.ts`). Never `flushSync` from an effect.
- The inspector's own frames go through `nextFrame`, or they are held with the page's; it writes timers bare (the build puts `ownTimers.ts` in), never `window.setTimeout`, or its polling counts as the page changing and lets held loops run.
- The tree of a page's elements is the *element tree*; `layers.ts` is the show/hide settings. What a turn took is shown as time and tokens, never money.
- No stylesheet may use `var(--z)`. Small type is never under `--small` (11px) but counts and badges; `--faint` is for the panel's ground only; white text sits on `--accent-fill`, never `--accent`.
- A new package goes in `devDependencies`: the tarball installs without them. A file the canvas reads from its own folder goes in `REQUIRED` (`scripts/packList.ts`). `micromark` is pinned to 4.0.3.
- Don't build toward multiplayer or hosting (`docs/plan-hosting.md`) beyond the seams in the comments plan.
- A test that starts `canvas` names its ports (never the person's 4400), none a fixture canvas in `playwright.config.ts` has; browser flows import `test` from `e2e/test.ts`.

## Map

Read the file for the area before you change it.

- [Board and camera](docs/code/board.md): camera, screens, panels, keys, wheel, menus, undo, notes, lines, headings, layers tree, element bar, saving.
- [Edits and verification](docs/code/edits.md): tracked edits, verification, saved and merged edits, Show similar, param routes, finding an element.
- [Scales and frameworks](docs/code/scales.md): Tailwind, Bootstrap and plain CSS detection, class scales, the project context, radius, border, shadow, the colour picker.
- [Tokens](docs/code/tokens.md): reading, editing, previewing, themes, menus.
- [Claude and its runs](docs/code/claude.md): runs from the board, approvals, the queue, two runs, who takes an edit, activity, other agents.
- [MCP tools](docs/code/mcp.md): screens, notes, pictures, page suggestions, claimed commands. A tool is registered in `server/mcp/server.ts` and told of in `server/mcp/instructions.ts`; one that loads a page asks `whyNotKnown` (`server/mcp/knownPages.ts`) and waits for the page to settle (`waitForRest`, `server/pageRest.ts`); `takeElementPicture` (`server/screenshot.ts`) already pictures one element, and `server/canvas/mcpEndpoint.ts` gives it the app or draft port and the visitor cookie.
- [Comments](docs/code/comments.md): threads, pins, mentions, on documents.
- [Documents and the editor](docs/code/documents.md): Markdown, the formatted editor, the outline.
- [Drafts](docs/code/drafts.md): draft screens, `draft_screen`, `promote_draft`, typing in a draft.
- [Snapshots and resting screens](docs/code/snapshots.md): last-seen snapshots, resting screens, hearing the code change.
- [Publishing and issues](docs/code/publishing.md): `canvas publish`, the viewer, `canvas issues`.
- [Review and deployed sites](docs/code/review.md): `--review`, `--source-here`, a target on another machine.
- [Files and safety](docs/code/safety.md): origins, proxy, safe mode, the canvas's files, writing source, starting and installing.
- [Tests and ports](docs/code/tests.md): browser flows, fixtures, fakes, helpers, packaging.
- [Components and stories](docs/code/components.md): labels, the Components view and sheet, making one, options, reach, Storybook.

## Working in this repo

- `npm run lint`, `npm run typecheck`, `npm test` and `npm run test:e2e` must pass before a commit. README.md "Developing the canvas" says what each covers, and the code conventions.
- `.github/workflows/check.yml` runs them on every pull request. It never uses `pull_request_target`, and its token only reads. It also runs `npm run audit:shipped` (known problems in bundled packages). Every bundler records what it takes in (`scripts/bundled.mjs`), so a new build must record its own; `shippedPackages` there is the one list of what ships, for the audit and the licence notices `npm run build` writes into the package and `dist/viewer` (`scripts/notices.mjs`; a package with no licence file fails the build). Never `npm audit fix`.
- `README.md` and `docs/index.html` explain how to use the canvas, to people and agents. Change them with what they describe; `server/docs.test.ts` fails if either misses a command-line option or an MCP tool. `docs/` is the public site: `npm run docs:publish` copies what is committed there to the public `Design-canvas-docs` repo (GitHub Pages), leaving out `gaps.md`, the `plan-*.md` files and `docs/code/`. Publish after changing it, and write the rest for anyone to read.
- A panel, view, card, overlay or dialog fails by itself (`PartBoundary.tsx`; `CardBoundary.tsx` for what's on the board): mount a new one inside a boundary, name it as the person would, and keep what must not be lost outside it (`claudeDraft.ts`); a `resetKey` must stay the same between renders where nothing changed, and `data-part` stand-ins (`testParts.ts`) test a new mount. Screens' frames are never wrapped in one with something else.
- Keep `useShell.ts` a wiring of hooks and `App.tsx`, `BoardArea.tsx` and `Panel.tsx` a composition of components taking the domains in `domains.ts`; put new logic in a plain module with a unit test, or in the hook that owns that state. `npm run lint` refuses a function over cognitive complexity 15.
- Add a Playwright flow in `e2e/` for any new user-facing flow that crosses the shell/inspector boundary.
- The gaps are listed in [docs/gaps.md](docs/gaps.md); update it when you close or find one.
- A feature's detail goes in its area's file under `docs/code/`, not here. `scripts/claudeMd.test.ts` holds its length, its links and the files both name.
