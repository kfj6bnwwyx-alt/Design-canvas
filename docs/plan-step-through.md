# Step Through Implementation Plan

**Status: built.** What it does now is in [SPEC.md](../SPEC.md), "Phase 11", and its limits are in [gaps.md](gaps.md).

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. Run every executing agent on Sonnet.

**Goal:** Show the board one large screen at a time, with Prev, Next and an outline of the screens, in the canvas and on a published board, where each screen has a link.

**Architecture:** A mode of the camera, not a second place to draw screens. Every page stays in its own frame (moving an iframe reloads it); the camera flies to one screen and is held there, and a dialog over the board dims the rest and has the controls. The order comes from the outline that exists. Nothing is saved.

**Tech Stack:** The repo's own: TypeScript, React, Vitest, Playwright. No new dependency.

**Spec:** [SPEC.md](../SPEC.md), "Phase 11: flows (planned)", *Playing*. This is a first piece of it, before a flow is something saved. The idea of the enlarged screen beside an outline is from [UI Journey Review](https://ui-journey.bymona.dev/).

## Scope

**In:** the mode, its order and outline, opening it by button and key, scrolling a tall screen, the same on a published board, and a link to a screen there.

**Not in:** saved or named flows, captions, following lines, failure colours, decision points, side states that fold away, a minimap, autoplay, recording, and anything Claude can call. Each waits for its own yes.

### Decisions

| Question | Decision | Why |
|---|---|---|
| What order? | The outline's reading order, screens and drafts only | `map-flow` and *Component states…* already lay screens out in the order meant. No new thing to keep up to date |
| How are steps grouped? | Under the last heading before them in that order | Headings already name rows |
| Where does it start? | At the selected screen, or the one an element is selected in; else the first | Start where you are |
| Can the page be used? | No: look only | A click could move the page to another address, which the board would save. Arrow keys also stay ours |
| How large? | The whole width, and at least one device's height, at 100% at most | A page 4,000 px tall fitted whole is unreadable |
| How is a tall page read? | Scroll moves up and down it, never past its ends | |
| Where does closing leave you? | At the screen you were on, selected | As picking it in the outline does |
| What is it called? | *Step through*, key `P` | *Play* is kept for a flow that has steps |

### Limits to accept

- A page that scrolls inside itself (an app shell of `100vh`) shows only its top. *Interact*, outside this mode, still scrolls it.
- A set of sizes is one step per size.
- A flow that branches is stepped in board order, not along its lines.
- The canvas itself has no link to a step; only a published board does.

## Global Constraints

- No frame may be moved in the DOM, remounted or reloaded by opening, stepping or closing.
- Nothing is written to `.canvas/`, and no step of undo is made.
- `board.version`, and the shapes in `src/shell/board.ts` and `src/shared/published.ts`, don't change.
- Cognitive complexity at most 15 per function. New logic goes in plain modules with unit tests; `useShell.ts` stays a wiring of hooks.
- `src/shell/StepThrough.tsx` is used by both the shell and the viewer, so it takes plain props and knows nothing of either's state.
- Text: *Step through* (button and dialog name), *Previous*, *Next*, *Close*, and `3 of 11`.
- White text on `--accent-fill`, never `--accent`; type is `--small` (11px) or larger; no stylesheet may use `var(--z)`.
- `npm run lint`, `npm run typecheck`, `npm test` and `npm run test:e2e` pass before the merge. Lint has to run in a worktree of its own: in the main checkout Biome stops at the other worktrees' configurations.

## Review Focus

1. **The screen shown leaves the board** (another tab, Claude, undo): go to the one now in its place. Tasks 1 and 3.
2. **Something else moves the camera while stepping** (Claude adds a screen, a picked option, a wheel zoom): the view stays on the screen. Task 2.
3. **A page takes the focus as it loads** (a search box with autofocus): the arrow keys still step. Task 3.
4. **A resting screen is reached:** its snapshot shows at once, then its live page, with no blank. Task 3.
5. **A link to a screen no longer on the board:** the board opens as usual, with no error. Task 4.

## Files

| File | For |
|---|---|
| `src/shell/steps.ts` | The list of steps, and moving in it (pure) |
| `src/shell/stepView.ts` | The view of a step, and the views allowed while it's held (pure) |
| `src/shell/useStepThrough.ts` | Which step is shown; drives the camera |
| `src/shell/StepThrough.tsx`, `StepThrough.css` | The dialog: the dimming, the outline, the bar |
| `src/viewer/stepLink.ts` | The `#step=` in a published board's address (pure) |
| `e2e/stepThrough.spec.ts` | The canvas's flows |

---

### Task 1: The steps and their views

**Files:**
- Create: `src/shell/steps.ts`, `src/shell/steps.test.ts`, `src/shell/stepView.ts`, `src/shell/stepView.test.ts`

**Interfaces:**
- Consumes: `OutlineEntry` from `outline.ts`; `Box`, `View` from `viewport.ts`.
- Produces:

```ts
// steps.ts
export interface Step { id: string; label: string; detail?: string; group: string | null }
export function stepsOf(entries: readonly OutlineEntry[]): Step[];
export function startAt(steps: readonly Step[], selectedId: string | null): string | null;
/** The id `by` places on, stopping at the ends. */
export function stepBy(steps: readonly Step[], id: string, by: 1 | -1): string;
/** The step to show: `id` if it's there, else the one now at `lastIndex` (or the last), else null. */
export function stillAt(steps: readonly Step[], id: string, lastIndex: number): string | null;

// stepView.ts
/** The part of the stage the screen may use, in stage px. */
export interface Area { left: number; top: number; width: number; height: number }
export function stepArea(stage: { width: number; height: number }): Area;
export function viewOfStep(box: Box, deviceHeight: number, area: Area): View;
export function heldView(want: View, now: View, step: View, box: Box, area: Area): View;
export function holeOf(box: Box, view: View): Box;
```

- [ ] **Step 1: Write the failing tests for `steps.ts`**

```ts
const entries: OutlineEntry[] = [
  { kind: 'screen', id: 'a', label: 'Home', detail: 'Laptop · /' },
  { kind: 'heading', id: 'h1', label: 'Checkout' },
  { kind: 'screen', id: 'b', label: 'Cart' },
  { kind: 'note', id: 'n', label: 'Ask about tax' },
  { kind: 'draft', id: 'c', label: 'Pay' },
  { kind: 'doc', id: 'd', label: 'Brief' },
];

it('keeps screens and drafts in order, under the heading before them', () => {
  expect(stepsOf(entries)).toEqual([
    { id: 'a', label: 'Home', detail: 'Laptop · /', group: null },
    { id: 'b', label: 'Cart', group: 'Checkout' },
    { id: 'c', label: 'Pay', group: 'Checkout' },
  ]);
});
it('starts at the selected screen, else the first, else nowhere', () => {
  const steps = stepsOf(entries);
  expect(startAt(steps, 'c')).toBe('c');
  expect(startAt(steps, 'n')).toBe('a');
  expect(startAt(steps, null)).toBe('a');
  expect(startAt([], null)).toBeNull();
});
it('stops at either end', () => {
  const steps = stepsOf(entries);
  expect(stepBy(steps, 'a', 1)).toBe('b');
  expect(stepBy(steps, 'a', -1)).toBe('a');
  expect(stepBy(steps, 'c', 1)).toBe('c');
});
it('shows what took the place of a screen that left', () => {
  const steps = stepsOf(entries);
  expect(stillAt(steps, 'b', 0)).toBe('b');
  expect(stillAt(steps, 'gone', 1)).toBe('b');
  expect(stillAt(steps, 'gone', 9)).toBe('c');
  expect(stillAt([], 'gone', 0)).toBeNull();
});
```

- [ ] **Step 2: Run them.** `npx vitest run src/shell/steps.test.ts`. Expected: FAIL, no such module.
- [ ] **Step 3: Write `steps.ts`** to the signatures above.
- [ ] **Step 4: Run them.** Expected: PASS.
- [ ] **Step 5: Write the failing tests for `stepView.ts`**

`stepArea` leaves 264 px at the left for the outline when the stage is 900 px wide or more and 24 px otherwise, 24 px at the right, 24 px above, and 80 px below for the bar. `viewOfStep` takes the smallest of 1, the area's width over the box's, and the area's height over the smaller of the box's and the device's height. It centres the screen across. Down, it centres a screen that fits and puts a taller one's top at the area's top.

```ts
const wide = { left: 264, top: 24, width: 912, height: 796 }; // stepArea({ width: 1200, height: 900 })

it('leaves room for the outline on a wide stage only', () => {
  expect(stepArea({ width: 1200, height: 900 })).toEqual(wide);
  expect(stepArea({ width: 600, height: 900 })).toEqual({ left: 24, top: 24, width: 552, height: 796 });
});
it('shows a small screen at 100%, centred', () => {
  const v = viewOfStep({ x: 500, y: 100, width: 400, height: 200 }, 812, wide);
  expect(v).toEqual({ z: 1, x: 264 + 456 - 700, y: 24 + 398 - 200 });
});
it('fits a tall page by its device’s height and starts at its top', () => {
  const box = { x: 0, y: 1000, width: 375, height: 4000 };
  const v = viewOfStep(box, 796, wide);
  expect(v.z).toBe(1);
  expect(box.y * v.z + v.y).toBe(24);
});
it('never fits a screen wider than its room', () => {
  expect(viewOfStep({ x: 0, y: 0, width: 1824, height: 900 }, 900, wide).z).toBe(0.5);
});
it('lets a tall page move up and down, and stops at its ends', () => {
  const box = { x: 0, y: 0, width: 375, height: 4000 };
  const step = viewOfStep(box, 796, wide);
  expect(heldView({ ...step, y: step.y - 300, x: step.x + 50 }, step, step, box, wide)).toEqual({ ...step, y: step.y - 300 });
  expect(heldView({ ...step, y: step.y + 300 }, step, step, box, wide)).toEqual(step);
  expect(heldView({ ...step, y: -9999 }, step, step, box, wide).y).toBe(24 + 796 - 4000);
});
it('ignores a move to another zoom, keeping where the page was', () => {
  const box = { x: 0, y: 0, width: 375, height: 4000 };
  const step = viewOfStep(box, 796, wide);
  const now = { ...step, y: step.y - 300 };
  expect(heldView({ x: 5, y: 5, z: 0.2 }, now, step, box, wide)).toEqual(now);
});
it('keeps a screen that fits where it is', () => {
  const box = { x: 0, y: 0, width: 300, height: 200 };
  const step = viewOfStep(box, 800, wide);
  expect(heldView({ ...step, y: step.y - 40 }, step, step, box, wide)).toEqual(step);
});
```

- [ ] **Step 6: Run them.** `npx vitest run src/shell/stepView.test.ts`. Expected: FAIL.
- [ ] **Step 7: Write `stepView.ts`.** `holeOf` is the box in stage px: `x * z + view.x` and so on. Where `now` isn't at the step's zoom either, `heldView` gives `step`.
- [ ] **Step 8: Run both files.** Expected: PASS. Then `npm run lint && npm run typecheck`.
- [ ] **Step 9: Commit.** `feat: the steps of a board and how each is shown`

---

### Task 2: A camera that can be held

**Files:**
- Modify: `src/shell/useCamera.ts`
- Create: `src/shell/cameraHold.ts`, `src/shell/cameraHold.test.ts`

**Interfaces:**
- Produces, on `CameraApi`: `hold: (keep: Keep | null) => void`, where `export type Keep = (want: View, now: View) => View` is in `cameraHold.ts`.

While held, every move through the camera (`setView`, `jumpTo`, `animateTo`, `zoomTo`) goes through `keep` first. `now` is where a running animation is heading, else the view. `hold(null)` lets go. That one gate is why Claude adding a screen or a wheel zoom can't move the view: no caller has to know about stepping.

- [ ] **Step 1: Write the failing test** for a small class, so it's tested with no React:

```ts
it('passes moves through what holds it, and leaves them alone when let go', () => {
  const hold = new CameraHold();
  const now = { x: 0, y: 0, z: 1 };
  const want = { x: 9, y: 9, z: 3 };
  expect(hold.apply(want, now)).toBe(want);
  hold.set((w, n) => ({ ...n, y: w.y }));
  expect(hold.apply(want, now)).toEqual({ x: 0, y: 9, z: 1 });
  hold.set(null);
  expect(hold.apply(want, now)).toBe(want);
});
```

- [ ] **Step 2: Run it.** `npx vitest run src/shell/cameraHold.test.ts`. Expected: FAIL.
- [ ] **Step 3: Write `CameraHold`** (`set(keep: Keep | null): void`, `apply(want: View, now: View): View`) and use it in `useCamera.ts`. In `setView`, read `now` before `spring.cancel()`, since cancelling loses the target. The frames of an animation go straight to the store and aren't held, only where it's going.
- [ ] **Step 4: Run** `npx vitest run src/shell src/viewer`, lint and typecheck. Expected: PASS, with no other camera test changed.
- [ ] **Step 5: Commit.** `feat: the camera can be held to one screen`

---

### Task 3: Step through in the canvas

**Files:**
- Create: `src/shell/useStepThrough.ts`, `src/shell/StepThrough.tsx`, `src/shell/StepThrough.css`, `e2e/stepThrough.spec.ts`
- Modify: `src/shared/input.ts`, `src/shell/frameShortcuts.ts`, `src/shell/canvasActions.ts`, `src/shell/Toolbar.tsx`, `src/shell/icons.tsx`, `src/shell/BoardArea.tsx`, `src/shell/useShell.ts`, `src/shell/domains.ts`
- Test: `src/shared/input.test.ts`, `src/shell/canvasActions.test.ts`, `src/shell/frameShortcuts.test.ts`

**Interfaces:**
- Consumes: Tasks 1 and 2.
- Produces:

```ts
// useStepThrough.ts
interface StepOptions {
  entries: OutlineEntry[];
  board: Board | null;
  sizes: Record<string, Size>;
  stage: RefObject<HTMLElement | null>;
  camera: Pick<CameraApi, 'animateTo' | 'getView' | 'hold' | 'setView' | 'store'>;
  /** Told each screen as it's shown, and null once closed. */
  onStep?: (id: string | null) => void;
}
export interface StepApi {
  open: boolean;
  steps: Step[];
  current: Step | null;
  start: (selectedId: string | null) => void;
  go: (id: string) => void;
  by: (by: 1 | -1) => void;
  scroll: (dy: number) => void;
  close: () => void;
}
export function useStepThrough(o: StepOptions): StepApi;

// StepThrough.tsx
export function StepThrough(props: { step: StepApi; hole: Box | null }): ReactNode;
```

**How it behaves:**

- The action is `step-through`, on plain `p`. It's in `BOARD_ONLY_ACTIONS` (a published page keeps its `P`), in `VIEW_ONLY` (it changes only the view), and in the *View* group of `SHORTCUT_GROUPS` as *Step through the screens, one at a time*.
- `runCanvasAction` does nothing at all while stepping, whatever the action: `ActionContext` gains `stepping: boolean` and `stepThrough: () => void`. A screen can forward a shortcut without the dialog hearing it, so the dialog's own keys aren't enough.
- The toolbar's button sits after *Outline*.
- In the canvas `onStep` selects the screen: `selectItem({ kind: 'frame', id })`. Selecting already wakes a resting screen (`useResting.ts` looks again when the selection changes) and tells its page it's in use (`set-focus`), so nothing is added to either. On closing the selection stays.
- While stepping, `useShell` counts the interface as hidden, as with `⌘\`: the panel and toolbar go, and it comes back if Claude is waiting for a yes. `ui.uiHidden` itself isn't touched, so closing restores what the person had. Any open comment, note being written or right-click menu is closed on starting.
- The view is worked out again when the screen's box or the stage's size changes (a `ResizeObserver` on the stage), keeping how far down a tall page was.
- `StepThrough` is a sibling of the stage in `.stage-wrap`, `role="dialog"`, `aria-modal="true"`, `data-over-board`, labelled *Step through*. It covers the stage and takes every pointer event. The dimming is one element over `hole` with a very large `box-shadow`; it takes no press of its own. The screen's selection ring and edge handle don't show.
- The outline is a `nav` at the left with the group names and a button for each step, the current one with `aria-current="step"` and scrolled into view. It's left out when `stepArea` leaves it no room.
- The bar is at the bottom centre: *Previous*, the label and `3 of 11`, *Next*, *Close*. The ends disable their button. A `role="status"` says `Cart, 3 of 11`.
- Keys, in the dialog: `→` and `Page Down` next; `←` and `Page Up` previous; `Home` and `End`; `↑` and `↓` scroll by 80 px; `Esc` or `P` closes. Every key stops there (`stopPropagation`), and Tab stays in (`keepTabIn`, `useKeepFocus`).
- The wheel scrolls by `normalizeWheel`'s `dy`, from a listener that isn't passive, so the browser doesn't zoom.
- On opening the dialog takes the focus. If the window loses focus to one of the board's iframes while it's open, the dialog takes it back. On closing, focus returns to the button that opened it.

- [ ] **Step 1: Write the failing unit tests.** `matchShortcut` gives `step-through` for `p` and null for `⌘P`, which is the browser's print. `BOARD_ONLY_ACTIONS` has it. The frame gate lets it run with nobody there. With `stepping: true`, `runCanvasAction` calls nothing for `delete`, `undo`, `zoom-fit` and `deselect`.
- [ ] **Step 2: Run them.** `npx vitest run src/shared/input.test.ts src/shell/canvasActions.test.ts src/shell/frameShortcuts.test.ts`. Expected: FAIL.
- [ ] **Step 3: Add the action, the gate, the button and its icon.** Run them again. Expected: PASS.
- [ ] **Step 4: Write the failing flows** in `e2e/stepThrough.spec.ts`, on the ordinary fixture canvas, starting with `clearBoardBeforeEach()`:
  1. `P steps through the screens in order and Esc leaves the last one selected`: three screens under a heading. `P` shows the dialog and `1 of 3`; `→` twice shows `3 of 3` with *Next* disabled; `Esc` closes it, and the third screen is selected.
  2. `starts at the selected screen, and picks one from the outline`: select the second, press `P`, see `2 of 3`; click the first in the outline, see `1 of 3`.
  3. `loads no page again`: set `window.__kept = true` in each screen's page, step through all of them, close, and find it in each still.
  4. `scrolls a tall page to its end and no further`: on the fixture's `/tall.html`, wheel far down; the screen's bottom edge is at the bottom of its room, and its left edge hasn't moved.
  5. `stays on the screen when something else moves the board`: while stepping, `⌘`-wheel over the stage, then add a screen through the MCP server's `add_screen` as `e2e/present.spec.ts` does. The box of the screen shown is the same to 1 px, and the count reads `of 4`.
  6. `keeps the arrow keys when a page takes the focus`: focus an input from inside a screen's page; `→` still steps.
  7. `goes to the next screen when the one shown leaves the board`: three screens, on the second, taken off with `remove_screen`; the third is shown as `2 of 2`. Taking that one off shows the first, `1 of 1`. (The board always keeps its last screen, so nothing left to show is only a unit test.)
  8. `changes nothing that is saved`: `.canvas/board.json` is the same text before and after, and Undo's state hasn't changed.
- [ ] **Step 5: Run them.** `npm run build && npx playwright test e2e/stepThrough.spec.ts`. Expected: FAIL, no dialog.
- [ ] **Step 6: Write the hook, the component and the styles, and wire them.** Honour `prefers-reduced-motion` in the dimming's fade; the camera already does.
- [ ] **Step 7: Run them.** Expected: PASS, three times over with `--repeat-each=3`.
- [ ] **Step 8: A resting screen.** Add a flow to `e2e/resting.spec.ts` with its shortened wait: step onto a screen at rest; its snapshot is showing when it's reached, and its live page takes over. Run that file, `e2e/present.spec.ts`, `e2e/outline.spec.ts` and `e2e/wheelFocus.spec.ts`. Expected: PASS.
- [ ] **Step 9: Look at it.** Take pictures at 1440 and 700 px wide, in the light and dark interface, and read them: the label isn't cut off, the outline doesn't cover the screen, and the dimmed board is still recognisable.
- [ ] **Step 10: Commit.** `feat: step through the board one screen at a time`

---

### Task 4: On a published board, with a link to each screen

**Files:**
- Create: `src/viewer/stepLink.ts`, `src/viewer/stepLink.test.ts`
- Modify: `src/viewer/Viewer.tsx`, `src/viewer/TopBar.tsx`, `src/viewer/keys.ts`, `src/viewer/keyActions.ts`, `src/viewer/viewer.css`
- Test: `src/viewer/keys.test.ts`, `src/viewer/keyActions.test.ts`, `e2e/publish.spec.ts`

**Interfaces:**
- Consumes: `useStepThrough`, `StepThrough`; the entries `useViewerOutline` has; sizes are `{}`, as its outline passes.
- Produces:

```ts
/** The screen a link names, or null. Never more than 100 characters; not checked against the board. */
export function stepInHash(hash: string): string | null;
/** The address with the step in it, or with it taken out; anything else in the hash is kept. */
export function withStep(href: string, id: string | null): string;
```

- [ ] **Step 1: Write the failing tests**

```ts
it('reads a step from the address', () => {
  expect(stepInHash('#step=f_tagged')).toBe('f_tagged');
  expect(stepInHash('#a=1&step=f%20b')).toBe('f b');
  expect(stepInHash('#top')).toBeNull();
  expect(stepInHash('#step=')).toBeNull();
  expect(stepInHash('#step=%E0%A4%A')).toBeNull();
  expect(stepInHash(`#step=${'x'.repeat(101)}`)).toBeNull();
});
it('puts it in, changes it and takes it out', () => {
  expect(withStep('https://x.test/b/?q=1', 'f_a')).toBe('https://x.test/b/?q=1#step=f_a');
  expect(withStep('https://x.test/b/#step=f_a', 'f_b')).toBe('https://x.test/b/#step=f_b');
  expect(withStep('https://x.test/b/#step=f_a', null)).toBe('https://x.test/b/');
});
```

  Also: `viewerKey` gives `step-through` for `p`, and `keyOfScreenAction('step-through')` is null, so a page can't start it.

- [ ] **Step 2: Run them.** `npx vitest run src/viewer`. Expected: FAIL.
- [ ] **Step 3: Write `stepLink.ts` and the key.** Run them. Expected: PASS.
- [ ] **Step 4: Write the failing flows** in `e2e/publish.spec.ts`, on the `board` fixture, which has 11 screens under *Published headings*:
  1. The top bar's *Step through* opens at `1 of 11`, *Home draft*; *Next* shows *Tagged* and the address ends `#step=f_tagged`; `Esc` takes it out.
  2. Opening the board at `#step=f_cascade` starts there.
  3. Opening it at `#step=f_nothing` shows the board as usual, with no dialog.
  4. A key in a live page, and a forged shortcut message from one, start nothing.
- [ ] **Step 5: Run them.** `npm run build && npx playwright test e2e/publish.spec.ts -g "tep"`. Expected: FAIL.
- [ ] **Step 6: Wire it.** The address changes by `history.replaceState`, so Back leaves the board as it does now. While it's open `runKey` does nothing, as for an open document; opening it closes an open document, a comment draft and an open screen. The top bar stays, and its zoom buttons are disabled. The comment link's `boardAddress` must not carry the step: check it, and pin that with a test.
- [ ] **Step 7: Run** `e2e/publish.spec.ts` and `e2e/publish-security.spec.ts` whole. Expected: PASS.
- [ ] **Step 8: Commit.** `feat: step through a published board, with a link to each screen`

---

### Task 5: Say so

**Files:**
- Modify: `README.md`, `docs/index.html`, `SPEC.md`, `docs/gaps.md`

- [ ] **Step 1: README and `docs/index.html`:** `P` in both shortcut tables, a short paragraph on stepping through, and the link in the part on published boards.
- [ ] **Step 2: SPEC.md:** in Phase 11, say what is done and that a flow's *Play* will use the same camera and dialog, with its steps in place of the outline's; the phases table reads *Partly done*.
- [ ] **Step 3: `docs/gaps.md`:** the four limits above.
- [ ] **Step 4: Run** `npx vitest run server/docs.test.ts` and lint. Expected: PASS.
- [ ] **Step 5: Commit.** `docs: step through`

`CLAUDE.md` also needs a sentence on this. The session running the plan writes it once the person has approved this plan, not an executing agent. The public docs site isn't published without asking.

## After the last task

One review of the whole branch, then every check: lint, typecheck, unit tests, `npm run test:pack`, and the whole browser suite.
