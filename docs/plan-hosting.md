# Plan: multiplayer and hosting (parked)

**Status: parked.** Not scheduled, and nothing in SPEC.md or [plan-comments.md](plan-comments.md) waits on it. SPEC.md lists hosting and multiplayer as non-goals; update it when a phase here starts.

This plan assumes SPEC phases 1–3b and comment phases A–C are done. By then edits snap to the project's scale, reach Claude over MCP and are verified after apply; anchors are durable; and comments and history live in `.canvas/`. Hosting swaps the local stores for synced ones and adds a relay. Go ahead only if you need real-time collaboration with people who don't run the repo; git-shared comments cover the rest.

## What we'd build

- **Multiplayer.** Several people on one board at once, with live cursors, a shared board (screens, notes, lines, edits, variants), and everyone's live previews visible to everyone.
- **Hosting.** Open a board from a URL, without cloning the repo or running a dev server. Two flavours: a *live session* through the host's running app, and a *review* of a deployed preview.
- **Live comments and history.** The comments and activity log from plan-comments.md, synced instead of committed.

## Key decisions

1. **Two origins per session, as locally.** The canvas runs the shell and the proxied app on separate origins (SPEC section 1), so the app's scripts can't reach the canvas, and the shell and inspector talk only over `postMessage` after a handshake. A hosted session keeps that split with two subdomains: one for the canvas (`k3f9.canvas.dev`) and one for its app (`k3f9-app.canvas.dev`), the inspector accepting a `welcome` only from its session's canvas.
2. **Each person runs their own copy of the app.** Every participant's iframe loads the app separately, so app state (open menus, form input) is *not* shared. What's shared is the board, the edits, the comments and presence. This matches Figma prototypes and avoids syncing DOM state, which is a dead end.
3. **Anchors** come from [plan-comments.md](plan-comments.md). Peers' selections and presence outlines use the same `resolveAnchor`.
4. **CRDT for the board, plain records for comments.**
   - The board and edits change concurrently and want offline merging, so they go in a Yjs document (`YjsBoardStore` behind the `BoardStore` seam).
   - Comments and the activity log are append-mostly, so they go in Postgres rows pushed over the same socket (`ServerCommentStore`).
5. **The host applies edits.** Only someone with the repo checked out (the session host) runs Claude Code. Guests propose edits, the host (or an "editor" role) approves them, and the host's MCP server pulls the approved ones. Statuses (`proposed → approved → applied → verified`, or `failed`) sync back so everyone sees the outcome. `verified` comes from the host's canvas re-checking the element after reload (SPEC section 6), not from Claude's report, so guests can trust it.
6. **The context layer is shared, the repo isn't.** The host's CLI builds the project context (SPEC section 7) and publishes it to the board. Guests, and a guest's own Claude, read it without the repo: tokens, breakpoints, component names and files, but never source.
7. **Guests always run in safe mode** (SPEC section 1): the relay refuses guests' writes even if the host runs without `--safe`.

## Architecture

```
 guest browser ──┐                                   ┌── Postgres (projects, users, comments, activity)
 guest browser ──┼─ https://k3f9.canvas.dev ── Relay ┼── Realtime (Yjs docs: board, edits, presence)
 host browser ───┘          │                        └── Auth (GitHub OAuth)
                            │ outbound WebSocket tunnel
                    host machine: canvas CLI ── target dev server (HMR passes through)
                                      └── MCP server ── Claude Code ── repo
```

- **Relay.** A small service with a wildcard subdomain. It authenticates the viewer, serves the shell, and forwards app traffic (HTTP and HMR websockets) down a tunnel the host's CLI opened. It reuses `server/proxy.ts`; the CLI end is the same proxy pointed at the tunnel.
- **Local review, already built.** `canvas --target <url> --review` runs review mode on the reviewer's machine. What's below is the hosted version of it.
- **Review mode (no host machine).** The relay proxies a deployed preview URL (a Vercel/Netlify preview or staging) instead of a tunnel, injecting the inspector the same way. Comments and proposed edits work. Applying them waits until someone with the repo opens the board locally with the CLI.
- **Local-only still works.** With no account, the CLI behaves as before. The stores fall back to the local implementations.

## Phases

Letters continue from [plan-comments.md](plan-comments.md) (A–C).

| Phase | Deliverable | Estimate |
|---|---|---|
| D | Hosted backend: auth, projects, Postgres, realtime Yjs sync of board, edits and variants, presence (cursors, avatars, selections), comments and activity synced live | 3–4 weeks |
| E | Live sessions through the relay: tunnel from the CLI, share link, roles, edit approval, guest MCP endpoint | 2–2.5 weeks |
| F | Review mode against deployed previews; link a board to a GitHub PR and post a summary from the activity log | 2–3 weeks |

A cheap way to test demand before D: share a board through Cloudflare Tunnel with git-shared comments, and see whether people ask for live sessions.

## Multiplayer in detail

- **Shared Yjs document per board:**
  - `frames: Y.Map<FrameModel>` (variants included, each with its own edit set)
  - `notes: Y.Map<Note>`
  - `edits: Y.Map<Edit>`, keyed by `anchor + prop + media`. The last write wins per key, and the author is shown.
- **Presence (Yjs awareness), not persisted:**
  - the cursor in *world* coordinates, so it lines up at any zoom;
  - the current tool;
  - the selected anchor, which others see as an outline in their own frames;
  - the viewport, for a Figma-style *follow* mode.
- **Navigation.** A screen's page is shared. Navigating in Interact mode updates it for everyone, with a small "Ana took this screen to /settings" toast. Local link clicks in one person's copy of the app don't move anyone else until they land on a new page.
- **Live previews.** Everyone's iframes replay the shared edits by anchor, which mirroring already does. So a peer's padding change shows up in your frames as they scrub.
- **Undo.** Yjs `UndoManager` scoped to your own changes.
- **Limits.** Cap screens per board and live guests per session at first, because every guest's frames hit the host's dev server through the tunnel.
- **Validation.** A synced board goes through the same checks as a stored one (SPEC section 1b), so one bad client can't break the board for everyone.

## Activity log, hosted

Same events as the local log in plan-comments.md, plus session started or ended, someone joining or removed, and edits proposed or approved. Stored as append-only Postgres rows; the PR summary in phase F is built from it.

## Guest MCP endpoint

Locally only the host's machine runs MCP. In a live session the relay also serves an MCP endpoint per session (`https://k3f9.canvas.dev/__canvas/mcp`), behind the same sign-in, so a guest can point their own Claude at the board without the repo:

- **Read:** the project context (decision 6), the board, pending edits, comment threads and the activity log.
- **Write, within the guest's role:** propose edits and variants, comment, reply. Proposals go through the same approval as edits made in the canvas.
- **Never:** source code, the host's file system, or marking edits applied. Only the host's MCP applies.
- Tokens are per person and per session, and die with the session.

## Hosting in detail

- **Roles:** *owner/host* (applies edits, controls the session), *editor* (edits and approves), *commenter*, *viewer*. Interact mode is off for guests by default: their clicks reach the host's real dev backend. When the host turns it on, guests stay in safe mode (decision 7).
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

## Cost

Rough figures from October 2026 third-party sources, some conflicting; check the providers' own pricing pages before budgeting.

| Stage | What runs | Per month |
|---|---|---|
| Prototype (D–E, a handful of users) | One 512 MB Fly.io machine for the relay and Hocuspocus; Supabase free (pauses after 7 days idle); a domain | ~$3–6 |
| Always-on | Supabase Pro ($25); two small Fly.io machines; more traffic | ~$40–50 |
| Cheapest test | Cloudflare Tunnel (free) and Supabase free, before building the relay | ~$0 |

Bandwidth, not machines, drives cost: every guest's frames load the host's unbundled dev app through the relay. Around 10 MB per frame load, five guests with four frames each reloading 20 times a day, is about 120 GB a month, a few dollars at Fly's rates. Relay caching and the guest and screen caps keep it there.

## Hard problems and risks

- **Divergent app state.** Two people's copies of the app can show different things (a modal open in one). Presence outlines may point at nothing, so show "not visible here" rather than guessing.
- **Exposing dev servers.** This is the biggest risk. Auth on every request, short-lived sessions, guests in safe mode with Interact off by default, and a visible "who's connected" in the CLI.
- **Conflicting edits.** The last write wins per anchor and property; it's simple, and the edits list shows the author. Approval before Claude applies anything is the real safety net.
- **Cost and abuse.** Bandwidth through the relay grows with guests × screens × HMR. Rate-limit and cap.

## Open decisions

1. Self-host realtime (Yjs) or buy it (Liveblocks)?
2. Who can approve edits for Claude: only the host, or editors too?
3. Can guests ever use Interact mode against the host's app?
4. Open source plus a hosted option, or hosted-only?
5. Can a guest's Claude propose edits through the guest MCP, or only read and comment?
