# CLAUDE.md — Canvas

A framework-agnostic visual canvas: load any running web app (React, Angular, Vue, plain HTML) through a local proxy, tweak text size and spacing visually, and send the edits as structured data to Claude Code (via MCP) to apply to source.

**[SPEC.md](SPEC.md) is the source of truth** for goals, architecture, the edit payload format and phases. Read it before starting work, and update it when a decision changes.

## Principles

- Stay framework-agnostic: act on the DOM through the proxy. Don't add per-framework code unless it's an optional source-mapping plugin.
- Respect the project's CSS framework: express changes in its vocabulary (Tailwind/Bootstrap classes) and snap to its scale.
- Live previews must never mutate the target app's state; they're overrides that can be thrown away.
- The LLM applies edits to source. Keep the payload rich enough that it can find the element without `file:line`.

## Status

Phases 1 and 2 done: the infinite canvas, a board of screens and sticky notes, breakpoint-scoped edits mirrored across screens, framework detection (`server/detect.ts`), Tailwind/Bootstrap scale snapping with class-swap payloads (`src/shell/scale.ts`), off-scale guardrails, safe mode (`server/safe.ts`), saved-board validation and the gesture edge cases. Phase 2 gaps: custom Tailwind 3 config values aren't read, and detection doesn't use class patterns. Next is phase 3 (MCP server, context layer, verification). After SPEC phase 3b comes `docs/plan-comments.md` (local comments, anchors and history, no server). Multiplayer and hosting are parked in `docs/plan-hosting.md`; don't build toward them beyond the seams in the comments plan.

## Working in this repo

- `npm run lint`, `npm run typecheck`, `npm test` and `npm run test:e2e` must pass before a commit. See README.md "Developing the canvas" for what each covers and the code conventions.
- Keep `App.tsx` a composition of hooks and components; put new logic in a plain module with a unit test, or in the hook that owns that state.
- Add a Playwright flow in `e2e/` for any new user-facing flow that crosses the shell/inspector boundary.
