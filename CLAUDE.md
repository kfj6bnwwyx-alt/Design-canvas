# CLAUDE.md — Canvas

A framework-agnostic visual canvas: load any running web app (React, Angular, Vue, plain HTML) through a local proxy, tweak text size and spacing visually, and send the edits as structured data to Claude Code (via MCP) to apply to source.

**[SPEC.md](SPEC.md) is the source of truth** for goals, architecture, the edit payload format and phases. Read it before starting work, and update it when a decision changes.

## Principles

- Stay framework-agnostic: act on the DOM through the proxy. Don't add per-framework code unless it's an optional source-mapping plugin.
- Respect the project's CSS framework: express changes in its vocabulary (Tailwind/Bootstrap classes) and snap to its scale.
- Live previews must never mutate the target app's state; they're overrides that can be thrown away.
- The LLM applies edits to source. Keep the payload rich enough that it can find the element without `file:line`.

## Status

Phase 1 done: proxy (`server/`), injected inspector (`src/inspector/`), Vite + React shell with an infinite pan/zoom canvas, live tweaks and a pending-edits list (`src/shell/`). Edits carry raw CSS values. Next is phase 2 (framework detection and scale snapping, behind `CssScale` in `src/shell/scale.ts`). See README.md for commands; `npm test` and `npm run typecheck` must pass.
