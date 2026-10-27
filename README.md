# Canvas

A framework-agnostic visual canvas for tweaking a running web app. Point it at any dev server (React, Vue, Angular, Svelte, plain HTML), click an element, adjust its type and spacing live, and collect the changes as structured edits for Claude Code to apply to source. See [SPEC.md](SPEC.md) for the full design.

**Status: phase 1.** Proxy, infinite pan/zoom canvas, inspector, live tweaks and a pending-edits list. Edits are raw CSS values for now. Framework scales (Tailwind/Bootstrap) and the MCP server come in phases 2–3.

## Requirements

Node 20 or newer.

## Run it

```bash
npm install
npm run build
```

Start your app's dev server as usual, then point the canvas at it:

```bash
npm start -- --target http://localhost:5173
```

Open <http://localhost:4400/__canvas/>. Use `--port` to change the canvas port.

To get a `canvas` command on your PATH, run `npm link` once, then `canvas --target http://localhost:5173`. (Don't use `npx canvas`: that downloads the unrelated `canvas` package from npm.)

### Try it on the fixtures

Two sample apps live in `fixtures/`. Run each in its own terminal:

```bash
npm run fixture:react
```

```bash
npm start -- --target http://localhost:5173
```

For the plain HTML page (served on port 5500):

```bash
npm run fixture:html
```

```bash
npm start -- --target http://localhost:5500 --port 4401
```

## Using the canvas

- **Inspect mode** (default): hover outlines elements; click selects one. Clicks don't reach the app, so its state never changes. **Interact mode** gives the page back so you can navigate or open menus. Press `I` to toggle.
- **Tweak** font size, line height, weight, padding, margin and gap in the side panel. Type a value and press Enter, use `↑`/`↓` (Shift steps by 10), or drag a field's label sideways. The ⛓ button links the four sides.
- **Previews are throwaway.** They're `!important` inline styles on the live element. *Reset element*, *Reset all*, or discarding an edit removes them and restores the original inline style. Reloading the page drops them too, but the edit list stays.
- **Pending edits** record each element's changes (`from → to`) in the payload shape from SPEC.md. *Copy JSON* puts them on the clipboard.
- **Canvas navigation.** The app sits in a device frame on an infinite canvas. Scroll or drag the background to pan, or hold `Space` and drag anywhere. Pinch, or `⌘`/`Ctrl` + scroll, to zoom (this works over the page too). Scrolling over the page itself still scrolls the page. `⇧1` fits the frame, `⇧0` goes to 100%, `⌘+`/`⌘−` zoom in steps. Pick the frame size (Desktop, Laptop, Tablet, Mobile) in the toolbar.

## How it works

```
browser ── http://localhost:4400 ──┬── /__canvas/*  shell UI, inspector.js, config API
                                   └── everything else → target dev server
                                        (HTML gets <script src="/__canvas/inspector.js">,
                                         websockets/HMR are tunnelled untouched)
```

The shell and the proxied app share one origin, so there's no cross-origin iframe. They talk over `postMessage` using the types in `src/shared/protocol.ts`.

| Path | What it is |
|---|---|
| `server/` | The CLI and proxy: routing, HTML injection, websocket tunnelling. No runtime dependencies. |
| `src/inspector/` | The script injected into the page: selection, overlay, overrides, snapshots. |
| `src/shell/` | The React UI: canvas stage, panel, edits list. |
| `src/shared/` | The message protocol and the edit payload types. |
| `fixtures/` | Sample targets: a Vite React app and a plain HTML site. |

Seams for later phases: `src/shell/scale.ts` (`CssScale`, Tailwind/Bootstrap snapping, phase 2), `src/shell/delivery.ts` (`EditSink`, MCP server and `.canvas/edits.json`, phase 3), and `EditElement.source` (`file:line` mapping, phase 4).

## Developing the canvas

```bash
npm run dev -- --target http://localhost:5173
```

This runs the server with `tsx watch`, serves the shell through Vite with HMR, and rebuilds the inspector on each page load.

```bash
npm test
```

```bash
npm run typecheck
```
