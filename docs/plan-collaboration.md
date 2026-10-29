# Plan: multiplayer, hosting and commenting

**Status: optional, not scheduled.** SPEC.md lists "hosting or collaboration" as a non-goal. Building any part of this changes that. Update SPEC.md when a phase here starts.

This plan assumes phases 2–3 of SPEC.md are done first. Collaboration is most useful once edits snap to the project's scale and reach Claude Code over MCP, and the host's MCP server is what applies everyone's edits.

## What we're building

- **Commenting.** Leave threads on an element, a screen or a spot on the canvas. Reply, resolve, @mention. Claude can read the threads too, and act on them.
- **Multiplayer.** Several people on one board at once, with live cursors, a shared board (screens, stickies, edits), and everyone's live previews visible to everyone.
- **Hosting.** Open a board from a URL, without cloning the repo or running a dev server. This comes in two flavours: a *live session* through the host's running app, and a *review* of a deployed preview.

## Where we are today

| Today | Where it lives | Collaboration needs |
|---|---|---|
| Board (frames, stickies) | `localStorage` per target (`src/shell/board.ts`) | A store that can sync |
| Edits | React state, lost on reload (`src/shell/edits.ts`) | Persisted, shared, with an author and a status |
| Element identity | Inspector id per page load; mirrors match by `selector` | A durable **anchor** that survives reloads, other clients and small DOM changes |
| Delivery | Clipboard (`src/shell/delivery.ts`, `EditSink`) | MCP on the host machine, fed from the shared store |
| Origin | Local proxy: the shell and the app share `localhost:4400` | The same single-origin rule on a public URL |

What already helps: edits are replayed into any frame by selector (mirroring), the payload is plain JSON, and `EditSink` / `CssScale` are clean seams.

## Key decisions

1. **Keep everything on one origin, even when hosted.** The shell and the proxied app must share an origin, or the iframe becomes cross-origin and the inspector can't be reached. So each hosted session gets its own subdomain (`k3f9.canvas.dev`) that serves both `/__canvas/*` and the app.
2. **Each person runs their own copy of the app.** Every participant's iframe loads the app separately, so app state (open menus, form input) is *not* shared. What's shared is the board, the edits, the comments and presence. This matches Figma prototypes and avoids syncing DOM state, which is a dead end.
3. **Anchors, not ids.** Everything that points at an element (a comment, an edit, a peer's selection) stores an anchor:

   ```ts
   interface Anchor {
     page: string;       // '/orders'
     selector: string;   // from selectorFor(); ' >>> ' for shadow roots
     text: string;       // trimmed textContent, for re-finding
     html: string;       // trimmed outerHTML, for re-finding and for Claude
     offset?: { x: number; y: number }; // 0–1 within the element's box (comment pins)
     source?: string;    // file:line once phase 4 exists
   }
   ```

   Re-finding runs in order: the selector, if its text still matches; then the same tag and classes with that text; then mark the anchor *detached* (shown in a list at its last known position, never silently dropped). This one function also makes today's mirroring more robust.
4. **CRDT for the board, plain records for comments.**
   - The board and edits change concurrently and want offline merging, so they go in a Yjs document.
   - Comments are append-mostly, so they go in Postgres rows pushed over the same socket.
5. **The host applies edits.** Only someone with the repo checked out (the session host) runs Claude Code. Guests propose edits, the host (or an "editor" role) approves them, and the host's MCP server pulls the approved ones. Statuses (`proposed → approved → applied → verified`, or `failed`) sync back so everyone sees the outcome. `verified` comes from the host's canvas re-checking the element after reload (SPEC section 6), not from Claude's report, so guests can trust it.
6. **The context layer is shared, the repo isn't.** The host's CLI builds the project context (SPEC section 7) and publishes it to the board. Guests, and a guest's own Claude, read it without the repo: tokens, breakpoints, component names and files, but never source.

## Architecture (hosted)

```
 guest browser ──┐                                   ┌── Postgres (projects, users, comments)
 guest browser ──┼─ https://k3f9.canvas.dev ── Relay ┼── Realtime (Yjs docs: board, edits, presence)
 host browser ───┘          │                        └── Auth (GitHub OAuth)
                            │ outbound WebSocket tunnel
                    host machine: canvas CLI ── target dev server (HMR passes through)
                                      └── MCP server ── Claude Code ── repo
```

- **Relay.** A small service with a wildcard subdomain. It authenticates the viewer, serves the shell, and forwards app traffic (HTTP and HMR websockets) down a tunnel the host's CLI opened. It reuses `server/proxy.ts`; the CLI end is the same proxy pointed at the tunnel.
- **Review mode (no host machine).** The relay proxies a deployed preview URL (a Vercel/Netlify preview or staging) instead of a tunnel, injecting the inspector the same way. Comments and proposed edits work. Applying them waits until someone with the repo opens the board locally with the CLI.
- **Local-only still works.** With no account, the CLI behaves as today. The stores fall back to local implementations.

## Seams to add first (no server needed)

These refactors pay off even if nothing hosted ever ships:

- `BoardStore`, with `LocalBoardStore` (today's `localStorage`) and later `YjsBoardStore`. `App.tsx` stops calling `setBoard` directly.
- `EditStore`: persist edits (local first), add `author`, `status`, `anchor`, `createdAt`, and keep `TrackedEdit.frameId` client-side only.
- `CommentStore`, with `FileCommentStore` (below) and later `ServerCommentStore`.
- `anchors.ts` in the inspector: `anchorFor(el)` and `resolveAnchor(anchor)`. Mirroring and replay switch to it.
- A `User` concept (`{ id, name, color }`), defaulting to a local user.

## Phases

| Phase | Deliverable | Needs a server? | Estimate |
|---|---|---|---|
| A | Seams above, durable anchors, persisted edits with status | No | ~1 week |
| B | Comments, single-player: comment tool, pins, threads panel, resolve. Stored in the target repo as `.canvas/comments.json` via the CLI, so comments can be committed and shared through git | No | 1–1.5 weeks |
| C | Claude reads comments: MCP tools `list_comments`, `reply_to_comment`, `resolve_comment`; "turn this thread into edits" | No | 3–5 days |
| D | Hosted backend: auth, projects, Postgres, realtime Yjs sync of board and edits, presence (cursors, avatars, selections), comments synced live, activity log | Yes | 3–4 weeks |
| E | Live sessions through the relay: tunnel from the CLI, share link, roles, edit approval, guest MCP endpoint | Yes | 2–2.5 weeks |
| F | Review mode against deployed previews; link a board to a GitHub PR and post a comment summary | Yes | 2–3 weeks |

**Recommended stopping point:** A, B and C give most of the value (durable comments, git-shareable reviews, Claude acting on feedback) with zero infrastructure. Go further only if you need real-time collaboration with people who don't run the repo.

## Commenting in detail

- **Tool and keys.** `C` is the comment tool, as in Figma. Click an element, a screen or empty canvas to drop a pin and type. `⌘↵` posts.
- **Pins.** These stay a constant size on screen, like frame names. On an element, a pin sits at its stored `offset` in the element's box and moves with it as layout changes. A pin turns grey with a "moved" badge when re-found by fallback, or shows in the list when detached.
- **Panel.** A new right-panel view, *Comments*, alongside the selection properties. It lists threads, filters by open/resolved and by page, jumps to a thread (zooming to it), and shows reply, resolve, @mention and reactions.
- **Thread model.**

  ```ts
  interface Thread {
    id: string;
    anchor: Anchor | { frameId: string } | { x: number; y: number }; // element, screen, or canvas point
    breakpoint?: string;   // which device it was left on
    resolved: boolean;
    messages: { id: string; author: User; body: string; createdAt: string; editedAt?: string }[];
  }
  ```

- **Claude in the loop.** "Send to Claude" can include open threads anchored to elements as instructions ("this header feels cramped on mobile"). Claude replies in the thread with what it changed (file and line) and resolves it when its edit is applied.
- **Stickies vs comments.** Stickies are canvas content (notes, labels, ideas). Comments are discussion attached to something, and they get resolved. Keep both, and let stickies be "promoted" to a comment.

## Multiplayer in detail

- **Shared Yjs document per board:**
  - `frames: Y.Map<FrameModel>`
  - `stickies: Y.Map<Sticky>`
  - `edits: Y.Map<Edit>`, keyed by `anchor + prop + media`. The last write wins per key, and the author is shown.
- **Presence (Yjs awareness), not persisted:**
  - the cursor in *world* coordinates, so it lines up at any zoom;
  - the current tool;
  - the selected anchor, which others see as an outline in their own frames, re-found by selector;
  - the viewport, for a Figma-style *follow* mode.
- **Navigation.** A screen's page is shared. Navigating in Interact mode updates it for everyone, with a small "Ana took this screen to /settings" toast. Local link clicks in one person's copy of the app don't move anyone else until they land on a new page.
- **Live previews.** Everyone's iframes replay the shared edits by anchor, which the current mirroring code already does. So a peer's padding change shows up in your frames as they scrub.
- **Undo.** Yjs `UndoManager` scoped to your own changes.
- **Limits.** Cap screens per board and live guests per session at first, because every guest's frames hit the host's dev server through the tunnel.

## Activity log in detail

- **What it records.** One event per change of state: an edit proposed, approved, applied, verified or failed; a comment thread opened or resolved; a session started or ended; someone joining or being removed. Each event has an author (a person or Claude), a time, the anchor, and for applied edits the commit SHA they landed in.
- **Where it lives.** Append-only rows in Postgres, pushed over the same socket as comments. Single-player keeps it in `.canvas/activity.jsonl` next to the comments, so it's committed with them.
- **What it's for:**
  - an audit trail: who changed this padding, who approved it, and which commit has it;
  - undo across sessions: revert an applied edit by sending its inverse, which the log already holds;
  - the PR summary in phase F, built from the log rather than reconstructed;
  - an *Activity* view in the right panel, filterable by person and page.
- **Seam.** `EditStore` and `CommentStore` (phase A) emit events; an `ActivityLog` writes them. Nothing else writes to the log.

## Guest MCP endpoint

Today only the host's machine runs MCP. In a live session the relay also serves an MCP endpoint per session (`https://k3f9.canvas.dev/__canvas/mcp`), behind the same sign-in, so a guest can point their own Claude at the board without the repo:

- **Read:** the project context (decision 6), the board, pending edits, comment threads and the activity log.
- **Write, within the guest's role:** propose edits, comment, reply. Proposals go through the same approval as edits made in the canvas.
- **Never:** source code, the host's file system, or marking edits applied. Only the host's MCP applies.
- Tokens are per person and per session, and die with the session.

## Hosting in detail

- **Roles:** *owner/host* (applies edits, controls the session), *editor* (edits and approves), *commenter*, *viewer*. Interact mode is off for guests by default: their clicks reach the host's real dev backend and database. When the host turns it on, guest traffic still runs in safe mode (SPEC section 1): the relay refuses guests' writes even if the host runs without `--safe`.
- **Security:**
  - every session URL requires sign-in and is unguessable;
  - sessions expire when the host's CLI disconnects;
  - the relay strips the host's cookies from guest traffic and never caches authenticated responses;
  - the CLI shows who's connected and can kick people;
  - the dev server is never exposed without the relay's auth in front.
- **Review mode caveats:**
  - previews behind login need a bypass token (for example Vercel's protection bypass) that the owner provides;
  - absolute URLs and strict CSP on deployed sites need the same rewriting the local proxy already does.
- **Performance.** Cache static assets at the relay per session. Compress tunnel traffic. Multiplex HMR sockets over the single tunnel.

## Build vs buy

| Piece | Build | Buy | Recommendation |
|---|---|---|---|
| Realtime sync and presence | Yjs + Hocuspocus | Liveblocks, PartyKit | Yjs + Hocuspocus. Open source, and the board model maps directly onto it. Liveblocks if you'd rather not run websockets. |
| Auth | Auth.js | Clerk, Supabase Auth | GitHub OAuth through Supabase or Auth.js. The users are developers. |
| Database | Postgres | Supabase, Neon | Supabase (Postgres plus auth in one) or Neon |
| Tunnel | Own relay reusing `server/proxy.ts` | Cloudflare Tunnel, ngrok | Own relay. It keeps the single-origin trick and auth in your hands. Cloudflare Tunnel is a fine prototype. |
| Hosting | — | Fly.io, Railway | Fly.io or Railway, which handle long-lived websockets and wildcard domains. Vercel is a poor fit for the relay. |

## Hard problems and risks

- **Element identity drift.** Dynamic lists, runtime classes and A/B variants make anchors fragile. Mitigations: the fallback chain, `detached` state, and `source` anchors from phase 4.
- **Divergent app state.** Two people's copies of the app can show different things (a modal open in one). Presence outlines may point at nothing, so show "not visible here" rather than guessing.
- **Exposing dev servers.** This is the biggest risk. Auth on every request, short-lived sessions, guest Interact off by default, and a visible "who's connected" in the CLI.
- **Conflicting edits.** The last write wins per anchor and property; it's simple, and the edits list shows the author. Approval before Claude applies anything is the real safety net.
- **Cost and abuse.** Bandwidth through the relay grows with guests × screens × HMR. Rate-limit and cap.

## Open decisions

1. Start with git-backed comments (phases A–C), or go straight to hosted?
2. Self-host realtime (Yjs) or buy it (Liveblocks)?
3. Who can approve edits for Claude: only the host, or editors too?
4. Can guests ever use Interact mode against the host's app?
5. Open source plus a hosted option, or hosted-only?
6. Can a guest's Claude propose edits through the guest MCP, or only read and comment?
