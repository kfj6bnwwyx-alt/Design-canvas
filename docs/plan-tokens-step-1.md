# Fitting tokens first: implementation plan

**Status: built.** As built, a token's radius list in the browser flow also offers `--card-radius` from the first screen (a field's list has every screen's tokens), and the field's own token takes the focus before *No token* as the list opens.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. Run every executing agent on Sonnet.

**Goal:** A field's token list opens on the tokens named for that field, with the rest one click away.

**Architecture:** One pure module reads a token's uses from its name and splits a field's list in two. The size list and the colour list draw the two groups. What a token is, how it's set and what is sent don't change.

**Tech Stack:** The repo's own: TypeScript, React, Vitest, Playwright. No new dependency.

**Spec:** Step 1 of [plan-tokens.md](plan-tokens.md). Drawn in `canvas.pen`, frame 9, first panel. Leave out that panel's *Raw values* row and the `→` lines: they're step 2.

## Global Constraints

- Work on a branch `fitting-tokens` in a worktree of its own, from `main`. No push, pull request or merge until asked.
- A name orders the list. It never hides a token for good, and never stops one being typed or chosen.
- Nothing is saved, and nothing new goes to Claude.
- Where no token fits, or every token does, the list is exactly as it is today, with no headings.
- Exact words: `Radius`, `Spacing`, `Text size`, `Line height`, `Border width`, `Text colours`, `Background colours`, `Border colours`, `Other sizes`, `Other colours`.
- *Other sizes* starts closed. *Other colours* is a heading only and always open.
- Small type is `--small`, and `--muted` for headings and counts.
- `npm run lint`, `npm run typecheck`, `npm test` and `npm run test:e2e` pass before the work is called done. Never run browser tests beside the unit suite.
- Commits end with `Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>`.

## Checked already

- The naming rule below was tried on every name in Task 1's tables, and gives what they say.
- **Colours are different from sizes.** In 10 local projects, 161 of 1,119 colour tokens (14%) say their use by name. Closing the others would hide most of a palette, so they stay open.
- A wider count of size names in those projects, taking in every number a stylesheet names, found about half say a use this rule knows. The list has to work well when most tokens are in *Other sizes*, so a click there opens all of them.
- `--border-radius` is a common name, so `border` doesn't count beside `radius`. Without that, a border width field would offer corner radii.
- Tailwind 4 has `--text-lg--line-height`, which is a line height and not a text size.
- `e2e/fieldTokens.spec.ts` line 189 picks `--card-pad` for a radius and `--card-radius` for padding. Both now sit under *Other sizes*, so that flow changes in Task 2.

## Review Focus

1. **The field's own token is in the other group.** *Other sizes* starts open, and that row is ticked and has the focus. (Task 2)
2. **Someone searches.** All tokens are searched, with no headings, even with *Other sizes* closed. (Task 2)
3. **A token set on part of the page.** It is sorted by its name like any other and keeps its *set in* line. (Task 1)
4. **The list opens near the window's edge.** It has room for *Other sizes* to open, and doesn't run off the window. (Task 2)
5. **Arrow keys in the field.** They still go through the token's family, whichever group it's in. (Task 2)

---

### Task 1: What a token's name says it's for

**Files:**
- Create: `src/shell/tokenScope.ts`
- Test: `src/shell/tokenScope.test.ts`

**Interfaces:**
- Consumes: `TokenChoice` from `src/shell/tokenRows.ts`
- Produces:

```ts
export type SizeUse = 'radius' | 'space' | 'text' | 'leading' | 'border';
export type ColorUse = 'text' | 'fill' | 'border';
export function sizeUses(name: string): SizeUse[];
export function colorUses(name: string): ColorUse[];

export interface Scoped {
  /** The heading over the tokens that fit: `Radius`. */
  title: string;
  fits: TokenChoice[];
  /** `Other sizes` or `Other colours`. */
  otherTitle: string;
  others: TokenChoice[];
}
/** A field's tokens in two groups, or null where the list stays as one. Both keep the order given. */
export function scoped(choices: readonly TokenChoice[], prop: string | undefined): Scoped | null;
```

**The rule.** Split a name into lower-case words at `-`, `_`, a capital after a small letter or digit, and a digit after a letter (`--cardRadius`, `--space4`). Match whole words only.

For a size, the first line that applies decides:

1. `tracking`, `weight`, or `letter` or `word` followed by `spacing`: no use.
2. `line` followed by `height`, or `leading`, or `lh`: `leading`.
3. The first word is `radius`, `spacing` or `text`: that use alone (`radius`, `space`, `text`).
4. Otherwise every use with a word in the name:

| Use | Words |
|---|---|
| `radius` | radius, radii, rounded, corner, corners |
| `space` | space, spacing, gap, gutter, padding, pad, margin, inset |
| `text` | text, font, type, fs |
| `border` | border, stroke, outline. Not counted beside a `radius` word |

For a colour, `on` or `foreground` means `text` alone. Otherwise every use with a word: `text` (text, fg), `fill` (background, bg, surface, fill), `border` (border, stroke, outline, divider, line).

**The fields:**

| Property | Use | Title |
|---|---|---|
| ends in `radius` | `radius` | Radius |
| `gap`, or starts with `padding` or `margin` | `space` | Spacing |
| `font-size` | `text` | Text size |
| `line-height` | `leading` | Line height |
| `border-width` | `border` | Border width |
| `color` | `text` | Text colours |
| `background-color` | `fill` | Background colours |
| `border-color` | `border` | Border colours |

Any other property, or none, gives null. So width, height, opacity and a shadow's colour stay as they are.

- [x] **Step 1: Write the failing tests** in `src/shell/tokenScope.test.ts`

```ts
it.each([
  ['--radius-control', ['radius']],
  ['--border-radius', ['radius']],
  ['--bs-border-radius-lg', ['radius']],
  ['--cardRadius', ['radius']],
  ['--space4', ['space']],
  ['--card-pad', ['space']],
  ['--spacing', ['space']],
  ['--spacing-text', ['space']],
  ['--text-lg', ['text']],
  ['--text-lg--line-height', ['leading']],
  ['--font-size-sm', ['text']],
  ['--lineHeight', ['leading']],
  ['--border-1', ['border']],
  ['--field-text-gap', ['space', 'text']],
  ['--font-weight-bold', []],
  ['--letter-spacing', []],
  ['--tracking-tight', []],
  ['--step-2', []],
  ['--context', []],
])('a size called %s is for %j', (name, uses) => expect(sizeUses(name)).toEqual(uses));

it.each([
  ['--color-text', ['text']],
  ['--card-foreground', ['text']],
  ['--on-surface', ['text']],
  ['--color-background', ['fill']],
  ['--surface-2', ['fill']],
  ['--divider', ['border']],
  ['--border-surface', ['fill', 'border']],
  ['--brand', []],
  ['--online', []],
])('a colour called %s is for %j', (name, uses) => expect(colorUses(name)).toEqual(uses));

const c = (name: string, value = '8px') => ({ name, value });

it('puts the tokens a radius field fits first, and keeps the order in each group', () => {
  const part = { ...c('--panel-radius'), part: '.card' };
  expect(scoped([c('--gap'), c('--radius-2'), part, c('--step-1')], 'border-radius')).toEqual({
    title: 'Radius',
    fits: [c('--radius-2'), part],
    otherTitle: 'Other sizes',
    others: [c('--gap'), c('--step-1')],
  });
});

it('takes one corner’s radius as a radius', () => {
  expect(scoped([c('--gap'), c('--radius-2')], 'border-top-left-radius')?.title).toBe('Radius');
});

it('leaves the list as one where nothing fits, everything does, or the field has no use', () => {
  expect(scoped([c('--gap')], 'border-radius')).toBeNull();
  expect(scoped([c('--gap')], 'padding-top')).toBeNull();
  expect(scoped([c('--gap'), c('--radius-2')], 'width')).toBeNull();
  expect(scoped([c('--gap'), c('--radius-2')], undefined)).toBeNull();
});

it('groups colours the same way', () => {
  const out = scoped([c('--brand', '#111'), c('--surface', '#fff')], 'background-color');
  expect(out?.title).toBe('Background colours');
  expect(out?.fits.map((t) => t.name)).toEqual(['--surface']);
  expect(out?.otherTitle).toBe('Other colours');
});
```

- [x] **Step 2: Run them.** `npx vitest run src/shell/tokenScope.test.ts` fails: no such module.
- [x] **Step 3: Implement** the four exports. Keep the words and the fields as tables, not branches.
- [x] **Step 4: Run them again.** All pass.
- [x] **Step 5: Commit** `feat: tell what a token is for from its name`.

---

### Task 2: The size list in two groups

**Files:**
- Create: `src/shell/SizeTokenList.tsx` (the open list, moved out of `SizeTokenMenu.tsx`)
- Create: `fixtures/tailwind-html/scope.html`
- Modify: `src/shell/SizeTokenMenu.tsx`, `src/shell/NumberField.tsx`
- Modify: `src/shell/StyleGroups.tsx` (`Length`, `Sides`), `src/shell/BorderShadow.tsx` (`BorderGroup`), `src/shell/BarFields.tsx` (`Length`)
- Modify: `src/shell/Panel.css`
- Test: `src/shell/NumberField.test.ts`, `e2e/fieldTokens.spec.ts`

**Interfaces:**
- Consumes: `scoped` and `Scoped` from Task 1
- Produces:
  - `NumberField` and `SizeTokenMenu` take `prop?: string`, the CSS property the field sets. Without it the list is one group.
  - CSS classes `token-group` (a heading) and `token-others` (the button that opens the closed group), used again in Task 3.

**What it does:**

- `SizeTokenList` is mounted only while the list is open. So the search text, and whether *Other sizes* is open, start afresh each time.
- Order: search, *No token*, the first heading and its rows, then the *Other sizes* button and its rows. Rows in each group stay smallest first.
- *Other sizes* starts open only if the field's token is in it.
- The button is a `menuitem` with `aria-expanded`, a chevron, the words and the count. The arrow keys reach it already, since `useMenuNav` takes every `menuitem`. Pressing it keeps the focus on it.
- Each group is a `role="group"` named by its heading.
- While the search field has text, matches from all tokens show as one list.
- Focus as the list opens: the search field, else the ticked row, else the first row, as today.
- Both callers of `sizeMenuSpot` count every row, plus one for *No token* and two for the headings when there are groups. So the list is placed with room for *Other sizes*.
- The four places that draw a `NumberField` with `choices={sizes}` pass their `prop`. Opacity and a shadow's parts don't.

- [x] **Step 1: Write the failing unit tests** in `NumberField.test.ts`, with this helper beside the ones there

```ts
const openList = (input: HTMLInputElement) =>
  act(() => {
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', altKey: true, bubbles: true }));
  });
const names = (host: HTMLElement) =>
  [...host.querySelectorAll('[role="menuitemradio"] .token-name')].map((n) => n.textContent);
const mixed = [
  { name: '--card-pad', value: '16px' },
  { name: '--radius-lg', value: '12px' },
  { name: '--radius-sm', value: '4px' },
  { name: '--gap', value: '8px' },
];

it('opens on the tokens that fit the field, with the others closed and counted', () => {
  const { input, view } = field('4px', { choices: mixed, prop: 'border-radius' });
  openList(input);
  expect(names(view.host)).toEqual(['--radius-sm', '--radius-lg']);
  const others = view.host.querySelector<HTMLElement>('.token-others');
  expect(others?.textContent).toContain('Other sizes');
  expect(others?.textContent).toContain('2');
  expect(others?.getAttribute('aria-expanded')).toBe('false');
  act(() => others?.click());
  expect(others?.getAttribute('aria-expanded')).toBe('true');
  expect(names(view.host)).toEqual(['--radius-sm', '--radius-lg', '--gap', '--card-pad']);
});

it('opens the other sizes from the start when the field’s token is one of them', () => {
  const { input, view } = field('8px', { choices: mixed, prop: 'border-radius', token: '--gap' });
  openList(input);
  expect(names(view.host)).toHaveLength(4);
  expect(document.activeElement?.getAttribute('aria-checked')).toBe('true');
});

it('has no headings where the field has no use or nothing fits', () => {
  for (const over of [{ prop: 'width' }, {}, { prop: 'font-size' }]) {
    const { input, view } = field('4px', { choices: mixed, ...over });
    openList(input);
    expect(names(view.host)).toHaveLength(4);
    expect(view.host.querySelector('.token-group, .token-others')).toBeNull();
  }
});

it('goes through a family with the arrows whichever group it is in', () => {
  const choices = [...mixed, { name: '--step-1', value: '4px' }, { name: '--step-2', value: '8px' }];
  const { input, onChange } = field('4px', { choices, prop: 'border-radius', token: '--step-1' });
  press(input, 'ArrowUp');
  expect(onChange).toHaveBeenCalledExactlyOnceWith('var(--step-2)');
});
```

- [x] **Step 2: Run them.** `npx vitest run src/shell/NumberField.test.ts`: the first fails. The other three pass already, and hold what mustn't change.
- [x] **Step 3: Implement** as above.
- [x] **Step 4: Run the shell's unit tests.** `npx vitest run src/shell` passes.
- [x] **Step 5: Add the page.** `scope.html` has its own `<style>` (as `steps.html` does) with a `.scoped` box, `border-radius: var(--radius-sm)`, and ten size tokens on `:root`: `--radius-sm` 4px, `--radius-lg` 12px, `--space-1` 5px, `--space-2` 10px, `--space-3` 15px, `--text-size` 20px, `--border-thin` 1px, `--step-1` 6px, `--step-2` 7px, `--hero` 90px. Ten is enough for the search field, which needs more than eight.
- [x] **Step 6: Write the browser flow** in `e2e/fieldTokens.spec.ts`

```ts
test('a radius field’s list opens on radius tokens, with the other sizes a click or a search away', async ({ page }) => {
  await selectOn(page, '/scope.html', '.scoped', 'div.scoped');
  const radius = field(page, 'Border radius');
  const list = page.locator('.token-choices');
  await radius.focus();
  await radius.press('Alt+ArrowDown');
  await expect(list.locator('[role="menuitemradio"] .token-name')).toHaveText(['--radius-sm', '--radius-lg']);

  await page.getByRole('menuitem', { name: /^Other sizes/ }).click();
  const last = menuRow(page, '--hero');
  await last.scrollIntoViewIfNeeded();
  await expect(last).toBeInViewport();
  await menuRow(page, '--space-2').click();
  await expect(screen(page, 1).locator('.scoped')).toHaveCSS('border-top-left-radius', '10px');

  // Another field, so *Other sizes* is closed: the search looks through it all the same.
  const top = field(page, 'Padding top');
  await top.focus();
  await top.press('Alt+ArrowDown');
  await page.getByRole('searchbox', { name: 'Search padding top tokens' }).fill('hero');
  await expect(list.locator('.token-name')).toHaveText(['--hero']);
  await expect(list.locator('.token-group, .token-others')).toHaveCount(0);
});
```

- [x] **Step 7: Bring the flow at line 189 up to date.** The radius list is now *No token* and `--card-radius`, with *Other sizes* closed. Open it from the keyboard, check `--local` and `--card-pad` in that order, and go on as before. For padding, open *Other sizes* before choosing `--card-radius`. Every other check in it stays.
- [x] **Step 8: Run the flows.** `npx playwright test e2e/fieldTokens.spec.ts e2e/elementBar.spec.ts` passes.
- [x] **Step 9: Commit** `feat: a number field lists the tokens that fit it first`.

---

### Task 3: The colour list in the same order

**Files:**
- Modify: `src/shell/TokenMenu.tsx`, `src/shell/StyleFields.tsx` (`ColorField`, `ColorControl`), `src/shell/BarFields.tsx` (`Colour`)
- Create: `src/shell/TokenMenu.test.ts`
- Modify: `fixtures/tailwind-html/scope.html`
- Test: `e2e/fieldTokens.spec.ts`

**Interfaces:**
- Consumes: `scoped` from Task 1; the `token-group` class from Task 2
- Produces: `TokenMenu` and `ColorControl` take `sets?: string`, the CSS property the field sets. `ColorControl` has a `prop` already, but that's its tooltip's words (`Fill, background-color` in the bar), so it can't be used.

**What it does:** two headings, both groups open, colours in the order they have today. No search is added. `ColorField` passes its own `prop` as `sets`, and the bar's `Colour` does too. A shadow's colour passes none. The list's place counts two more rows when there are headings.

- [x] **Step 1: Write the failing tests** in `TokenMenu.test.ts`, rendered with `testRender.ts` as `NumberField.test.ts` does

```ts
const options = [
  { name: '--brand', value: '#1f6feb' },
  { name: '--surface', value: '#ffffff' },
  { name: '--color-text', value: '#111111' },
];

it('puts the colours that fit the field first, with the others open below', () => {
  const host = open({ options, sets: 'background-color' });
  expect(headings(host)).toEqual(['Background colours', 'Other colours']);
  expect(names(host)).toEqual(['--surface', '--brand', '--color-text']);
});

it('is one list, in the order given, for a field with no use', () => {
  const host = open({ options });
  expect(headings(host)).toEqual([]);
  expect(names(host)).toEqual(['--brand', '--surface', '--color-text']);
});
```

`open` renders `TokenMenu` with `label: 'Fill'`, `shown: 'None'` and an `onPick` spy, clicks `.token-pick` and gives the host. `headings` reads `.token-group`, and `names` reads `.token-name`.

- [x] **Step 2: Run them.** `npx vitest run src/shell/TokenMenu.test.ts`: the first fails.
- [x] **Step 3: Implement** as above.
- [x] **Step 4: Run them again.** Both pass.
- [x] **Step 5: Add a browser flow.** `scope.html` gets `--brand: #1f6feb` and `--surface: #ffeedd`, and its box `background: var(--brand)`. The flow, `a fill field lists background colours first`, opens *Fill*'s list, checks both headings and that the names read `--surface`, `--brand`, then picks `--surface` and checks the box's colour.
- [x] **Step 6: Run the flows that open a colour list.** `npx playwright test e2e/fieldTokens.spec.ts e2e/elementBar.spec.ts e2e/tokens.spec.ts` passes.
- [x] **Step 7: Commit** `feat: a colour field lists the colours that fit it first`.

---

### Task 4: Documents and the whole check

**Files:**
- Modify: `README.md` and `docs/index.html` (*Tokens on an element*), `SPEC.md` (the *Panel* point of the same part), `docs/gaps.md`, `CLAUDE.md`
- Modify: `docs/plan-tokens.md` (step 1 marked built), `scripts/publishDocs.test.ts`

- [x] **Step 1: Say what it does** in `README.md` and `docs/index.html`: a field's list starts with the tokens named for it, the other sizes are under *Other sizes*, other colours follow below, and typing or searching finds any of them. Name `tokenScope.ts` in `SPEC.md` and `CLAUDE.md`.
- [x] **Step 2: Add the limits** to `docs/gaps.md`: use is read from English words in the name, width and height have no group, and a name can mislead (`--text-gap` counts as a text size, since `--text-*` is Tailwind's).
- [x] **Step 3: Add the plan files.** `plan-tokens.md` and `plan-tokens-step-1.md` are committed with the branch and added to the list in `scripts/publishDocs.test.ts`.
- [ ] **Step 4: Run everything, one after another.** `npm run lint`, `npm run typecheck`, `npm test`, then `npm run test:e2e`. All pass.
- [ ] **Step 5: Look at it** in the running canvas: a radius list, a padding list in the bar's Space list, and a fill list. Compare the first with frame 9.
- [x] **Step 6: Commit** `docs: fitting tokens first`.

Steps 4 and 5 are left unticked: the whole browser suite (`npm run test:e2e`) wasn't run, only the specs of the areas touched, and the radius list wasn't compared with the drawing (frame 9).

## Order

One after another. Task 1 is needed by 2 and 3, and 3 uses 2's headings.
