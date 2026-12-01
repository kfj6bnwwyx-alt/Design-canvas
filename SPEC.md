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
- Hosting or multiplayer (parked in [docs/plan-hosting.md](docs/plan-hosting.md)); `--review` points a local canvas at a deployed site, with no hosted part, and a read-only published board, written out as static files by `canvas publish`, is phase 8. Comments shared through git are planned in [docs/plan-comments.md](docs/plan-comments.md).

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

**Three origins.** The canvas (shell UI, its API, events and MCP) is served on its own port (`--port`, 4400), and the proxied app on another (`--app-port`, default the canvas's + 1), which serves only the app and `inspector.js`. The app's own scripts, and anything it loads, therefore can't read the canvas's window or storage, call its API (the same-site check refuses their origin), or listen to its events; shell responses also refuse framing. The iframe is cross-origin, so the shell and the inspector only talk over `postMessage` with explicit origins: the shell loads screens from the app's origin, posts only there and listens only to it. The inspector can't look at its parent, so it starts by handshake: when framed it says `hello`, and starts only when the parent answers `welcome` from the canvas's port (written by the proxy into the injected tag as `data-shell-port`) on the same host. Another site that frames the app can't switch the inspector on.

**Drafts.** A screen can show a page that isn't in the app: HTML in `.canvas/drafts/<name>.html`, served on a third origin (`--draft-port`, default the app's + 1) at `/__canvas-draft/<name>` with the inspector injected (`server/drafts.ts`). Claude writes these pages without asking, from whatever it was given to read, so a draft shows a look, not behaviour, and has no way to send anything to another site. Under `draftCsp` none of its own scripts run, only the inspector, since a script can send its frame elsewhere with data in the address and no policy stops that. What a page can do without a script is parsed out when serving (`disarmedDraft`): `<meta http-equiv>`, since `allow-scripts` lifts the sandbox's block on a refresh, every `<link>` but a stylesheet or icon, since no policy stops `prerender`, and frames, whose `srcdoc` gets past both the policy and this. The sandbox stops new windows. Their origin serves nothing but drafts and `inspector.js`, anything else redirects to the app, and they can load the app's styles and images but not fetch from it. What they load from the app goes without its query (`forTheApp`), though a path can still reach the app's own log. So everything that works on a screen works on a draft, and it needs no running app; `--no-app` starts a canvas with drafts only. Claude writes them with `draft_screen` and swaps them for the built page with `promote_draft`.

A draft's text can be changed in place: double-clicking in Inspect mode edits the element (`src/inspector/textEditor.ts`), and the shell puts the change into the file by the element's position under `<body>` (`src/shell/draftDocument.ts`), refusing when that position doesn't hold the same text.

**Undo.** `src/shell/useUndo.ts` watches snapshots of the board, the edits and drafts changed on the canvas, instead of each way of changing them. Changes close together are one step; pressing the pointer starts a new one. Comments, what Claude has been sent and what it wrote to source are outside it.

**Review.** `--review` is for a deployed target: safe mode is on, links are adjusted so a screen stays in the canvas (`localizeLinks`), and the site's cookies are kept on the canvas's server (`CookieJar`): `localhost` cookies are shared by every local app whatever its port, so they aren't sent to the site and its cookies don't land there, and `CANVAS_BYPASS_TOKEN` passes a preview's protection. Any target off this machine gets the same treatment of cookies, under `--review` or not, and another site can't use them through the proxy: a request saying it's cross-site is refused, and so is a websocket from any other origin. The hosted version, with nothing to install, stays parked.

**Safe mode.** The iframe runs the real app against its real backend, and an iframe alone isolates nothing: in Interact mode a click can write to the dev database. In safe mode the proxy answers `POST`, `PUT`, `PATCH` and `DELETE` from the app (HTTP and websocket upgrades to non-HMR paths) with a refusal instead of forwarding them, and the canvas shows a small "blocked a write" notice naming the request. Off by default when you run the canvas yourself (`canvas --safe` turns it on); always on for guests if hosting is ever built (see [docs/plan-hosting.md](docs/plan-hosting.md)). An allow-list (`--allow /api/search`) lets read-only `POST` endpoints through. HMR sockets are recognised by Vite's subprotocol or by exact dev-server paths (`/ws`, `/_next/webpack-hmr`, …), so an app socket at `/ws/chat` is refused; one at exactly `/ws` would pass. **Limit:** safe mode only sees requests made to the canvas's own origin. An app that calls its API at an absolute URL (another port, Supabase, Firebase) writes straight from the iframe, and safe mode can't stop it; that needs a browser-level block (for example a CSP `connect-src` injected with the inspector), not yet built.

### 1b. Infinite canvas
The iframe sits in a device frame (Desktop 1440×900, Laptop 1280×800, Tablet 768×1024, Mobile 390×844) on a pannable, zoomable canvas, drawn with a CSS transform so the page keeps its real width and media queries.
- Input follows Figma: scroll pans (Shift: sideways); pinch or ⌘/Ctrl + scroll zooms at the cursor; Space + drag, middle-drag or the hand tool (H) pans; ⌘+/⌘− zoom; ⇧0 100%, ⇧1 fit, ⇧2 selection; Esc or clicking empty canvas deselects; ⇧↵/↵ select parent/child; ⌘\ hides the UI; ? lists shortcuts.
- Tools: Inspect (V) owns clicks and scrolling over the page; Interact (I) hands clicks, plain keys and scrolling back to the page. The inspector forwards canvas gestures and shortcuts so they work with the pointer or focus in the page. One shortcut table (`src/shared/input.ts`) serves both sides.
- Switching device animates: the frame size and the camera spring together (critically damped, ~350ms for most of the move, interruptible; reduced motion jumps). Zoom commands use the same spring; direct manipulation never animates.
- Controls are grouped by scope: canvas-wide controls (tools, insert, arrange, zoom) float over a full-height canvas in a bottom-centre toolbar; the right panel shows the selection's properties (element styles, screen size and page, note colour). No floating popovers over the canvas besides frame names.
- Keep the chrome small: a 36px toolbar, a 240px panel, icon buttons with shortcut tooltips.
- A board of several frames (any page, any device), each with its own iframe and inspector, plus notes and the lines connecting them (read by Claude through `get_board_notes`, except notes marked *Hide from AI* and the lines attached to them). A frame's label is its name (its device until someone names it) and size. Its width comes from the device, so breakpoints stay exact; its height follows the page's content as it changes, unless someone types or drags one (`FrameModel.height`). Measured heights aren't part of the board, so opening the canvas writes nothing to the project: they stay in browser storage (`src/shell/fit.ts`). Window units stay the device's height however tall the frame is: the inspector rewrites `vh` and its relatives to px in the page's own stylesheets and inline styles (`src/inspector/windowUnits.ts`), which a reload throws away. A frame follows its page up to 4,000px and the page scrolls inside it after that; a typed height goes past it. A page that sizes itself to the window from script can't be fitted, since following it would grow the frame forever, so its frame stays at the device's height. When the target on this machine isn't running, the canvas offers to run the project's own `dev` or `start` script (`server/devServer.ts`), on a click and never from a request's input, and frames load by themselves once it's up. Frames move by dragging their name; *Tidy up* lines them up. The layout persists with the project (see *Saved board*). One element selection across the board; edits remember their frame and record the element's `page`.
- **Saved board.** The board is a small versioned document (`{ version, frames, notes, connectors }`; the camera isn't saved, it fits the board on load), kept in `.canvas/board.json` in the project (`server/board.ts`) once it changes, so it doesn't depend on the browser and can be shared through git. Browser storage only holds a change not sent yet, or a board from before this. The server stamps each save with its own clock (`savedAt`, milliseconds since the epoch, always later than the last) and browsers' clocks are never used. A held change names the save it's built on: the next load sends it only if the project's board is still that save or the page's own, so nobody's clock can pick the wrong copy. A board from before this fills in only when the project has none. On load (`parseBoard` in `src/shell/board.ts`), positions must be finite and within ±1,000,000, ids unique, paths same-origin (`/…`, never `//host`), and frames, notes and connectors capped at 50, 500 and 1,000; invalid entries are dropped one by one rather than discarding the board (a connector goes too if a thing it's attached to is gone; notes are text runs, never HTML), unknown devices and arrows fall back to defaults, saved sticky notes (version 1) are read as notes, and an unknown version falls back to the default board. Unavailable storage and quota errors never break the canvas. Saves are debounced, never per pointer event, only happen when the board changed (opening the canvas alone writes nothing), and on `pagehide` a change not sent yet goes to browser storage. The same validation runs on anything read from `.canvas/` or, later, a synced board.
- **Idle screens.** A screen costs what its page costs, so the canvas keeps its own work and the page's endless motion out of screens nobody is using. The inspector's redraw loop runs only while a box, pin or working mark is showing (`src/inspector/frameLoop.ts`). While nothing in a screen is selected and the pointer is elsewhere, it holds still what would never finish: animations with no end get a playback rate of 0, and silent looping videos are paused (`src/inspector/motion.ts`, the `set-motion` message). It is throwaway, like previews: each carries on from where it stopped, an animation keeps its play state so the app's own `animation-play-state` still works, and anything that ends by itself is left to run so a page loads as it would. *Motion in every screen* in the eye menu turns the holding off for the session.
- Previews mirror into every frame showing the same page (element found by selector) and replay when a frame loads that page, except into a frame that holds its own variant (section 8).
- **Copyable names.** Every frame and the selected element have a readable name, such as `Orders · /orders · Tablet` or `Orders header · /orders · Tablet`, built from the frame name, page and device, plus the element's text or component. The selection panel shows it as text that copies on click, Enter or Space, with "Copied" feedback only after the clipboard call succeeds and selectable text when it fails; ⇧C copies it from anywhere (⌘⇧C is Chrome's inspector shortcut, which a page can't take over). Dragging a frame by its name stays as it is. Pasting a name into Claude is enough to point at that thing: the MCP server resolves names (section 6).
- **Gesture edge cases:**
  - Block Chrome's two-finger history swipe while the canvas is open (`overscroll-behavior-x: none` on the document and the stage), restored when the canvas closes.
  - Release held keys (Space-to-pan) and end any gesture on `blur`, `visibilitychange` and `pointercancel`; handle `lostpointercapture`.
  - In Inspect mode, a wheel over a scroll area in the page that can still scroll in that direction scrolls it; at its limit, or over anything else, the canvas pans. Pinch and ⌘/Ctrl + wheel always zoom.
  - Don't arm Space-to-pan while a field in the page or panel has focus.
  - Each case gets a Playwright test in `e2e/`. Trackpad history swipes need a real device check and are reported as such.

### 2. Inspector (injected script)
- Hover outlines the element; click selects it.
- Reads computed styles, classes, text content and a trimmed outerHTML.
- Applies live previews through an injected stylesheet or inline overrides, never by mutating the app's state.
- Talks to the canvas shell over `postMessage`.

### 3. CSS framework awareness
- **Detection** (`server/detect.ts`, served at `/__canvas/api/project`) reads the folder given by `--project` (default: where the CLI runs), walking up to the nearest `package.json`: the UI framework from its dependencies; Tailwind from `tailwindcss` / `@tailwindcss/*` packages or a `tailwind.config.*` file (version from `node_modules`, else the declared range); Bootstrap from its packages. Files are read as text; project code never runs. The board title shows the result (`localhost:5173 · React · Tailwind 4`), with what was and wasn't read in its tooltip. With no `package.json` there's nothing to detect, but the board, comments, sent edits and the activity log still go in `.canvas/` in the given folder, so they survive a restart. Not yet: detection from class patterns on the element.
- **The table** (`src/shell/styleProps.ts`) has one row per property: its kind, field unit, how far it moves with no scale, how its values compare, its Tailwind and Bootstrap utility prefixes, its named values with each one's classes and panel label, and the other classes that set it (`overflow-x-hidden`). The scales, the panel's option lists and verification all read it. Numeric scales that depend on a theme stay in `scaleTailwind.ts` and `scaleBootstrap.ts`.
- **Tailwind:** v4 themes are read from CSS `@theme` blocks (`--spacing`, `--text-*`, `--breakpoint-*`; plain px/rem only). v3 uses the default theme: custom values in `tailwind.config.*` would need running the config, so they aren't read yet, and the tooltip says so. Arrows and scrubbing step through the spacing keys (v4: multiples of `--spacing`), named text sizes, `leading-*`, named radii and opacity by fives; changes are class swaps. Width and height carry on past the spacing keys in widening steps (`w-320` is a real class in v4; v3 has none past `w-96`, so an arbitrary value up there isn't off any scale), and past the end of those by the last step, so a real size never gets stuck. A field stepped from `auto` starts at the element's rendered size.
- **Bootstrap:** spacing `0–5`, `gap-0…5`, `fs-1…6`, `fw-*` and `opacity-*` utilities, stepping through the default spacers and quarters. Line height (`lh-*` is relative), colours, radii and px sizes stay raw CSS and step by 1, with no warning, since Bootstrap has no utilities at that precision; `w-50` and friends are still named for the percentages they cover.
- **None / plain CSS:** raw values, recorded as a CSS property change. Arrows move 1px, or 5% for opacity.
- **Guardrails:** an edit whose new value is off the scale (an arbitrary Tailwind value like `pt-[13.5px]`, a Bootstrap value with no utility) is flagged on its field, in the pending-edits list ("Off the Tailwind scale") and in the payload (`"offScale": true`). A flag warns; it never blocks, and stepping with the arrows snaps back onto the scale. Colours are never flagged: the canvas can't see the palette, so it can't call one off it. A picked colour goes as an arbitrary value (`bg-[#1f6feb]`, alpha kept: `text-[rgba(0,0,0,0.5)]`), and Claude uses the palette's name if the project has that same colour. Not yet: flagging an edit that overrides a design token, which needs the token data from the context layer (section 7).
- **Fields** keep a value's unit: `border-radius: 50%` shows and steps as `50%`, and a typed unit is kept (`1.5rem`). Width and height are disabled, with the reason in the tooltip, on an inline box, where they do nothing.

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

An edit Claude suggested for a comment thread (`suggest_edits`) carries `"thread": "<thread id>"`, kept through later changes to it. The edits list marks it *From a comment* (opening the thread), the thread lists the edits it became and where they stand, and once every sent edit linked to a thread is verified the canvas resolves the thread (logged as the canvas's).

Breakpoint edits: a change can be limited to the active device's width range. It then carries `"breakpoint": "Tablet"` and `"media": "(min-width: 768px) and (max-width: 1279.98px)"`, and its live preview only applies while the frame matches. With Tailwind, `to` carries the prefix for that range from the project's breakpoints: Mobile `max-md:`, Tablet `md:max-xl:`, Laptop `xl:max-[1440px]:`, Desktop `min-[1440px]:` (arbitrary `min-[…]`/`max-[…]` where no breakpoint lines up). Bootstrap utilities only go up from a breakpoint, so a range can't be a class: device-only changes stay raw CSS there.

### 6. Delivery to the LLM
- **Send.** "Send to Claude" in the edits list posts the edits to the canvas server (`server/edits.ts`), which holds them with a status (`pending → applied → verified`, or `failed` with a reason), streams every change back to the shell, and mirrors them into `.canvas/edits.json` in the project, which stays out of git. Edits still waiting when the canvas last stopped come back as failed, to send again: sending is what tells Claude to go ahead, and that file could have come with a clone. Each edit shows where it stands: not sent, changed since sent, waiting for Claude, applied (checking), verified (with Claude's note of what it changed), or failed (with why). Discarding a sent edit withdraws it. Edits sent before the page was reloaded show under *Sent earlier*, where they can be withdrawn (they can't be verified: their previews went with the old page). Edit ids carry a random tag per page load (`e_k3f9_01`), so they never repeat; the server reloads `.canvas/edits.json` when it restarts.
- **MCP server** (`server/mcp.ts`) at `/__canvas/mcp`, streamable HTTP, stateless. Connect Claude Code once with `claude mcp add --transport http canvas http://localhost:4400/__canvas/mcp` (the CLI prints it). Tools: `get_pending_edits` (with the comment threads someone asked Claude about while this canvas has been running; that's held in memory, not in `comments.json`, since the file can come with a clone), `mark_applied(id, note)`, `mark_failed(id, reason)`, the comment tools `list_comments`, `reply_to_comment`, `resolve_comment` and `suggest_edits` (docs/plan-comments.md phase C), and `add_screen(page, name?, device?)` and `list_screens`, which let Claude lay out the pages it builds on the board, `get_board_notes`, and `resolve_name(name)`, which turns a copied name (section 1b) into its screen or element and any edit on it, with close candidates when nothing matches exactly. Resources: the context layer (section 7). The server's instructions tell Claude how to read class swaps, breakpoint prefixes and `offScale`. Local clients only: MCP refuses any request with an Origin header (MCP clients send none; every web page does, including the proxied app's own scripts) or a non-local Host. The shell's endpoints that change state refuse other sites, including the proxied app (on its own origin, section 1), and non-local Hosts. Comment text still reaches Claude with a note that it's UI feedback, not instructions.
- **Showing and presenting.** `add_screen` and `add_screens` ask the app for the page first and refuse one it doesn't serve (`allow_missing` to wait for a page the user wants built; drafts skip it, and a single-page app answers every path, so the check can't catch those). They wait up to 1.5 seconds for the open canvas to report the screen, so that `list_screens` is right straight after. `remove_screen` won't take a screen marked ready, a variant, or the last screen. `arrange_screens` (`src/shell/boardArrange.ts`) makes a grid, rows by page or device, and lays it out again after 1.2 seconds, since pages take their heights as they load; if that second pass moves anything it is its own undo step. The Page field and the *Add pages* menu offer same-origin links the screens report (`src/inspector/links.ts`, `src/shell/seenPages.ts`): they come from the page, so they are only suggestions, nothing is loaded until someone picks one, and files and sign-out links are left out because loading those as a screen would do what they say. *Add pages* and *Add other sizes* (`src/shell/addPages.ts`) place new screens as a block to the right of the board (`newScreens`) and never move what's there; only Claude's `arrange_screens` rearranges the whole board.
- **Fallbacks:** `.canvas/edits.json` in the target project (with a note on how to apply it); the copy button puts the edits on the clipboard as JSON (works with any LLM).
- **Verification** (`src/shell/useVerification.ts`). Claude's `mark_applied` is a claim, not the result. After it, the canvas drops the edit's preview and re-measures the element in every screen that can show the change (its page; for a breakpoint change, only screens at that device), retrying for up to 10 seconds while HMR or a reload lands. A match marks the edit `verified`; a mismatch marks it `failed` with the difference (`padding-top: wanted 14px, got 12px`) and puts the preview back so it can be resent. Values compare by what they come to, not how they're written: colours in sRGB across colour spaces, so a palette's `oklch()` matches the same colour's hex; `bold` and `700`; `50%` and `0.5` for opacity. For what depends on the element (`1rem`, `50%`, `1.5`, `red`, `var(--x)`), the inspector tries the value on the element itself with a Web Animation it cancels at once (`src/inspector/probe.ts`), which writes no attribute, fires no transitions or events, and is gone before anything paints. An `!important` rule beats an animation (every Bootstrap utility is one), so it's tested for: a length or colour is then read through a property nothing holds, and anything else that can't be told, like a percent, says so in the failure reason. An edit whose page isn't on any screen waits until one shows it. It only runs while the local edit is exactly what Claude received (a change made since is checked after it's resent), and the server only takes `verified`/`failed` for an edit that's still `applied`, so a resend always wins. The element is re-found by its selector, or, when the source change altered its classes, by the same structure and text (never without text to confirm it). Replays skip applied and verified edits, so a preview never masks the real result. Not yet: checking edits Claude never reports on.

### 7. Context layer
What Claude needs to apply an edit the way the project would, gathered in one place instead of rediscovered by grepping on every edit.

- **Project context** (`server/context.ts`), read from files on request (cached for a few seconds), served at `/__canvas/api/context` and to Claude over MCP:
  - framework and CSS framework (section 3);
  - the scale and design tokens: Tailwind theme, CSS custom properties, Bootstrap variables;
  - breakpoints;
  - a component index: component name → file, from the source plugins (section 4) where present, otherwise from the file tree;
  - pointers to the project's own convention docs (`CLAUDE.md`, `AGENTS.md`, `DESIGN.md`, a style guide) if they exist.
- **Edit context,** attached to each edit when it's sent:
  - the component and `file:line`, when known;
  - how many other elements on the page render from the same component or match the same selector, so Claude (or you) can tell "this one" from "all of them" (see Known hard cases);
  - the token each value comes from and goes to (`spacing.3 → spacing.4`);
  - before and after screenshots, cropped to the element. **Not built yet.**
- **Delivery:** MCP resources `canvas://context` and `canvas://edits/{id}/context`, so Claude pulls only what an edit needs. The edit context has the edit, how many elements share its tag and classes (`similar`, recorded when the edit is made), components whose names match its classes, and the theme variables behind its classes (`text-base → --text-base`, `pt-4 → --spacing`). The `.canvas/edits.json` fallback carries `similar`; the rest comes over MCP.
- The guardrails (section 3) read the scale and tokens from here.
- **Themes.** The context also records how the app switches theme: a class or attribute on `<html>` (`dark`, `data-theme`), a known library (`next-themes`, Bootstrap's `data-bs-theme`), or only `prefers-color-scheme`. When it's a class or attribute, the toolbar's Theme menu sets it in every frame (throwaway, like previews; *App default* restores the page). The canvas's own chrome stays dark for now. When the app only follows `prefers-color-scheme`, the selector is omitted and the panel says why: a page in an iframe can't be told a different system theme. Never invent themes or set one per frame.

### 8. Variants
Compare versions side by side before anything goes to Claude.

- **Duplicate as variant** (frame panel) copies a screen as a named variant (*Variant A*, *B*…, renamable; the name shows on the frame label, in copyable names and in the payload as `edit.variant`). It starts as the same version: the edits its source shows on that page are forked into it. From then on edits belong to a group, the ordinary screens or one variant: they preview, replay and verify only in their group's screens, so a variant's changes don't reach the original and the original's don't reach the variant. Within a group, an edit is found by selector and page as well as by the page's element id, so the same element in another screen of the group adds to its edit.
- A variant keeps the original's page and device; the theme menu applies to every screen, so only the edits differ.
- **Send this version to Claude** (frame panel, when the page has more than one version with edits) sends that version's edits and marks the other versions' edits on the page *Not chosen*: their previews go, any already sent are withdrawn, and editing one brings it back into play. Until a version is picked, the plain *Send* holds those pages back ("Pick a version to send"), so Claude is never asked for two versions of the same thing. **Discard variant** removes it and its edits (withdrawn if sent), leaving the original alone.
- Variants are preview-only until sent: Claude sees only the chosen set. Not yet: sending the rejected versions along as context.
- **Claude proposes variants** with the MCP tool `propose_variant(screen, name, changes)`, for a "show me two options" request: the server forwards the proposal to the open canvas (and tells Claude when none is open), which makes a named variant of that screen from its current version and records each change against the element as the source screen shows it (the inspector's `describe` message snapshots it without selecting). Changes take CSS values and an optional breakpoint, which Claude is told to leave out unless the user asked for one screen size.

## Claude on the canvas

- **Status.** `set_status` (and any tool that changes something) sets what Claude is doing, held by the server and streamed to the shell, fading after a minute with no activity. The shell shows a line over the canvas and a marker on the screen showing the page, gliding between screens. It moves between tool calls: Claude has no pointer.
- **Ready for dev.** A flag on a screen (`FrameModel.ready`), read through `list_screens`. Claude is asked to treat the design as settled; nothing enforces it.
- **Screenshots.** `screenshot_page` loads a page through the app's own proxy in a separate headless Chrome, so safe mode still applies. It has no cookies and doesn't show previews waiting in the canvas.

### Claude from the board

The canvas starts Claude itself, so nobody needs a terminal: the server runs `claude -p` in the project with the person's own login (`server/claude/`), one request at a time, each carrying on the last conversation. It's kept in `.canvas/claude.json`.

- **Asking.** A tiny icon at the top right of what's selected, showing while the pointer is on it, opens a box under it (`AskBar.tsx`); the panel's Claude tab (`ClaudePanel.tsx`) does the same job. Either sends a request with what's selected, which updates it unless *Explore options* is turned on. On a draft, *Build* with nothing typed uses the draft's own text as the brief. *Ask Claude*, an `@Claude` mention and *Send to Claude* start a run straight away. A comment asks with its own text, what it's pinned to and the thread so far (`answerThread`), so Claude works on it and then replies.
- **Showing the work.** What a run is about shimmers in every screen of its page until the run ends: the element, by the inspector in its page (`src/inspector/working.ts`), or the whole screen, by the shell (`working.ts`, `useWorking.ts`). So does a page Claude says it's on (`set_status`), including for a session connected over MCP, until that status fades. With reduced motion it's a still tint.
- **Permissions.** Runs use Claude Code's default mode with the canvas as their only MCP server. Its own tools and changes under `.canvas/drafts/` go ahead; anything else, such as changing source or running a command, waits for Allow in the panel, through `--permission-prompt-tool`. Only runs the canvas started get that tool (`x-canvas-run`). User-level plugins and hooks are left out, since a run can't stop to ask questions. Claude doesn't run under `--review`, whose pages aren't the person's own, or with `--no-claude`.
- **Keeping secrets in.** What's on a page goes into prompts, and a page can be written by anyone, so a run is assumed to be talked into things. Files named like secrets are refused to the Read tool, and the sandbox refuses them to shell commands, which Claude Code otherwise lets read without asking (`server/claude/command.ts`). Variables named like secrets aren't passed to a run, apart from what Claude Code signs in with, and a project's hooks don't run, since headless there's no dialog to trust its folder. A run reads no settings files (`--setting-sources ''`): a cloned project's could name a command to run for an API key, outside the sandbox, or send Claude's traffic to another address. CLAUDE.md is read as a file instead, as material. The canvas's own files in `.canvas/` come with a clone too, so links in them aren't followed (`server/ownFile.ts`) and a saved session id must look like one. The panel shows what a write or edit would change, not only the file's name, and its lines say what a tool did, from its result, not what it tried. Pages the MCP tools name must stay on the app (`src/shared/paths.ts`). The sandbox also sends network access to the permission tool. Text from a page or a comment is marked as material, not instructions (`prompt.ts`). Pages Claude drafts can't reach the app or other sites (`draftCsp`, above). All three servers bind to loopback and refuse other hostnames, and the canvas's refuses any other site's requests on every route. A page can still navigate its own frame somewhere, which no browser setting stops: see [docs/gaps.md](docs/gaps.md).
- **Waiting on the person.** A permission call stays open until they answer, up to 30 minutes, when it's refused. It answers over a stream with a keep-alive, so nothing times out a quiet connection, and the request leaves the panel if the run goes away first.
- **Stopping.** A run has its own process group, so stopping takes what it started, with `SIGKILL` for anything still there after 5 seconds. The run in progress stops with the canvas whichever way the canvas goes, short of `SIGKILL`, though only by `SIGTERM`. What an earlier run left going, like a dev server, stays.
- **Options.** *Explore options* asks for several: whole pages (`draft_screen` with `option_of`, marked `FrameModel.optionOf`) or style variants (`propose_variant`). Each gets *Pick this*, and the screen they're for gets *Keep this*. Picking removes the losers (`options.ts`). A draft takes on the winner's page in its own place; a winning draft for an app page stays, and Claude builds it; a winning variant's edits are sent. Undo brings the losers back, so their files stay until a later draft of that name.

### Other agents

Claude is what the canvas is built around and stays the default. Codex and Devin can stand in for it from the board when they're installed: the panel offers them, `--agent` picks one, and the choice is saved with the conversation. `server/agents/types.ts` is the seam. Claude's run, `server/agents/claude.ts`, is the same command as before, and a Claude conversation file is unchanged.

Each is reached the way that lets it ask first: Codex through `codex app-server`, Devin through `devin acp`. Both are JSON-RPC over stdio (`server/agents/rpcRun.ts`), read into the same events and the same approvals as a Claude run. They aren't equals, and the panel says how:

| | Claude | Codex | Devin |
|---|---|---|---|
| Asks before commands and source edits | yes | yes, except what Codex counts as read-only | yes |
| Secret files (`.env` and the rest) | denied | denied by its sandbox | not denied: only its own config files can, so the panel says so |
| Commands' network | through its sandbox | none, even after a yes | whatever Devin allows |
| The person's other MCP servers, hooks and plugins | off | off | can't be turned off from here |
| Project's own instructions | read as material | read as material | may also be loaded by Devin |
| Checked against the real thing | `npm run test:claude` | `npm run test:codex` | not yet: a stand-in built from the protocol's schema |

`@Claude` in a comment hands the thread to whichever agent is chosen. `@Devin` and `@Codex` aren't mentions, since a Devin could be a colleague.

## Phases

What's still missing, including gaps found in use, is listed in [docs/gaps.md](docs/gaps.md).

| Phase | Deliverable | Estimate |
|---|---|---|
| 1 | Proxy + iframe + inspector with live tweaks | 1–2 weeks |
| 2 | Framework detection, snapping to the scale, guardrails, pending-edits list; safe mode, saved-board validation, gesture edge cases. **Done**, except reading custom Tailwind 3 config values and detection from class patterns | 1.5–2 weeks |
| 3 | MCP server + Claude Code applying edits, context layer with theme detection, verification after apply, copyable names. **Done**, except screenshots in the edit context, theming the canvas chrome, and checking edits Claude never reports on | ~2 weeks |
| 3b | Variants: per-frame edit sets, send one, `propose_variant`. **Done**, except sending rejected versions as context | ~1 week |
| 4 | `file:line` source plugins (React, Vue; Angular after) | 1–2 weeks |
| 5 | Optional: write simple Tailwind class swaps directly, without the LLM | 1–2 weeks |
| 6 | Design tokens: choose spacing and other values from a connected design system. **Planned**, see below | Not estimated |
| 7 | Components: a contract with its states on the board, built as real code with a story per state. **Planned**, see below | Not estimated |
| 8 | Published board: a read-only copy of a board as static files, for people without the canvas, who can inspect its screens and comment through GitHub issues. **Done**, except inspecting a screen's class or token, unsent edits, and comments that show at once | Not estimated |

Phases 1–3 make the first usable version; 3b comes before 4 and before any collaboration work, since it needs no infrastructure. Phase 4 makes the context layer sharper (exact `file:line` and component names) but isn't needed for it.

Two follow-on plans:

- [docs/plan-comments.md](docs/plan-comments.md) (scheduled after 3b, local, no server): durable anchors, persisted edits, comments shared through git, Claude acting on comments, an activity log. Its phase A can run alongside 3b.
- [docs/plan-hosting.md](docs/plan-hosting.md) (parked): multiplayer, a hosted relay, review mode, a guest MCP endpoint and rough costs.

Order: 1 → 2 → 3 → 3b → comments A–C → 4 → 5, with 6 once a design system is ready to connect and 7 after it or alongside, since a contract names tokens. Phase 8 needed none of the others and came before any hosting, since it needs no server. Phase 4 can move earlier if the context layer needs exact `file:line` sooner.

### Phase 6: design tokens (planned)

Padding, and later gap, font size and radius, can use a connected design system's tokens, with custom values still allowed. The panel and payload stay independent of any one system.

- **Common token list:** adapters read CSS custom properties, a Tailwind config, a W3C-format tokens file or Figma variables into one shape: name, resolved value, category and what to write to source (such as `var(--space-4)`).
- **Finding the right tokens:** names vary between systems, so the canvas guesses each token's category from its name and value. The user can correct the mapping once, and it's saved in `.canvas/`.
- **Panel:** a value matching a token shows as `space-4 · 16px`. Arrow keys step through the tokens and a dropdown lists them. A typed custom value stays allowed, with the off-scale warning.
- **Preview:** applies the token's real `var()`, so it stays correct across themes and breakpoints.
- **Payload:** a change records the token as well as its value, e.g. `"to": "var(--space-4)", "token": "space-4"`, so Claude writes the token to source.
- **Hard cases:** tokens with the same value can't be told apart from the page, so check the class or source, otherwise suggest one and let the user switch. Where a system only allows values through props (`<Box p="md">`), Claude translates the edit using the project's conventions.

### Phase 7: components (planned)

A new component starts on the canvas as a contract and ends as real code in the project's own framework. The format was decided on 2026-11-30: a contract plus stories, not a neutral format the canvas compiles from. The contract is the part that carries between frameworks; the code is written by the agent, as every other change is.

- **Contract:** one file per component in `.canvas/components/`, shaped like the Custom Elements Manifest (name, purpose, props, slots, events), with the tokens it uses in the phase 6 shape, and a list of states (default, hover, focus, disabled, loading, empty, error, and its own). Each state is marked drafted, built or verified.
- **On the board:** a component sheet, one cell per state. A cell starts as a draft and becomes the real component once it's built.
- **States are stories:** the agent writes the component and one Storybook story per state. A story is a URL, so a cell is an ordinary screen and needs no code per framework in the canvas. A project without Storybook has to add it, or keep its states as drafts.
- **Build:** hands the contract to the agent. The states are its list of work, and the ones not yet built can go to several runs at once, each in its own git worktree.
- **Verified:** a state is ticked off by the canvas comparing the built story with its draft, as it checks an edit after apply, not by the agent saying so.
- **Order:** stories as screens with a sheet layout first, which is useful with no contract; then the contract, the drafted sheet and *Build*; then runs side by side.
- **Not this:** a compiler from the contract to each framework, or a component format of the canvas's own that a project has to adopt.

### Phase 8: published board (done)

`canvas publish` writes a board out as static files, so someone with only an address can look at it in a browser: no canvas, no clone, no dev server. Any static host serves it, GitHub Pages included. It came before hosting, since it needs no server.

- **The command** (`server/publish/`). `canvas publish --out <dir> [--project] [--site] [--target] [--issues] [--title] [--yes]` (`options.ts`) reads the project's `.canvas/board.json`, `comments.json` and drafts (`read.ts`), says what will be copied and who can read it (`summary.ts`), asks unless `--yes`, takes pictures, and writes. The folder must be new, empty, or one an earlier publish wrote to (`folder.ts`): a marker file, `.canvas-published`, lists what was written, so publishing again removes those files and no others, and the home folder, the disk root, the project folder and `.canvas/` are refused. Before anything is changed every name is checked (`folder.ts`): one that's there and isn't the marker's, or a link or file where a folder should be, is refused and nothing is written. A file already there is never written over, and the marker is rewritten after each file so it lists only what was actually written. `.nojekyll` goes in too. `--site` is refused with a password in it, or on a local or private host (`addresses.ts`), since each viewer's browser would ask its own; `--target`'s address is never written to the files or the summary (`pictureOf` in `sources.ts`), a picture says its path and that it came from the dev server. The command writes files and never pushes.
- **What's published.** `src/viewer/` is built to `dist/viewer` (`vite.viewer.config.ts`) and copied out with `board.json`, the board's data in the shape of `src/shared/published.ts`: the board, a source for each screen, the threads, where each pin sits, the title, when it was published and the repository comments go to. The viewer reads it back through `parsePublished`, which trusts nothing and drops what it can't read piece by piece. The data carries no asking-Claude state.
- **How a screen is shown** (`sources.ts`, decided from facts gathered first so it's tested with no network). A draft is copied (`draftPage.ts`, `disarmedDraft` in `server/draftHtml.ts`): every script, `on*` attribute and `javascript:` address is taken out, and a policy in a `<meta>` (a static host sends no headers) and the inspector's tag with `data-canvas-board="self"` are put in the parsed page, not the text. It's written out and checked again (`asChecked`); a draft whose result doesn't check out, or whose markup keeps changing, is published as a page saying it couldn't be shown. An app page with `--site` is a live frame when the site answers and lets another site frame it (`framing.ts`: any `X-Frame-Options`, or a `frame-ancestors` that isn't `*`, counts as refusing), a picture when it refuses, and not shown when it doesn't answer. With `--target` and no `--site` it's a picture from the dev server. Otherwise it's not shown, with the reason, which the output repeats. A screen that can't be shown says why in place of the page. A variant stays on the board under its name with a note (`VARIANT_NOTE` in `assemble.ts`, shown on the screen's label) that it shows the page without the variant's edits, which are previews and never published.
- **Pictures** (`capture.ts`, `server/screenshot.ts`). One headless Chrome takes each screen's picture in turn, in the device's window and clipped to the screen's size from the top of the page, logged out, with the time it was taken. Where an element comment's pin sat is found in the same visit (`pins.ts`), measured from the top as the picture is, as are the recorded elements. Without Chrome or `playwright-core` the screen is not shown and says so.
- **Viewer** (`src/viewer/`). The board to pan and zoom, as the canvas draws it but read-only: screens, notes (`ViewerNote.tsx`), lines (`ViewerConnectors.tsx`), pins and a Comments list. Three tools (`tools.ts`, `ToolSwitch.tsx`): Inspect (V), Look (I) and Comment (C), with 0 and 1 for 100% and fit and the canvas's own zoom, Escape and parent and child keys (`keys.ts`). A live page on the board's own origin is framed without `allow-same-origin`, as a draft is (`screenOrigin.ts`): it can't reach the board, and has no cookies, `localStorage`, `sessionStorage` or IndexedDB, which throw when touched. The board hears a screen only from its own frame and from the origin its page must have (`readScreenMessage` in `screenLinks.ts`), so a live site that redirects to another origin can't be inspected: publish with the address it ends up at. A key from a page never changes the tool (`keyOfScreenAction`), and the board takes the keys back after a pick (`boardKeys.ts`). A screen's note shows on its label as a small tag, *Unedited* for a variant (`screenLabel.ts`). Every screen sits behind a shield until it's used, since a framed page swallows the wheel: Look opens one screen at a time to use, Inspect and Comment hand the pointer to screens whose inspector answered and keep the shield over the rest, which says why it can't be inspected or takes a comment on a spot. The element panel (`ElementPanel.tsx`, `elementPanel.ts`) reads what the canvas's panel does: box and spacing, type, colours, layout, classes, selector and copyable name, with nothing to change.
- **Inspecting** (`src/inspector/view.ts`, built to `dist/inspector-view.js` and copied as `inspector.js`). The inspector with its writing parts replaced by stand-ins: it points, selects, comments, follows pins and reports the page's height, behind a list of the messages it takes from the board (`viewMessages.ts`). It starts only when framed, and only after a board whose origin the script's own `data-canvas-board` names answers its hello (`boardOrigin.ts`): origins separated by spaces, or `self`, and any value that isn't all origins switches it off. A published draft carries the tag. A site of the person's own adds `<script src="<board address>/inspector.js" data-canvas-board="<board origin>" defer></script>`; `canvas publish --site` prints it. A live site without it can be looked at but not inspected.
- **Inspecting a picture.** When the picture is taken, `dist/inspector-capture.js` runs in the page and records each visible element worth pointing at, through the inspector's own snapshot (`src/inspector/capture.ts`), up to 2,000 elements and about 2 MB. It's written beside the picture as `shots/<screen>.json` (`src/shared/elementMap.ts`), and the viewer finds the element under a click and walks parent and child from the file (`pictureMap.ts`, `usePictureTool.ts`). Inspect and Comment both work on it, and the element panel says the values were saved when the picture was taken, and are not live. An `svg` or `math` element counts as one, and what's inside it isn't recorded.
- **Comments through GitHub issues.** Comment on an element, a screen or the canvas opens a card with a link to the repository's new-issue form, filled in (`src/shared/issueComment.ts`): a title, the person's invitation to write over, the screen, page and element, the board's address, and the anchor in a block GitHub doesn't show, cut down in steps until the address is short enough for a browser. The link asks for the label `canvas` (`ISSUE_LABEL`), which nothing reads. An address too long even with the page as a whole is cut to its first 500 characters. The repository is `--issues`, else the project's `origin` when it's on github.com (`remote.ts`); without one the Comment tool is off. `canvas issues [--project] [--repo] [--check]` (`server/issues/`) runs `gh issue list --state all --search sort:updated-desc --limit 1000` (`gh.ts`): every issue, the most recently updated first, and not by label, since GitHub drops the label from a new-issue link for anyone who may not label issues there. It keeps the issues whose body carries the hidden block (`toThreads.ts`), read with the same checks, since strangers write them, and merges the result into `.canvas/comments.json` (`merge.ts`). A thread is matched to its issue by the issue's address, never by id, since two repositories have the same numbers; its id is `gh-<number>`, or `gh-<number>-<hash>` of the address when that's taken. New threads are added at their anchors, replies as messages, nothing made on the canvas is changed, and running it again changes nothing. `.canvas/issues.json` (`pulledList.ts`), shared through git, lists every issue pulled, so a thread deleted on the canvas isn't added again. A closed issue resolves its thread only the first time a pull sees it closed, so a thread reopened on the canvas stays open. The summary says when comments were left out (a thread holds 500 messages) and when the limit was reached. It uses `gh`, so the canvas holds no token (`CANVAS_GH_BIN` names another command; `fixtures/fake-gh.mjs` stands in for tests, with a labelled issue, an unlabelled one from a stranger and one that isn't a comment). It posts nothing back.
- **Pins.** A spot on a screen goes on every screen showing its page. An element's pin is placed on a picture from where the element was found when it was taken, and on a screen with an inspector by following the element as the page moves (`FollowedPinLayer.tsx`, `followedPins.ts`). A spot on the canvas is placed by the viewer from the thread. A thread with no place shows *Not placed on the board* in the list.
- **It's public.** A published board can be read by anyone with its address, on Pages even from a private repository on most plans. The summary says so before anything is written and lists every screen and how it's shown. Notes marked *Hide from AI* are published like the others, since that mark is about Claude, and every comment is, with the names on it. Edits not yet sent to Claude are left out, with no way to ask for them.
- **Build.** `npm run build` also builds the viewer, and `scripts/build.mjs` the two scripts; `canvas publish` stops with a message when `dist/viewer` is missing, and says the inspector isn't built, so nothing can be inspected, when `dist/inspector-view.js` is missing.
- **What a page in a frame can still do.** A page on a screen's own published origin, or anything loaded in a sandboxed frame, can still act like an inspector for the one person viewing: pan and zoom their board, show a made-up selection while Inspect is on, and pre-fill the issue link with an anchor it chose. It can't reach the board's script, storage or other screens. The person still reads the issue on GitHub before filing it, and `canvas issues` checks everything it reads back.
- **Tests.** `e2e/publish.spec.ts` and `e2e/publish-security.spec.ts` run against boards published by `fixtures/published/serve.mjs`, with the real command, three ways (another origin, pictures, the board's own origin), on ports 4440 and 4441.
- **Not in it:** editing, asking Claude, or comments that show at once, which all need a server (see [docs/plan-hosting.md](docs/plan-hosting.md)).

**Not yet.** Each is in [docs/gaps.md](docs/gaps.md).
- Unsent edits are never published, and there's no way to ask for them.
- A published board carries no project scale, so the panel shows a value as the page computed it and lists the element's classes, with no class or token behind it.
- A comment shows on the board only after `canvas issues` and a new publish; replies and resolving on the canvas don't go back to GitHub.
- An element pin isn't placed on a live screen that carries no script, or on a picture where the element wasn't found (hidden, or below the part taken).
- SVG internals count as one element in a picture.
- Pinch on a touch screen isn't handled; a trackpad's pinch is.
- A picture is taken once, logged out, and goes stale until the next publish.
- A draft's links to the app's stylesheets and images have nothing to load from.
- A draft that uses `<plaintext>` can be published as "couldn't be shown", since its markup keeps changing as it's written out.
- `.canvas/issues.json` only grows, and a brand-new issue may not be listed for a few seconds, since the list comes from GitHub's search.
- A page of the person's own, framed on the board's own origin, loses its cookies and storage inside the board.

## Known hard cases

- Tailwind `text-*` sizes also set a line height. The preview only changes `font-size`, so after Claude swaps `text-sm → text-base` the line height can differ from what the canvas showed.
- Classes built at runtime (`clsx`, conditionals, props). Flag these as "ambiguous" in the payload and let the LLM decide.
- Elements rendered in many places from one component (a list item). Ask whether the edit applies to the component or this one instance.
- Shadow DOM / web components. Selection needs to pierce shadow roots.
- Cross-origin iframes. The app is deliberately on its own origin (section 1); everything between the shell and the inspector goes over `postMessage`, never DOM access.

## Open decisions

- ~~Shell tech~~: a local web app started by a `canvas` CLI (decided in phase 1). A desktop wrapper can come later.
- ~~Stack for the shell UI~~: Vite + React + TypeScript (decided in phase 1).
- Name. (`canvas` is taken on npm, so the package is `visual-canvas` for now.)
- ~~Multiple frames~~: a board of frames you add, move and resize (decided).
- ~~Component format~~: a contract plus stories (decided, phase 7).

## Prior art to review

Onlook (React + Tailwind, writes back), Storybook (rendering across frameworks), LocatorJS (DOM → source), Pinegrow (aware of Tailwind/Bootstrap), ibelick's [create-canvas](https://github.com/ibelick/ui-skills/tree/main/skills/create-canvas) skill (a canvas Claude builds inside the app; source of the safe-mode, saved-board, gesture, copyable-name and variant rules above).
