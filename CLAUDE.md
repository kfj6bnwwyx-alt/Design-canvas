# CLAUDE.md — Canvas

A framework-agnostic visual canvas: load any running web app (React, Angular, Vue, plain HTML) through a local proxy, tweak text size and spacing visually, and send the edits as structured data to Claude Code (via MCP) to apply to source.

**[SPEC.md](SPEC.md) is the source of truth** for goals, architecture, the edit payload format and phases. Read it before starting work, and update it when a decision changes.

## Principles

- Stay framework-agnostic: act on the DOM through the proxy. Don't add per-framework code unless it's an optional source-mapping plugin.
- Respect the project's CSS framework: express changes in its vocabulary (Tailwind/Bootstrap classes) and snap to its scale.
- Live previews must never mutate the target app's state; they're overrides that can be thrown away.
- The LLM applies edits to source. Keep the payload rich enough that it can find the element without `file:line`.

## Status

Phases 1–3 done: the infinite canvas and board, breakpoint-scoped edits, framework detection and scale snapping (`src/shell/scale.ts`), guardrails, safe mode, sending edits to Claude (`server/edits.ts`, `useSentEdits.ts`), the MCP server (`server/mcp.ts`), verification after apply (`useVerification.ts`), the context layer (`server/context.ts`) with a theme menu, and copyable names (`names.ts`, `resolve_name`). Claude on the canvas: a ready-for-dev flag (`FrameModel.ready`), its status line and marker (`set_status`, `AgentPresence.tsx`), and `screenshot_page` (`server/screenshot.ts`). The gaps are listed in [docs/gaps.md](docs/gaps.md); update it when you close or find one. Phase 3b done too: variants with their own edit groups (`TrackedEdit.group`, `forkEdits`, `findEdit` in `src/shell/edits.ts`), *Send this version*, and `propose_variant` (`src/shell/useProposals.ts`). Comments phase A done: anchors (`src/inspector/anchors.ts`), edits persisted across reloads (`src/shell/savedEdits.ts`), the activity log (`server/activity.ts`). Comments phase B done: threads in `.canvas/comments.json` (`server/comments.ts`, `src/shared/comment.ts`), the Comment tool and pins (`src/inspector/pins.ts`, `src/shell/pins.ts`, `CommentPins.tsx`), the Comments panel (`CommentsPanel.tsx`). Comments phase C done: Ask Claude on a thread, the MCP comment tools and `suggest_edits`; suggested edits carry their thread (`Edit.thread`) and the server resolves the thread once they're all verified. @mentions (`src/shared/mentions.ts`, `MentionField.tsx`): `@Claude` asks Claude, and threads that mention you are flagged. The board is saved in `.canvas/board.json` (`server/board.ts`). Notes and connector lines live on the board (`Note`, `Connector` in `src/shell/board.ts`; `notes.ts`, `connectors.ts`, `NoteCard.tsx`, `Connectors.tsx`) and Claude reads them with `get_board_notes` (`src/shared/boardNotes.ts`). The proxied app runs on its own origin (`--app-port`, default the canvas's + 1); the shell and inspector talk only over `postMessage` after a hello/welcome handshake (`src/inspector/handshake.ts`). Draft screens: HTML in `.canvas/drafts/`, served on the app's origin (`server/drafts.ts`, `src/shared/drafts.ts`, `draft_screen`, `promote_draft`, `--no-app`). Text in a draft changes in place (`src/inspector/textEditor.ts`, `src/shell/draftDocument.ts`). Undo and redo over the board, edits and draft text: `src/shell/useUndo.ts`, `history.ts`. Local review of a deployed site: `--review`. Claude from the board: runs of `claude -p` from the server (`server/claude/`, `--no-claude`), the ask box and Claude tab (`AskBar.tsx`, `ClaudePanel.tsx`, `useClaude.ts`), and options to pick between (`options.ts`, `useOptions.ts`). Browser flows use `fixtures/fake-claude.mjs` in place of the command. Multiplayer and hosting are parked in `docs/plan-hosting.md`; don't build toward them beyond the seams in the comments plan.

## Working in this repo

- `npm run lint`, `npm run typecheck`, `npm test` and `npm run test:e2e` must pass before a commit. See README.md "Developing the canvas" for what each covers and the code conventions.
- Keep `App.tsx` a composition of hooks and components; put new logic in a plain module with a unit test, or in the hook that owns that state.
- Add a Playwright flow in `e2e/` for any new user-facing flow that crosses the shell/inspector boundary.
