# Canvas — spec

A framework-agnostic visual canvas for tweaking a running web app (text size, padding, spacing…) and sending those tweaks to an LLM (Claude Code) to apply to the source. Direct writes to the codebase come later.

## Goals

- **Any framework.** React, Angular, Vue, Svelte and plain HTML all work with no per-framework setup.
- **Basic visual tweaks.** Font size, line height, font weight, padding, margin and gap to start.
- **Respect the CSS framework.** When the project uses Tailwind or Bootstrap, tweaks snap to that framework's scale and are expressed as class changes (`p-3 → p-4`), not raw pixels.
- **Save to the LLM first.** Edits leave the canvas as structured data that Claude Code applies to source. Writing directly to the codebase is a later, optional phase.

## Non-goals (for now)

- Drag-and-drop layout or adding new elements.
- Its own source rewriting for every framework. The LLM does the rewrite.
- Hosting or collaboration.

## Architecture

```
┌─ Canvas app ─────────────────────────────┐
│  iframe → proxied dev server             │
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

### 2. Inspector (injected script)
- Hover outlines the element; click selects it.
- Reads computed styles, classes, text content and a trimmed outerHTML.
- Applies live previews through an injected stylesheet or inline overrides, never by mutating the app's state.
- Talks to the canvas shell over `postMessage`.

### 3. CSS framework awareness
- Detect from `package.json`, a `tailwind.config.*` / `@import "tailwindcss"`, and class patterns on the element.
- **Tailwind:** read the theme scale (v3 config or v4 CSS `@theme`); sliders step through scale values; changes are class swaps.
- **Bootstrap:** spacing `0–5` and `fs-1…6` utilities.
- **None / plain CSS:** raw values, recorded as a CSS property change.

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
    "selector": "app-card > .header",
    "classes": "p-3 text-sm font-medium",
    "text": "Recent orders",
    "html": "<div class=\"header p-3 text-sm font-medium\">Recent orders</div>"
  },
  "changes": [
    { "prop": "padding",   "from": "p-3",     "to": "p-4" },
    { "prop": "font-size", "from": "text-sm", "to": "text-base" }
  ],
  "status": "pending"
}
```

### 6. Delivery to the LLM
- **MCP server** run by the canvas, with tools `get_pending_edits`, `mark_applied(id)` and `mark_failed(id, reason)`. You press **Send**, then Claude Code pulls the edits and applies them.
- **Fallbacks:** write `.canvas/edits.json` in the target project; copy a ready-made prompt to the clipboard (works with any LLM).

## Phases

| Phase | Deliverable | Estimate |
|---|---|---|
| 1 | Proxy + iframe + inspector with live tweaks | 1–2 weeks |
| 2 | Framework detection, snapping to the scale, pending-edits list | ~1 week |
| 3 | MCP server + Claude Code applying edits | 3–5 days |
| 4 | `file:line` source plugins (React, Vue; Angular after) | 1–2 weeks |
| 5 | Optional: write simple Tailwind class swaps directly, without the LLM | 1–2 weeks |

Phases 1–3 make the first usable version.

## Known hard cases

- Classes built at runtime (`clsx`, conditionals, props). Flag these as "ambiguous" in the payload and let the LLM decide.
- Elements rendered in many places from one component (a list item). Ask whether the edit applies to the component or this one instance.
- Shadow DOM / web components. Selection needs to pierce shadow roots.
- Cross-origin iframes. Avoided by the proxy, which serves everything from one origin.

## Open decisions

- Shell tech: a web app run with `npx canvas`, or a desktop wrapper (Electron/Tauri)?
- Stack for the shell UI (likely Vite + React + TypeScript).
- Name.

## Prior art to review

Onlook (React + Tailwind, writes back), Storybook (rendering across frameworks), LocatorJS (DOM → source), Pinegrow (aware of Tailwind/Bootstrap).
