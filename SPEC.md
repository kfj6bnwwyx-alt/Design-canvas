# Canvas — spec

A framework-agnostic visual canvas for tweaking a running web app (text size, padding, spacing…) and sending those tweaks to an LLM (Claude Code) to apply to the source. Direct writes to the codebase come later.

## Goals

- **Any framework.** React, Angular, Vue, Svelte and plain HTML all work with no per-framework setup.
- **Basic visual tweaks.** Font size, line height, font weight, padding, margin and gap to start.
- **Respect the CSS framework.** When the project uses Tailwind or Bootstrap, tweaks snap to that framework's scale and are expressed as class changes (`p-3 → p-4`), not raw pixels.
- **Infinite canvas.** The app sits in a device-sized frame on a canvas you can pan and zoom, like a design tool.
- **Save to the LLM first.** Edits leave the canvas as structured data that Claude Code applies to source. Writing directly to the codebase is a later, optional phase.

## Non-goals (for now)

- Drag-and-drop layout or adding new elements.
- Its own source rewriting for every framework. The LLM does the rewrite.
- Hosting or multiplayer (parked in [docs/plan-hosting.md](docs/plan-hosting.md)). Comments shared through git are planned in [docs/plan-comments.md](docs/plan-comments.md).

## Architecture

```
┌─ Canvas app ─────────────────────────────┐
│  pan/zoom canvas → frame → iframe        │
│    → proxied dev server                  │
│  inspector panel (font size, padding…)   │
│  pending-edits list  →  [Send to Claude] │
└───────────────┬──────────────────────────┘
                │ structured edits
        MCP server (+ edits.json fallback)
                │
        Claude Code applies them to source
```

### 1. Proxy + iframe
The canvas runs a local proxy in front of the target app's dev server (any port and any framework). It injects the inspector script into served HTML and passes HMR/websocket traffic through. The canvas shows the proxied app in an iframe.

The proxy serves the canvas itself under `/__canvas/` on the same port, so the shell and the app share one origin.

**Safe mode.** The iframe runs the real app against its real backend, and an iframe alone isolates nothing: in Interact mode a click can write to the dev database. In safe mode the proxy answers `POST`, `PUT`, `PATCH` and `DELETE` from the app (HTTP and websocket upgrades to non-HMR paths) with a refusal instead of forwarding them, and the canvas shows a small "blocked a write" notice naming the request. Off by default when you run the canvas yourself (`canvas --safe` turns it on); always on for guests if hosting is ever built (see [docs/plan-hosting.md](docs/plan-hosting.md)). An allow-list (`--allow /api/search`) lets read-only `POST` endpoints through. HMR sockets are recognised by Vite's subprotocol or by exact dev-server paths (`/ws`, `/_next/webpack-hmr`, …), so an app socket at `/ws/chat` is refused; one at exactly `/ws` would pass. **Limit:** safe mode only sees requests made to the canvas's own origin. An app that calls its API at an absolute URL (another port, Supabase, Firebase) writes straight from the iframe, and safe mode can't stop it; that needs a browser-level block (for example a CSP `connect-src` injected with the inspector), not yet built.

### 1b. Infinite canvas
The iframe sits in a device frame (Desktop 1440×900, Laptop 1280×800, Tablet 768×1024, Mobile 390×844) on a pannable, zoomable canvas, drawn with a CSS transform so the page keeps its real width and media queries.
- Input follows Figma: scroll pans (Shift: sideways); pinch or ⌘/Ctrl + scroll zooms at the cursor; Space + drag, middle-drag or the hand tool (H) pans; ⌘+/⌘− zoom; ⇧0 100%, ⇧1 fit, ⇧2 selection; Esc or clicking empty canvas deselects; ⇧↵/↵ select parent/child; ⌘\ hides the UI; ? lists shortcuts.
- Tools: Inspect (V) owns clicks and scrolling over the page; Interact (I) hands clicks, plain keys and scrolling back to the page. The inspector forwards canvas gestures and shortcuts so they work with the pointer or focus in the page. One shortcut table (`src/shared/input.ts`) serves both sides.
- Switching device animates: the frame size and the camera spring together (critically damped, ~350ms for most of the move, interruptible; reduced motion jumps). Zoom commands use the same spring; direct manipulation never animates.
- Controls are grouped by scope: canvas-wide controls (tools, insert, arrange, zoom) float over a full-height canvas in a bottom-centre toolbar; the right panel shows the selection's properties (element styles, screen size and page, note colour). No floating popovers over the canvas besides frame names.
- Keep the chrome small: a 36px toolbar, a 240px panel, icon buttons with shortcut tooltips.
- A board of several frames (any page, any device), each with its own iframe and inspector, plus sticky notes. Frames move by dragging their name; *Tidy up* lines them up. The layout persists per target in browser storage. One element selection across the board; edits remember their frame and record the element's `page`.
- **Saved board.** The stored board is a small versioned document (`{ version, frames, stickies }`; the camera isn't saved, it fits the board on load). On load (`parseBoard` in `src/shell/board.ts`), positions must be finite and within ±1,000,000, ids unique, paths same-origin (`/…`, never `//host`), and frames and stickies capped at 50 and 500; invalid entries are dropped one by one rather than discarding the board, unknown devices and sticky colours fall back to defaults, and an unknown version falls back to the default board. Unavailable storage and quota errors never break the canvas. Saves are debounced, never per pointer event, and flushed on `pagehide`. The same validation runs on anything read from `.canvas/` or, later, a synced board.
- Previews mirror into every frame showing the same page (element found by selector) and replay when a frame loads that page, except into a frame that holds its own variant (section 8).
- **Copyable names.** Every frame and the selected element have a readable name, such as `Orders · /orders · Tablet` or `Orders header · /orders · Tablet`, built from the frame name, page and device, plus the element's text or component. The selection panel shows it as text that copies on click, Enter or Space, with "Copied" feedback only after the clipboard call succeeds and selectable text when it fails; ⌘⇧C copies it from anywhere. Dragging a frame by its name stays as it is. Pasting a name into Claude is enough to point at that thing: the MCP server resolves names (section 6).
- **Gesture edge cases:**
  - Block Chrome's two-finger history swipe while the canvas is open (`overscroll-behavior-x: none` on the document and the stage), restored when the canvas closes.
  - Release held keys (Space-to-pan) and end any gesture on `blur`, `visibilitychange` and `pointercancel`; handle `lostpointercapture`.
  - In Inspect mode, a wheel over a scroll area in the page that can still scroll in that direction scrolls it; at its limit, or over anything else, the canvas pans. Pinch and ⌘/Ctrl + wheel always zoom.
  - Don't arm Space-to-pan while a field in the page or panel has focus.
  - Each case gets a Playwright test in `e2e/`. Trackpad history swipes need a real device check and are reported as such.
- Later: include stickies in what's sent to Claude as free-form notes; persist edits; save the board into the target project.

### 2. Inspector (injected script)
- Hover outlines the element; click selects it.
- Reads computed styles, classes, text content and a trimmed outerHTML.
- Applies live previews through an injected stylesheet or inline overrides, never by mutating the app's state.
- Talks to the canvas shell over `postMessage`.

### 3. CSS framework awareness
- **Detection** (`server/detect.ts`, served at `/__canvas/api/project`) reads the folder given by `--project` (default: where the CLI runs), walking up to the nearest `package.json`: the UI framework from its dependencies; Tailwind from `tailwindcss` / `@tailwindcss/*` packages or a `tailwind.config.*` file (version from `node_modules`, else the declared range); Bootstrap from its packages. Files are read as text; project code never runs. The board title shows the result (`localhost:5173 · React · Tailwind 4`), with what was and wasn't read in its tooltip. Not yet: detection from class patterns on the element.
- **Tailwind:** v4 themes are read from CSS `@theme` blocks (`--spacing`, `--text-*`, `--breakpoint-*`; plain px/rem only). v3 uses the default theme: custom values in `tailwind.config.*` would need running the config, so they aren't read yet, and the tooltip says so. Arrows and scrubbing step through the spacing keys (v4: multiples of `--spacing`), named text sizes and `leading-*`; changes are class swaps.
- **Bootstrap:** spacing `0–5`, `gap-0…5`, `fs-1…6` and `fw-*` utilities, stepping through the default spacers. Line height (`lh-*` is relative) stays raw CSS.
- **None / plain CSS:** raw values, recorded as a CSS property change.
- **Guardrails:** an edit whose new value is off the scale (an arbitrary Tailwind value like `pt-[13.5px]`, a Bootstrap value with no utility) is flagged on its field, in the pending-edits list ("Off the Tailwind scale") and in the payload (`"offScale": true`). A flag warns; it never blocks, and stepping with the arrows snaps back onto the scale. Not yet: flagging an edit that overrides a design token, which needs the token data from the context layer (section 7).

### 4. Source mapping (optional, improves accuracy)
- With no mapping, an edit carries the selector, classes, text and DOM snippet, and the LLM greps for the element.
- Later: build plugins that add `data-source="file:line"` (React via Babel/SWC, Vue via a Vite plugin). Angular needs a template transform and comes after those.

### 5. Edit payload
```json
{
  "id": "e_01",
  "framework": "angular",
  "css": "tailwind",
  "element": {
    "source": "src/app/card/card.component.html:42",
    "page": "/orders",
    "selector": "app-card > .header",
    "classes": "p-3 text-sm font-medium",
    "text": "Recent orders",
    "html": "<div class=\"header p-3 text-sm font-medium\">Recent orders</div>"
  },
  "changes": [
    { "prop": "padding-top", "from": "p-3",     "to": "pt-4" },
    { "prop": "font-size",   "from": "text-sm", "to": "text-base" },
    { "prop": "gap",         "from": "12px",    "to": "gap-[13.5px]", "offScale": true }
  ],
  "status": "pending"
}
```

With a CSS framework, `from` is the class that sets the property today, narrowest first (`pt-*`, else `py-*`, else `p-*`), or the computed CSS value when no class does; `to` is the class for the new value. So `p-3 → pt-4` means "keep `p-3` for the other sides and override the top". Without a framework both are CSS values. The shell keeps the raw CSS values beside each change (`TrackedEdit.values`) for previews and replays.

Status moves `pending → applied → verified`, or to `failed` with a reason (section 6).

Breakpoint edits: a change can be limited to the active device's width range. It then carries `"breakpoint": "Tablet"` and `"media": "(min-width: 768px) and (max-width: 1279.98px)"`, and its live preview only applies while the frame matches. With Tailwind, `to` carries the prefix for that range from the project's breakpoints: Mobile `max-md:`, Tablet `md:max-xl:`, Laptop `xl:max-[1440px]:`, Desktop `min-[1440px]:` (arbitrary `min-[…]`/`max-[…]` where no breakpoint lines up). Bootstrap utilities only go up from a breakpoint, so a range can't be a class: device-only changes stay raw CSS there.

### 6. Delivery to the LLM
- **MCP server** run by the canvas, with tools `get_pending_edits`, `mark_applied(id)`, `mark_failed(id, reason)` and `resolve_name(name)`, which turns a copied name (section 1b) into its frame, page, anchor and pending edits. You press **Send**, then Claude Code pulls the edits and applies them. It also serves the context layer (section 7) as MCP resources.
- **Fallbacks:** write `.canvas/edits.json` in the target project; copy a ready-made prompt to the clipboard (works with any LLM).
- **Verification.** Claude's `mark_applied` is a claim, not the result. After it, the canvas waits for the app to reload (HMR), re-finds the element and compares its computed styles with the requested change, in every frame whose device matches the edit's breakpoint. A match marks the edit `verified`; a mismatch marks it `failed` with the difference (`padding: wanted 16px, got 12px`) so it can be sent again. An edit Claude never reports on is checked the same way on the next reload.

### 7. Context layer
What Claude needs to apply an edit the way the project would, gathered in one place instead of rediscovered by grepping on every edit.

- **Project context,** built by the CLI on start and cached in `.canvas/context.json` (refreshed when the config files it reads change):
  - framework and CSS framework (section 3);
  - the scale and design tokens: Tailwind theme, CSS custom properties, Bootstrap variables;
  - breakpoints;
  - a component index: component name → file, from the source plugins (section 4) where present, otherwise from the file tree;
  - pointers to the project's own convention docs (`CLAUDE.md`, `AGENTS.md`, `DESIGN.md`, a style guide) if they exist.
- **Edit context,** attached to each edit when it's sent:
  - the component and `file:line`, when known;
  - how many other elements on the page render from the same component or match the same selector, so Claude (or you) can tell "this one" from "all of them" (see Known hard cases);
  - the token each value comes from and goes to (`spacing.3 → spacing.4`);
  - before and after screenshots, cropped to the element.
- **Delivery:** MCP resources `canvas://context` and `canvas://edits/{id}/context`, so Claude pulls only what an edit needs. The `.canvas/edits.json` and clipboard fallbacks inline the same data.
- The guardrails (section 3) read the scale and tokens from here.
- **Themes.** The context also records how the app switches theme: a class or attribute on `<html>` (`dark`, `data-theme`), a known library (`next-themes`, Bootstrap's `data-bs-theme`), or only `prefers-color-scheme`. When it's a class or attribute, the canvas offers one global theme selector that sets it in every frame and in its own chrome. When the app only follows `prefers-color-scheme`, the selector is omitted and the panel says why: a page in an iframe can't be told a different system theme. Never invent themes or set one per frame.

### 8. Variants
Compare versions side by side before anything goes to Claude.

- **Duplicate as variant** copies a frame. The copy holds its own edit set: edits made in it stay in it and don't mirror to other frames on the same page, and edits made elsewhere don't reach it. The original keeps the shared edits.
- Each variant has a readable name (`Orders · roomy`, `Orders · compact`) and keeps the original's page, device and theme, so only the edits differ.
- **Send this one** sends the variant's edit set to Claude and marks the others as not chosen; **Discard** removes a variant without touching the original or shared edits.
- Variants are preview-only until sent: the app's source doesn't change, and Claude sees only the chosen set (plus, optionally, the rejected ones as context).
- Claude can propose variants too, through an MCP tool `propose_variant(frame, name, changes)` that adds a frame with that edit set, for a "show me two options" request.

## Phases

| Phase | Deliverable | Estimate |
|---|---|---|
| 1 | Proxy + iframe + inspector with live tweaks | 1–2 weeks |
| 2 | Framework detection, snapping to the scale, guardrails, pending-edits list; safe mode, saved-board validation, gesture edge cases. **Done**, except reading custom Tailwind 3 config values and detection from class patterns | 1.5–2 weeks |
| 3 | MCP server + Claude Code applying edits, context layer with theme detection, verification after apply, copyable names | ~2 weeks |
| 3b | Variants: per-frame edit sets, send one, `propose_variant` | ~1 week |
| 4 | `file:line` source plugins (React, Vue; Angular after) | 1–2 weeks |
| 5 | Optional: write simple Tailwind class swaps directly, without the LLM | 1–2 weeks |

Phases 1–3 make the first usable version; 3b comes before 4 and before any collaboration work, since it needs no infrastructure. Phase 4 makes the context layer sharper (exact `file:line` and component names) but isn't needed for it.

Two follow-on plans:

- [docs/plan-comments.md](docs/plan-comments.md) (scheduled after 3b, local, no server): durable anchors, persisted edits, comments shared through git, Claude acting on comments, an activity log. Its phase A can run alongside 3b.
- [docs/plan-hosting.md](docs/plan-hosting.md) (parked): multiplayer, a hosted relay, review mode, a guest MCP endpoint and rough costs.

Order: 1 → 2 → 3 → 3b → comments A–C → 4 → 5. Phase 4 can move earlier if the context layer needs exact `file:line` sooner.

## Known hard cases

- Tailwind `text-*` sizes also set a line height. The preview only changes `font-size`, so after Claude swaps `text-sm → text-base` the line height can differ from what the canvas showed.
- Classes built at runtime (`clsx`, conditionals, props). Flag these as "ambiguous" in the payload and let the LLM decide.
- Elements rendered in many places from one component (a list item). Ask whether the edit applies to the component or this one instance.
- Shadow DOM / web components. Selection needs to pierce shadow roots.
- Cross-origin iframes. Avoided by the proxy, which serves everything from one origin.

## Open decisions

- ~~Shell tech~~: a local web app started by a `canvas` CLI (decided in phase 1). A desktop wrapper can come later.
- ~~Stack for the shell UI~~: Vite + React + TypeScript (decided in phase 1).
- Name. (`canvas` is taken on npm, so the package is `visual-canvas` for now.)
- ~~Multiple frames~~: a board of frames you add, move and resize (decided).

## Prior art to review

Onlook (React + Tailwind, writes back), Storybook (rendering across frameworks), LocatorJS (DOM → source), Pinegrow (aware of Tailwind/Bootstrap), ibelick's [create-canvas](https://github.com/ibelick/ui-skills/tree/main/skills/create-canvas) skill (a canvas Claude builds inside the app; source of the safe-mode, saved-board, gesture, copyable-name and variant rules above).
