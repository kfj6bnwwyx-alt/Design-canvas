# Known gaps

What the canvas doesn't do yet, or does with a catch. [SPEC.md](../SPEC.md) stays the source of truth for goals and phases; this is the working list. Remove an entry when it's fixed.

Sizes are rough guesses unless they come from a plan. "Recommended" marks the default order, and none of it has started.

## Needs a running app

The biggest limit of the approach, and the cost of showing the real thing rather than a copy.

| Gap | What happens | Way out | Size |
|---|---|---|---|
| Screens need the app's dev server | With the server down a screen is empty, though the board, notes and comments still load | Last-seen snapshots of each screen | 3–5 days |
| Reviewers need a working setup | Anyone looking at a board has to clone and run the app, and its backend or login if it has them | Review mode on deployed previews ([plan-hosting.md](plan-hosting.md), phase F) | 2–3 weeks |

## Single-page apps

| Gap | What happens | Way out |
|---|---|---|
| States with no URL | A modal or wizard step reached by clicking in Interact is lost when the screen reloads, and verification reloads screens | Give the state a route or query parameter in the app; or snapshots, above |
| Hash routes count as one page | `samePage` ignores everything after `#`, so `#/orders` and `#/settings` share previews, edits and variants, and Claude's variant and suggested-edit lookups treat them as one | Compare the hash when the app routes by it. Path routes aren't affected |
| Deep links need a fallback | A plain static server returns a 404 for `/orders` | The app's server has to return the app; dev servers usually do |

## Projects without a `package.json`

| Gap | What happens |
|---|---|
| Nothing is detected | Framework is `unknown` and CSS is `none`, so edits are plain CSS values with no scale snapping |
| No project context | Tokens, breakpoints and components stay empty, and `.canvas/context.json` isn't written. Claude's context says "No project folder found", though the board, comments and edits are saved in that folder |
| Saving depends on where you start it | With no `--project`, `.canvas/` goes in the current folder at the first change, even if that's your home folder |

Generated output (a build folder or a static mirror) has a related catch: Claude's changes land in the generated files, and the next build overwrites them. The canvas can't tell that a folder is generated.

## Saved board

| Gap | What happens |
|---|---|
| Two tabs | The last save wins, with no merge and no warning |
| Outside changes | A `git pull` or an edit to `board.json` shows only after a reload. Comments reload live; the board doesn't |
| Two canvases on one project | They share `board.json`, so each can overwrite the other |
| Damaged or newer files | A board that can't be read opens as the default, and the next change overwrites the file |
| Merge conflicts | `board.json` is plain JSON with no merge help when shared through git |
| Older boards | One saved in a browser moves over only if that browser opens the canvas while the project has no board. Otherwise the project's wins, and the old one is dropped at that browser's next save |
| Clocks | The newer copy is decided by `savedAt`, from the browser's clock. On one machine that's fine; across machines sharing through git, a badly wrong clock could pick the older copy |
| Stamp in the file | `savedAt` changes on every save, so `board.json` always shows a change in git |
| Still per browser | Unsent edits and show/hide settings stay in browser storage |

## Board and layout

| Gap | What happens | Size |
|---|---|---|
| No grid | `add_screen` and *Tidy up* make a single row, so many screens get very wide | 1–2 days |
| Zoom floor | The minimum zoom is 10%, which can't fit a long row; labels keep their size, so long ones overlap | Small |
| 50 screens at most | Larger apps have to choose what goes on a board | By design for now |
| No drawing a screen | People add a screen on a page that exists, or ask Claude to build one. Drawing a new one on the canvas is undecided, and adding elements is a non-goal | Undecided |

## Claude on the canvas

| Gap | What happens | Way out | Size | |
|---|---|---|---|---|
| Can't see what Claude is doing | Nothing shows until a tool call's result lands in the activity log | Status line, then a marker on the screen or element it's touching. Claude has no real mouse, so a cursor would only move between tool calls, and Claude has to choose to post its status | 2–4 days, cursor 1–2 more | Recommended |
| No approval signal | Claude can't tell which screens a person has signed off | A "ready for dev" flag it can read | About 1 day | Recommended |
| Claude can't see screens | It reads structure and measurements, not pixels, and edit context has no screenshots | A screenshot tool, which probably needs a headless browser on the server | 2–3 days | Recommended |
| Edits Claude never reports on | An edit it skips stays pending, with no timeout or warning | Flag edits waiting too long | Small | |
| Rejected versions | Claude sees only the chosen variant | Send the rest as context | Small | |

## Going online

Parked in [plan-hosting.md](plan-hosting.md), which has the estimates. SPEC.md and CLAUDE.md list hosting as out of scope, so they change first.

| Gap | What's missing | |
|---|---|---|
| Demand is untested | Share a board through a tunnel, under a day, before building anything. It needs the plan's security points checked first, since the canvas has no sign-in | Recommended first |
| No sign-in | The canvas and its MCP endpoint trust anything on `localhost`. Online needs accounts and per-person agent access | Needed for all below |
| No browser-only use | Review mode (2–3 weeks), live sessions through a relay (2–2.5 weeks) and multiplayer (3–4 weeks) are unbuilt | Review mode is the recommended start |

An embedded local database isn't a gap: it would store what `.canvas/` already stores, and lose sharing through git. Revisit it with multiplayer.

## From earlier phases

- Custom Tailwind 3 config values aren't read, and there's no detection from class patterns (phase 2).
- The canvas chrome doesn't follow the app's theme (phase 3).
- No `file:line` source mapping (phase 4), and no direct class swaps without the LLM (phase 5).
- Design tokens are planned, not built (phase 6).
- The hard cases in SPEC.md still stand: `text-*` line heights, runtime classes, one component in many places, and Shadow DOM.

## Small bugs

- A click within milliseconds of pressing `C` is treated as a selection, because the mode message hasn't reached the screen yet. A script hit this; a person is unlikely to.
- Lint has two older warnings: an unused suppression in `CommentPins.tsx` and a selector order in `Panel.css`.

## Not tried yet

- Claude Code itself connected over MCP and building a screen with `add_screen`. The tools have been called directly, in tests and scripts, in the same protocol.
- A real single-page app with client-side routes. The fixtures are one small React app and two static pages, and what's written here about routes comes from reading the code.
- Vue, Angular or Bootstrap projects in the browser. Detection has unit tests only.
