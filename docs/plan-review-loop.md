# Plan: the review loop on `offline-motion-scroll`

Where the review-and-fix loop on PR #2 stands, what is being done now, and what is left for later. Written so the work
can be picked up in a new session without the history.

## Where it stands

- Branch `offline-motion-scroll`, PR #2 (stacked on PR #1, `documents-outline`). Head: `53854a7`, "fix: twenty-seventh
  review round". Lint, typecheck, 3,545 unit tests and 273 of 273 browser flows pass on it.
- 27 rounds so far. Each round: two independent reviewers run the product in real Chrome, one on the board (focus,
  keys, menus, documents), one on how a screen's height follows its page. Confirmed defects are fixed with a unit test
  and a browser flow that fails without the fix, the four checks are run, and the result is committed and pushed.
- The goal was a round with no confirmed defects from either reviewer. No round has been fully clean. The last four
  rounds found nothing caused by the commit under review: everything confirmed was older behaviour or a doc sentence.
- `case-study/README.md` is a draft, not committed. It waits on one answer: the real reason for building this, in a
  sentence or two. Passages marked **[confirm]** are guesses.

## Now (locked scope)

Done. The round 27 height reviewer found the commit clean on its side: the device-switch fix holds, and nothing
measured is worse. It confirmed one untrue doc sentence (corrected) and one older behaviour at the cap, which is now
written down as a limit and listed below rather than fixed. Nothing is running. No round 28 without a go-ahead.

## Later (not started)

In the order I'd do them:

1. **One closing round** on the final commit, board side only if the height side reported nothing. The board side has
   found two or three older focus defects each round, so it is the likelier place for more.
2. **Older issues known and not fixed** (each is listed in `docs/gaps.md` or was reported by a reviewer):
   - An edit stays keyed to the old address after a page redirects.
   - `screenshot_page` of a page that returns 500, and its 20 s wait.
   - The published viewer can't tell a dropped connection.
   - `package.json` says Node 20 or later; vitest needs 22.12.
   - Esc doesn't close *Add pages* while focus is on its own button.
   - ⌫ in the outline list deletes the picked note but not a picked screen.
   - A screen that climbed to the 4000 px cap while out of view stays there for 30 s or more once back in view (up
     to 5 minutes): its cap question should be put again when it comes into view. Now a documented limit.
   - A one-frame width flash on a device switch about 0.5 s after load (seen in style samples only).
   - Typing straight after clicking Edit, before the formatted editor has loaded, loses the keys.
3. **Never verified by any reviewer:** comment pins during a height question; `screenshot_page` or a snapshot taken
   mid-question on a page whose content depends on its window; the theme menu and the ask box's send button under the
   new focus rules; table controls in the formatted editor.
4. **Height limits accepted and documented**, to revisit only if they bite in real use: a late block of about
   110–155 px landing in a question; a window-sized page that answers after 3–9 s at the 4000 px cap; a page out of
   view that becomes window-sized climbs until it is in view; a feed past the cap is asked again at about 17, 53 and
   149 s, then every 5 minutes.
5. **Housekeeping:** merge PR #1, then PR #2; republish the docs site (`npm run docs:publish`) once merged; finish and
   commit the case study.

## How to resume

- Checks: `npm run lint && npm run typecheck && npm test`, then `npm run test:e2e` (about 20 minutes).
- A reviewer works from a copy of the commit (`git archive HEAD`), with `node_modules` linked, in real Chrome through
  the repo's Playwright, on ports away from 44xx (the repo's own flows) and 4400 (a canvas in use).
- What a reviewer is told: read-only; a documented limit is not a defect, an untrue doc sentence is; a finding counts
  only if reproduced in the browser, with n of m runs and whether it is new in the commit or older.
- Commit without the case study: `git add -A && git reset -q case-study`.
