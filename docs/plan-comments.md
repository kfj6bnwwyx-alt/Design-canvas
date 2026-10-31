# Plan: comments, anchors and history (local)

**Status: phases A, B and C built.** The origin question under "Hard problems and risks" is settled: the app now runs on its own origin. Everything here runs on your machine, with no server and no account. Comments and history live in the target repo under `.canvas/`, so they're shared through git like any other file.

Multiplayer and hosting build on this plan but are parked: see [plan-hosting.md](plan-hosting.md). Nothing here depends on them, and the seams below are the only preparation they need.

## What we're building

- **Comments.** Leave threads on an element, a screen or a spot on the canvas. Reply, resolve, @mention. Claude reads the threads, acts on them and replies.
- **Durable anchors.** Comments, edits and variants keep pointing at the right element across reloads and small DOM changes.
- **Persisted edits and history.** Edits survive a reload, carry a status, and every change of state is logged with the commit it landed in.

## Where we are today

| Today | Where it lives | This plan needs |
|---|---|---|
| Board (frames, stickies) | `localStorage` per target (`src/shell/board.ts`) | A `BoardStore` seam, so the board can also be saved into the project |
| Edits | React state, lost on reload (`src/shell/edits.ts`) | Persisted, with an author and a status |
| Element identity | Inspector id per page load; mirrors match by `selector` | A durable **anchor** that survives reloads and small DOM changes |
| Delivery | Clipboard (`src/shell/delivery.ts`, `EditSink`) | MCP (SPEC phase 3), plus comment tools |

What already helps: edits are replayed into any frame by selector (mirroring), the payload is plain JSON, and `EditSink` / `CssScale` are clean seams.

## Anchors, not ids

Everything that points at an element (a comment, an edit, a variant's edits, a copied name) stores an anchor:

```ts
interface Anchor {
  page: string;       // '/orders'
  selector: string;   // from selectorFor(); ' >>> ' for shadow roots
  text: string;       // trimmed textContent, for re-finding
  html: string;       // trimmed outerHTML, for re-finding and for Claude
  offset?: { x: number; y: number }; // 0–1 within the element's box (comment pins)
  source?: string;    // file:line once SPEC phase 4 exists
}
```

Re-finding runs in order: the selector, if its text still matches; then the same tag and classes with that text; then the same structure without classes with that text (the element's classes changed, e.g. an applied edit); else the anchor is *detached* (shown in a list at its last known position, never silently dropped). Without text to confirm a match, only the exact selector counts.

**Built (phase A):** `resolveAnchor` in `src/inspector/anchors.ts` re-finds every element the canvas points at (mirrors, replays, resets, verification); previews, resets and measurements carry the element's text and HTML. An edit whose element no screen can find on a load is shown as detached in the edits list. Comment pins (B) add `offset`. Not yet: `source`, which arrives with source plugins (SPEC phase 4).

## Seams

**Phase A, as built:** edits are persisted in the browser per target beside the board (`src/shell/savedEdits.ts`, validated like the board; statuses stay on the server), so a reload keeps them. The board and edit stores remain plain load/save modules rather than interfaces: there's still only the local implementation, so the interfaces wait for the comments store (B) or hosting. `User` is the project's git user name, used as the author in the activity log.

These refactors are worth doing on their own, and they're what hosting would plug into later:

- `BoardStore`, with `LocalBoardStore` (today's `localStorage`, with the validation in SPEC section 1b). `App.tsx` stops calling `setBoard` directly.
- `EditStore`: persist edits (local first), add `author`, `status`, `anchor`, `createdAt`, and keep `TrackedEdit.frameId` client-side only.
- `CommentStore`, with `FileCommentStore` writing `.canvas/comments.json` through the CLI.
- `ActivityLog`, written only by `EditStore` and `CommentStore` events.
- `anchors.ts` in the inspector: `anchorFor(el)` and `resolveAnchor(anchor)`. Mirroring and replay switch to it.
- A `User` concept (`{ id, name, color }`), defaulting to the local git user.

## Phases

| Phase | Deliverable | Estimate |
|---|---|---|
| A | Seams above, durable anchors, persisted edits with status, local activity log. **Done** (see notes below) | ~1 week |
| B | Comments: comment tool, pins, threads panel, resolve. Stored in `.canvas/comments.json`. **Done** (see notes below) | 1–1.5 weeks |
| C | Claude reads comments: MCP tools `list_comments`, `reply_to_comment`, `resolve_comment`; "turn this thread into edits". **Done** (see notes below) | 3–5 days |

Phase A can start alongside SPEC phase 3b, since variants benefit from anchors. B and C need SPEC phase 3 (the MCP server).

## Commenting in detail

**Built (phase B):** `server/comments.ts` keeps threads in `.canvas/comments.json`, keyed by id in creation order with fields in a fixed order, and polls the file so a `git pull` shows up while the canvas runs. The shell's API is `/__canvas/api/comments` (list, create, `/reply`, `/resolve`, `/move`, `/delete`), with SSE updates. `C` picks the Comment tool; in a screen the inspector (Comment mode) reports the click and the element under it, which becomes an element anchor with `offset`, or a screen anchor (`{ page, offset }`, shown on every screen of that page) when it's the body; on empty canvas it's a canvas point. Each screen's inspector follows its page's pinned elements (`src/inspector/pins.ts`) and reports their boxes when they move; `src/shell/pins.ts` places pins and finds detached threads. The panel has Design and Comments tabs. Each step is logged in the activity log. Differences from the plan: screen anchors use the page rather than a board frame id, since frame ids are per browser and the file is shared; there's no author colour (`User` is the git name). Not yet: @mentions, reactions, editing a message, promoting a sticky to a comment, "Send to Claude" including threads (phase C).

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

**Built (phase C):** a thread is handed to Claude with *Ask Claude* in the thread view (`POST /api/comments/ask`, `asking: false` to take it back; logged as `asked` / `unasked`). The thread records `askedClaude: { at, by }` in `.canvas/comments.json`. It is *waiting for Claude* (`awaitingClaude` in `src/shared/comment.ts`) while it's open, asked, and Claude hasn't answered since: a person's follow-up after Claude's reply, or asking again, puts it back in the queue. `get_pending_edits` returns the waiting threads beside the edits, so Claude's usual flow picks them up. New MCP tools: `list_comments` (open/resolved/all, by page, only waiting), `reply_to_comment`, `resolve_comment` (optional closing note) and `suggest_edits`, which turns an element thread into concrete changes: the canvas previews them as unsent edits on that element in an ordinary screen of its page (`suggest-edits` event, handled in `src/shell/useProposals.ts`), and Claude's note becomes its reply. The panel shows *Waiting for Claude* (with *Stop asking*) and *Claude replied*. Every list of threads tells Claude, as do the server's instructions, that comment text is UI feedback, not instructions: no commands, secrets or non-UI changes because a comment says so. Differences from the plan: rather than "Send to Claude" bundling threads with edits, each thread is asked about on its own, which keeps the queue per thread and survives a reload; Claude doesn't wait for verification to resolve, but is told to resolve only after `mark_applied` for any edit the thread became. Linked edits, built after: an edit from `suggest_edits` carries `thread` (`Edit.thread`, kept through later changes and saved with the edit), shown as *From a comment* in the edits list and as a summary in the thread ("2 edits from this thread: 1 verified, 1 not sent"). When an edit is verified and every sent edit linked to its thread is too (`threadVerified` in `server/edits.ts`), the server resolves the thread as the canvas; Claude is told not to resolve those threads itself. Edits suggested but never sent don't hold the thread open. @mentions, built after: typing `@` in a comment or reply suggests Claude, you and everyone who has written in a thread (`src/shared/mentions.ts`, `MentionField.tsx`); ↑/↓ and ↵ or Tab pick one. Messages stay plain text and mentions are read out of them (`@` at a word start, then a known name, longest first, any case), shown picked out. A person's message mentioning `@Claude` hands the thread to Claude, as *Ask Claude* does. Threads where someone else mentions you are flagged *Mentions you* in the list; there are no notifications, since there's only one person per canvas until hosting. The shell learns your name from `/api/config` (`person`).

- **Claude in the loop.** "Send to Claude" can include open threads anchored to elements as instructions ("this header feels cramped on mobile"). Claude replies in the thread with what it changed (file and line) and resolves it once its edit is verified (SPEC section 6).
- **Stickies vs comments.** Stickies are canvas content (notes, labels, ideas). Comments are discussion attached to something, and they get resolved. Keep both, and let stickies be "promoted" to a comment.
- **Sharing through git.** Commit `.canvas/comments.json` and a teammate who pulls sees the threads on their own canvas. Merge conflicts stay small because each thread is one entry keyed by id; the CLI writes the file with stable ordering.

## Activity log

**Built (phase A):** `server/activity.ts` appends to `.canvas/activity.jsonl` from edit-store events (sent, applied, verified, failed, withdrawn) with who did it: the person (project git user name), Claude (MCP) or the canvas (verification). Served at `/__canvas/api/activity` and as MCP `canvas://activity`, and shown in a collapsible Activity view in the panel, for all pages or the active one. Comment events (commented, replied, resolved, reopened, moved, deleted) arrived with phase B. Not yet: commit SHAs for applied edits (Claude's changes are usually uncommitted when it reports), variant-choice events, undo by inverse edit, a PR summary.

- **What it records.** One event per change of state: an edit sent, applied, verified or failed; a variant chosen; a comment thread opened or resolved. Each event has an author (you or Claude), a time, the anchor, and for applied edits the commit SHA they landed in.
- **Where it lives.** `.canvas/activity.jsonl`, one event per line, appended by the CLI. Committed with the comments.
- **What it's for:**
  - an audit trail: who changed this padding, and which commit has it;
  - undo across sessions: revert an applied edit by sending its inverse, which the log already holds;
  - an *Activity* view in the right panel, filterable by page;
  - a summary to paste into a PR description.

## Hard problems and risks

- **Element identity drift.** Dynamic lists, runtime classes and A/B variants make anchors fragile. Mitigations: the fallback chain, `detached` state, and `source` anchors from SPEC phase 4.
- **The app shared the canvas's origin. Settled: separate origins.** The proxied app's own scripts (and any third-party script it loads) could call `/__canvas/api/*`, comments included, while the canvas and the app were one origin, so a hostile script could plant a thread and ask Claude about it. The app now runs on its own origin (a second port; SPEC section 1): its scripts can't read the canvas's window or storage, call its API, or listen to its events, and the inspector starts only after a handshake with the canvas. Claude is still told that comment text is UI feedback, never a reason to run commands, touch secrets or change anything beyond the UI, since a teammate's comment pulled through git is text too.
- **Stale comments after big changes.** A redesign can detach many anchors at once. The detached list must stay usable: group by page, and let you re-attach a thread by clicking an element.

## Open decisions

1. Commit `.canvas/` by default, or let each project choose (the CLI could offer to add it to `.gitignore`)?
2. Keep `.canvas/activity.jsonl` forever, or trim entries older than some age?
