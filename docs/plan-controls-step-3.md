# The OKLCH colour picker: implementation plan

**Status: a plan to review. Nothing is built.**

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. Run every executing agent on Sonnet.

**Goal:** Every colour can be picked in OKLCH, and a pick keeps the format the colour is written in.

**Architecture:** A colour being picked is held as unclipped OKLCH. One function writes it in a format, and every pick, alpha change and typed colour goes through it. The browser's own colour input is replaced by a button that opens the canvas's picker, in one component every colour field shares.

**Tech Stack:** The repo's own: TypeScript, React, Vitest, Playwright. No new dependency.

**Spec:** Step 3 of [plan-controls.md](plan-controls.md).

## Global Constraints

- Work on a branch `oklch-picker` in a worktree of its own. No push, pull request or merge until asked.
- OKLCH is written with lightness and chroma to four decimals and hue to two: `oklch(0.5686 0.2023 259.67)`. Lightness is a percent (`56.86%`) where the value it replaces had one.
- Formats: `oklch`, `hex`, `rgb`, `hsl`. Hex with alpha is `#rrggbbaa`.
- *Too vivid for some screens* is quiet text, never a warning colour, and never blocks.
- Exact words: `Lightness`, `Chroma`, `Hue`, `Alpha`, `Format`, `Colour value`, `Too vivid for some screens`, `Pick from the screen`, `Not a colour the canvas can read`.
- `npm run lint`, `npm run typecheck`, `npm test` and `npm run test:e2e` pass before the work is called done. Never run browser tests beside the unit suite.
- Commits end with `Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>`.

## Checked already

- **Rounding.** Of 5,832 sRGB colours taken to OKLCH and back, three decimals and a one-decimal hue changed 1,241, by up to 6 in 255. Four and two changed 3, by one step. `tripletColors.ts` already uses four and two.
- **Vivid is common.** 87 of Tailwind 4.1.18's 242 colours are outside sRGB, `blue-500` and `violet-500` among them. Hence quiet text.
- **Vivid colours are confused today.** `oklch(0.50 0.2 120)` and `oklch(0.50 0.24 120)` clip to the same sRGB colour. `sameColor` calls them equal, so verification would pass the wrong one. `sameColorExactly` in `tokenValues.ts` clips the same way, so a pick from chroma 0.2 to 0.21 there is dropped as no change.
- **What Chrome reports.** `oklch()` stays `oklch()`, with lightness as a number. `hsl()` and hex become `rgb()`, so an element's computed colour can't say which it was. `#1f6feb80` is reported with alpha `0.5`.
- **Undo.** `useUndo.ts` already holds one step open while the pointer is down, so a drag on a slider is one step with no new code.

## Review Focus

- Chroma dragged to 0 and back: the hue is what it was, though the page reports a grey with no hue. (Task 3)
- Values coming back from the page late, mid-drag: the slider never jumps back. (Task 3)
- `⌫` or `⌘Z` with a slider focused: nothing on the board is deleted, and `⌘Z` undoes the pick. (Task 3)
- A colour field with nothing set (*None*): the first pick is opaque, and opening the picker alone records nothing. (Task 3)
- `bg-brand/50` with a vivid brand, picked to another vivid colour: the class doesn't keep the name `brand`. (Task 1)

---

### Task 1: Read and compare colours without clipping them

**Files:**
- Create: `src/shell/oklch.ts`, `src/shell/oklch.test.ts`
- Modify: `src/shell/colorSpaces.ts`, `src/shell/colors.ts`, `src/shell/tokenValues.ts:53`, `src/shell/scaleTailwindAlpha.ts:24`, `src/shell/tripletColors.ts` (its `toOklab` moves to `colorSpaces.ts`)
- Test: `colors.test.ts`, `tokenValues.test.ts`, and `scale.test.ts` for the class name

**Interfaces:**
- Produces, in `oklch.ts`:
  - `interface Oklch { l: number; c: number; h: number; a: number }`: `l` and `a` 0 to 1, `h` in degrees
  - `toOklch(value: string): Oklch | null`: unclipped; a grey has `c: 0` and `h: 0`
  - `inSrgb(color: Oklch): boolean`: every linear channel within 0.0005 of 0 to 1
  - `fitted(color: Oklch): Oklch`: the same lightness and hue, with chroma brought down until `inSrgb`
- Changes: `sameColor` and `sameColorExactly` tell vivid colours apart

- [ ] **Step 1: Write the failing tests**

```ts
const rounded = (v: string) => {
  const { l, c, h, a } = toOklch(v) as Oklch;
  return [l.toFixed(4), c.toFixed(4), h.toFixed(2), a].map(Number);
};

it.each([
  ['#1f6feb', [0.5686, 0.2023, 259.67, 1]],
  ['rgb(255 0 0 / 50%)', [0.628, 0.2577, 29.23, 0.5]],
  ['#808080', [0.5999, 0, 0, 1]],
  ['oklch(80% 0.36 145)', [0.8, 0.36, 145, 1]],
  ['oklch(0.5 0 none)', [0.5, 0, 0, 1]],
])('%s in OKLCH', (value, want) => {
  expect(rounded(value)).toEqual(want);
});

it('knows what a standard screen can show', () => {
  expect(inSrgb(toOklch('#ff0000') as Oklch)).toBe(true);
  expect(inSrgb({ l: 0.72, c: 0.11, h: 75, a: 1 })).toBe(true);
  expect(inSrgb({ l: 0.8, c: 0.36, h: 145, a: 1 })).toBe(false);
  expect(fitted({ l: 0.8, c: 0.36, h: 145, a: 1 }).c).toBeCloseTo(0.252, 2);
});
```

  And:
  - `sameColor('oklch(0.50 0.2 120)', 'oklch(0.50 0.24 120)')` is false. `sameTokenValueExactly` and `sameCssValue` of `oklch(0.50 0.2 120)` and `oklch(0.50 0.21 120)` are false.
  - `sameColor('oklch(0.637 0.237 25.331)', '#fb2c36')` stays true. That is Tailwind's red against the hex a page or a build tool gives for it.
  - `color(display-p3 0 1 0)` isn't the same as `#00ff00`'s OKLCH, `oklch(0.8664 0.2948 142.5)`, though both clip to that hex.
  - A class `bg-brand/50` whose colour is `oklch(0.50 0.2 120 / 0.5)`, changed to `oklch(0.50 0.24 120 / 0.5)`, is no longer `bg-brand/50`.
  - Every existing test in `colors.test.ts` still passes: `parseColor` goes on giving clipped sRGB.

- [ ] **Step 2: See them fail.** Run: `npx vitest run src/shell/oklch.test.ts src/shell/colors.test.ts src/shell/tokenValues.test.ts src/shell/scale.test.ts`

- [ ] **Step 3: Implement.** The readers in `colors.ts` give linear light unclipped; `parseColor` clips it and `toOklch` doesn't. Two colours are the same when they agree clipped, as now, and one of these holds: either is written in a form that can't go beyond sRGB (hex, `rgb`, `hsl`, `hwb`), or both are inside sRGB, or they are within 0.01 of each other in OKLab. For `sameColorExactly` that last distance is 0.0005.

- [ ] **Step 4: See them pass**, with `npm run typecheck && npm run lint`.

- [ ] **Step 5: Commit** `fix: two vivid colours are told apart`

---

### Task 2: Write a colour in the format it had

**Files:**
- Create: `src/shell/colorFormat.ts`, `src/shell/colorFormat.test.ts`
- Modify: `src/shell/colors.ts` (`readHex`, `withAlpha`, `pickedColor`), `src/shell/tripletColors.ts`, `src/shell/TokenFields.tsx`, `src/shell/scaleTailwind.ts:207`, `server/mcp/instructions.ts:38,223`
- Test: `colors.test.ts`, `tripletColors.test.ts`, `scale.test.ts`

**Interfaces:**
- Consumes: Task 1's `oklch.ts`.
- Produces, in `colorFormat.ts`:
  - `type ColorFormat = 'oklch' | 'hex' | 'rgb' | 'hsl'`
  - `formatOf(value: string): ColorFormat`: `oklch` for `oklch`, `oklab`, `lab`, `lch` and `color()`; `hex` for hex, a name or anything unread
  - `writtenColor(prop: StyleProp, classes: string): string | undefined`: the colour written in the element's last arbitrary class for `prop` with no variant (`bg-[…]`, `text-[…]`, `border-[…]`), its underscores as spaces
  - `elementFormat(computed: string, token?: string, written?: string): ColorFormat`: from the token's value, else from `written`, else the computed value, where a bare `rgb()` counts as `hex` because the page can't say and the field shows it as hex
  - `writeColor(color: Oklch, format: ColorFormat, like?: string): string`: `like` is the text it replaces, for a percent lightness and for `hsl()` with commas. Every format but `oklch` writes the `fitted` colour
- Changes: `withAlpha(value, alpha)` keeps the format of `value`. `writeTriplet` takes an `Oklch`, so an `oklch` triplet isn't clipped

- [ ] **Step 1: Write the failing tests**

```ts
const blue = toOklch('#1f6feb') as Oklch;

it.each([
  ['oklch', undefined, 'oklch(0.5686 0.2023 259.67)'],
  ['oklch', 'oklch(70% 0.1 20)', 'oklch(56.86% 0.2023 259.67)'],
  ['hex', undefined, '#1f6feb'],
  ['rgb', undefined, 'rgb(31, 111, 235)'],
] as const)('as %s like %s', (format, like, want) => {
  expect(writeColor(blue, format, like)).toBe(want);
});

it('keeps the format when only the alpha changes', () => {
  expect(withAlpha('oklch(0.72 0.11 75)', 0.5)).toBe('oklch(0.72 0.11 75 / 0.5)');
  expect(withAlpha('#1f6feb', 0.5)).toBe('#1f6feb80');
  expect(withAlpha('#1f6feb80', 1)).toBe('#1f6feb');
  expect(withAlpha('rgb(31, 111, 235)', 0.5)).toBe('rgba(31, 111, 235, 0.5)');
});
```

  And:
  - Red as `hsl` is `hsl(0 100% 50%)`, and like `hsl(222, 47%, 11%)` it is `hsl(0, 100%, 50%)`. Each of a dozen colours comes back from each format within one step in 255 a channel.
  - `parseColor('#1f6feb80')?.a` is `0.5`, as Chrome has it.
  - `elementFormat('rgb(1, 2, 3)')` is `hex`, with a token `oklch(0.1 0 0)` it is `oklch`, and with a written `hsl(222 47% 11%)` it is `hsl`. `writtenColor('background-color', 'p-2 hover:bg-[#fff] bg-[hsl(222_47%_11%)]')` is that `hsl`.
  - In Tailwind, `#1f6feb80` is still `bg-[#1f6feb]/50`. `oklch(0.72 0.11 75 / 0.5)` is `bg-[oklch(0.72_0.11_75_/_0.5)]`: Tailwind 3 can't put a modifier on it, and this form works in both.
  - `writeTriplet('oklch', …)` of `oklch(0.8 0.36 145)` keeps `0.36`.
  - The existing expectations that a hex colour's alpha or an OKLCH one's comes out as `rgba()` change to the above.

- [ ] **Step 2: See them fail.** Run: `npx vitest run src/shell/colorFormat.test.ts src/shell/colors.test.ts src/shell/tripletColors.test.ts src/shell/scale.test.ts`

- [ ] **Step 3: Implement.** The browser's own well still stands after this task, but a pick in it already keeps the format. Tell Claude in both guides that a colour arrives in the notation the user chose (`bg-[oklch(0.5686_0.2023_259.67)]` as well as `bg-[#1f6feb]`) and to write that notation, unless the project names exactly that colour.

- [ ] **Step 4: See them pass**, with `npx vitest run src/shell src/viewer server`, `npm run typecheck` and `npm run lint`.

- [ ] **Step 5: Commit** `feat: a changed colour keeps the format it was written in`

---

### Task 3: The picker

**Files:**
- Create: `src/shell/ColorPicker.tsx`, `ColorPicker.css`, `ColorPicker.test.ts`
- Create: `src/shell/usePickedColor.ts`, `usePickedColor.test.ts` (what is being picked)
- Create: `src/shell/colorTracks.ts`, `colorTracks.test.ts` (each slider's colours, and where sRGB stops)

**Interfaces:**
- Consumes: Tasks 1 and 2.
- Produces:
  - `<ColorPicker value format alpha like onValue label />`, with `value: string`, `format: ColorFormat`, `alpha: boolean` (false for a triplet, which hides *Alpha* and *Format*), `like?: string`, `onValue: (css: string) => void`, `label: string`
  - `usePickedColor(value: string, format: ColorFormat, like: string | undefined, onValue: (css: string) => void)`, giving `{ color: Oklch; format: ColorFormat; setFormat; change(part: Partial<Oklch>): void; type(text: string): string | null }`; `type` gives the reason a text is refused
  - `track(part: 'l' | 'c' | 'h' | 'a', color: Oklch): { background: string; srgbUntil?: number }`

- [ ] **Step 1: Write the failing tests**
  - Four sliders, each named and with a readable value (`aria-valuetext`: `72%`, `0.11`, `75°`, `100%`). Chroma runs 0 to 0.4.
  - Arrows step lightness and alpha by 1%, chroma by 0.01 and hue by 1; Shift is ten times that.
  - Chroma to 0, the page's value rerendered as `rgb(…)` grey, chroma back up: the hue is the first one.
  - Three changes sent, then the page's values arriving one by one: the sliders stay at the third. A value never sent (an undo) moves them.
  - Opened on `rgba(0, 0, 0, 0)`: nothing is sent. The first slider moved sends a colour with no alpha.
  - `oklch(0.8 0.36 145)` shows *Too vivid for some screens*. In `hex` the text isn't there, and the chroma slider stops at what fits.
  - *Format* changed sends nothing. The next change is written in it.
  - *Colour value* takes `#f00`, `hsl(…)`, `oklch(…)` and `rebeccapurple`, and *Format* follows what was typed. `banana` or `var(--x)` stays in the box with `Not a colour the canvas can read`.
  - Every slider carries `data-canvas-undo`, so `keyBelongsToTarget` in `src/shared/input.ts` leaves `⌘Z` to the board.
  - *Pick from the screen* is there only where `window.EyeDropper` is, and takes its `sRGBHex`. The browser's own picker has one today, so it isn't lost.
  - `track('c', …)` has `srgbUntil` near 0.152 for lightness 0.72 and hue 75.

- [ ] **Step 2: See them fail.** Run: `npx vitest run src/shell/ColorPicker.test.ts src/shell/usePickedColor.test.ts src/shell/colorTracks.test.ts`

- [ ] **Step 3: Implement.** Native `<input type="range">`, so dragging over a screen and assistive tech work without code. A name is read by a canvas 2D context's `fillStyle`, passed in so the unit test can stand in for it. `usePickedColor` remembers what it has sent until the newest comes back, and ignores those; anything else is read afresh. Tracks are gradients of a dozen stops in `oklch()`.

- [ ] **Step 4: See them pass**, with `npm run typecheck && npm run lint`.

- [ ] **Step 5: Commit** `feat: a colour picker in OKLCH`

---

### Task 4: Every colour field opens it

**Files:**
- Create: `src/shell/ColorWell.tsx`, `src/shell/ColorWell.test.ts`
- Modify: `src/shell/StyleFields.tsx` (`ColorField`, `ColorControl`), `src/shell/BarFields.tsx` (`Colour`), `src/shell/TokenFields.tsx` (`TokenColor`), `Panel.css:1034-1071`, `ElementBar.css`
- Modify: `e2e/helpers.ts`, and the flows that fill `input[type="color"]`: `bootstrap`, `fieldTokens`, `staticReload`, `stories`, `tailwind` and `tokens`

**Interfaces:**
- Consumes: Task 3's `ColorPicker`, Task 2's `elementFormat` and `writtenColor`.
- Produces:
  - `<ColorWell label value paint format like alpha onValue />`: the swatch, a button named `<label> colour, <paint as hex, or none>`, which opens the picker as a dialog of the same label
  - In `e2e/helpers.ts`: `pickColor(field: Locator, css: string)`, by the text box, and `wellOf(field: Locator): Locator`

- [ ] **Step 1: Write the failing tests** in `ColorWell.test.ts`: a click opens it with the focus on *Lightness*. Esc closes it and gives the focus back to the button. With something typed in *Colour value*, the first Esc discards that and the second closes. A press outside closes it and applies what was typed.

- [ ] **Step 2: See them fail.** Run: `npx vitest run src/shell/ColorWell.test.ts`

- [ ] **Step 3: Implement**, as `SpaceMenu.tsx` does its dialog: `menuSpot`, `useOutsideClose`, `useClosedByMoving`, `commitDraft`, and `PreferredSide` so the bar's opens away from the element. The field stops being a `<label>`, since a click inside the picker would press the button again; it becomes a `role="group"` with the same classes and title. `ColorField`, and `Colour` in the bar, pass `elementFormat(value, <its token's value among colors>, writtenColor(prop, el.classes))`. `ElementBar.css:28` makes text boxes in the bar 6 characters wide: the picker's is not one of those. A border that reads *Mixed* opens on black, as now.

- [ ] **Step 4: Move the flows over.** `.fill('#rrggbb')` on a well becomes `pickColor`, and `toHaveValue` becomes the button's name. No expectation about what is recorded changes, but for alpha on a hex token or a plain CSS colour, now `#rrggbbaa`.

- [ ] **Step 5: See them pass.** Run: `npx vitest run src/shell && npm run typecheck && npm run lint && npm run build && npx playwright test e2e/bootstrap.spec.ts e2e/fieldTokens.spec.ts e2e/staticReload.spec.ts e2e/stories.spec.ts e2e/tailwind.spec.ts e2e/tokens.spec.ts e2e/elementBar.spec.ts`

- [ ] **Step 6: Commit** `feat: colour fields open the canvas's own picker`

---

### Task 5: See it in the browser, and the docs

**Files:**
- Create: `e2e/colorPicker.spec.ts`, `fixtures/tailwind-html/oklch.html` (tokens `--clay: oklch(72% 0.11 75)`, `--sea: #1f6feb`, `--lime: oklch(0.50 0.2 120)`, `--ink: 0.62 0.2 29` used as `oklch(var(--ink))`)
- Modify: `SPEC.md:344`, `docs/gaps.md`, `README.md:418,435`, `docs/index.html`, `CLAUDE.md`, `docs/plan-controls.md`, `scripts/publishDocs.test.ts`

- [ ] **Step 1: Write the flows**
  1. `--clay` picked by dragging *Hue* over the screens: every screen shows it, the value still starts `oklch(72% 0.11`, and one undo puts it back.
  2. `--clay` at 50% alpha from the field, not the picker: still `oklch(`. `--sea` at 50%: `#1f6feb80`.
  3. An element whose fill is `--clay`: the picker opens in OKLCH, and the edit sent is an `oklch` class.
  4. `--lime` moved from chroma 0.2 to 0.24, sent, applied and verified. Marked applied with the source left at 0.2, it fails. Today both pass.
  5. By keyboard alone: Tab to a well, Enter, arrows, Esc. The focus is back on the well and nothing was deleted.
  6. From the bar at the element, the picker doesn't cover the element where there is room beside it. At the panel's narrowest (200 px) and a 700 px high window, all of it is on screen.
  7. *Pick from the screen* shows on `http://localhost` in Chrome.

- [ ] **Step 2: Run them.** Run: `npm run build && npx playwright test e2e/colorPicker.spec.ts`. Fix what they show.

- [ ] **Step 3: Update the docs.** `gaps.md` keeps what is still missing: an element's own `hsl()` or `rgb()` in plain CSS opens as hex, since the page reports neither; Tailwind writes an `rgb` pick as hex; switching only the format isn't an edit; `lab()`, `lch()` and `display-p3` are picked in OKLCH. Add `plan-controls-step-3.md` to the list in `publishDocs.test.ts`, and mark step 3 built in `plan-controls.md`.

- [ ] **Step 4: Take screenshots** of the picker from the panel and from the bar, in both themes. Send them to the person. Don't commit them.

- [ ] **Step 5: Run everything**, one after the other: `npm run lint`, `npm run typecheck`, `npm test`, `npm run test:e2e`.

- [ ] **Step 6: Commit** `test: picking colours in the browser`

## How to run it

In order, with a review after each task and one of the whole branch at the end. Tasks 1 and 2 are worth having alone: after them today's picker already keeps OKLCH, and verification tells vivid colours apart.
