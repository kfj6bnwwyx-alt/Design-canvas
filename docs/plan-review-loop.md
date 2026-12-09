# Plan: the review loop on `offline-motion-scroll`

Where the review-and-fix loop on PR #2 stands, what is being done now, and what is left for later. Written so the work
can be picked up in a new session without the history.

## Where it stands

- Branch `offline-motion-scroll`, PR #2 (stacked on PR #1, `documents-outline`). Last code commit: `04e8c65`, "fix:
  twenty-eighth review round". Lint, typecheck and 3,547 unit tests pass on it; the full browser suite passed 273 of
  273 one small change earlier, and the documents flows were rerun after it.
- 29 rounds. Each round: two independent reviewers run the product in real Chrome, one on the board (focus,
  keys, menus, documents), one on how a screen's height follows its page. Confirmed defects are fixed with a unit test
  and a browser flow that fails without the fix, the four checks are run, and the result is committed and pushed.
- The goal was a round with no confirmed defects from either reviewer. Round 29 was the first.
- `case-study/README.md` is a draft, not committed. It waits on one answer: the real reason for building this, in a
  sentence or two. Passages marked **[confirm]** are guesses.

## Now

Round 29 came back with no confirmed defects: the first clean round. It checked the last two fixes in real Chrome
against the previous commit (Tab staying in a document whose text has a link; a screen at the 4000 px cap asked as
soon as it is back in view) and compared the cap runs for regressions. The loop is stopped. Nothing is running.

Two things it noted that follow from the design:

- In Edit, the keyboard no longer reaches the *Show image* button or a task list's checkboxes with Tab: they are
  inside the text, which is one stop. Before, Tab reached them and then left the document.
- A screen at the cap out of view is still nudged there on the old schedule; nobody can see it, and it no longer
  delays the question when the screen is seen again.

## Later (not started)

In the order I'd do them:

1. **Older issues known and not fixed** (each is listed in `docs/gaps.md` or was reported by a reviewer):
   - An edit stays keyed to the old address after a page redirects.
   - `screenshot_page` of a page that returns 500, and its 20 s wait.
   - The published viewer can't tell a dropped connection.
   - `package.json` says Node 20 or later; vitest needs 22.12.
   - Esc doesn't close *Add pages* while focus is on its own button.
   - ⌫ in the outline list deletes the picked note but not a picked screen.
   - A one-frame width flash on a device switch about 0.5 s after load (seen in style samples only).
   - Typing straight after clicking Edit, before the formatted editor has loaded, loses the keys.
2. **Never verified by any reviewer:** comment pins during a height question; `screenshot_page` or a snapshot taken
   mid-question on a page whose content depends on its window; the theme menu and the ask box's send button under the
   new focus rules; table controls in the formatted editor.
3. **Height limits accepted and documented**, to revisit only if they bite in real use: a late block of about
   110–155 px landing in a question; a window-sized page that answers after 3–9 s at the 4000 px cap; a page out of
   view that becomes window-sized climbs until it is in view; a feed past the cap is asked again at about 17, 53 and
   149 s, then every 5 minutes.
4. **Housekeeping:** merge PR #1, then PR #2; republish the docs site (`npm run docs:publish`) once merged; finish and
   commit the case study.

## How to resume

- Checks: `npm run lint && npm run typecheck && npm test`, then `npm run test:e2e` (about 20 minutes).
- A reviewer works from a copy of the commit (`git archive HEAD`), with `node_modules` linked, in real Chrome through
  the repo's Playwright, on ports away from 44xx (the repo's own flows) and 4400 (a canvas in use).
- What a reviewer is told: read-only; a documented limit is not a defect, an untrue doc sentence is; a finding counts
  only if reproduced in the browser, with n of m runs and whether it is new in the commit or older.
- Commit without the case study: `git add -A && git reset -q case-study`.
