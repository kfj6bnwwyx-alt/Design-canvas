# CLAUDE.md — Canvas

A framework-agnostic visual canvas: load any running web app (React, Angular, Vue, plain HTML) through a local proxy, tweak text size and spacing visually, and send the edits as structured data to Claude Code (via MCP) to apply to source.

**[SPEC.md](SPEC.md) is the source of truth** for goals, architecture, the edit payload format and phases. Read it before starting work, and update it when a decision changes.

## Principles

- Stay framework-agnostic: act on the DOM through the proxy. Don't add per-framework code unless it's an optional source-mapping plugin.
- Respect the project's CSS framework: express changes in its vocabulary (Tailwind/Bootstrap classes) and snap to its scale.
- Live previews must never mutate the target app's state; they're overrides that can be thrown away.
- The LLM applies edits to source, except a pure class swap the person asks the canvas to write, where it finds the one place with certainty (off until they turn it on). Keep the payload rich enough that it can find the element without `file:line`.

## Map

Read the file for the area before you change it.

- [Board and camera](docs/code/board.md): the board and its camera, screens, panels, keys, the wheel, menus, undo, notes, lines, headings, layers tree, element bar, saving the board.
- [Edits and verification](docs/code/edits.md): tracked edits, verification, saved and merged edits, direct rows, Show similar, param routes, finding an element.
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
- `README.md` and `docs/index.html` explain how to use the canvas, to people and to AI agents. Change them with what they describe; `server/docs.test.ts` fails if either misses a command-line option or an MCP tool. `docs/` is the public site: `npm run docs:publish` copies what is committed there to the public `Design-canvas-docs` repo, which GitHub Pages serves, leaving out `gaps.md` and the `plan-*.md` files. Publish after changing it, and write the rest for anyone to read.
- The canvas's files in a project go through `server/ownFile.ts`, and new routes on the canvas's port get its Origin check without asking: leave both that way.
- A project's source is written only through `server/sourceFile.ts`, which can only put one class where another was. Never give it a function that takes text to write.
- A panel, view, card, overlay or dialog fails by itself (`PartBoundary.tsx`; `CardBoundary.tsx` for what's on the board): mount a new one inside a boundary, name it as the person would, and keep what must not be lost outside it (`claudeDraft.ts`); a `resetKey` must stay the same between renders where nothing changed, and `data-part` stand-ins (`testParts.ts`) test a new mount. Screens' frames are never wrapped in one with something else.
- Keep `useShell.ts` a wiring of hooks and `App.tsx`, `BoardArea.tsx` and `Panel.tsx` a composition of components taking the domains in `domains.ts`; put new logic in a plain module with a unit test, or in the hook that owns that state. `npm run lint` refuses a function over cognitive complexity 15.
- Add a Playwright flow in `e2e/` for any new user-facing flow that crosses the shell/inspector boundary.
