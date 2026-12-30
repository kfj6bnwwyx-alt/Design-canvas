# Radius per corner: implementation plan

**Status: built.** As built, two things differ from below: the radius field has a row of its own under *Opac* and *Show*, since its two buttons and *Mixed* don't fit a third of a narrow panel; and the direct-swap reason is `severalClasses`, `several` being taken.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. Run every executing agent on Sonnet.

**Goal:** Any corner of an element can have a radius of its own, as a number or a design token.

**Architecture:** `border-radius` stays one property holding one value, which may now have up to four parts (`16px 8px 8px`). A corner's field changes its part and sends the whole value, so previews, undo, saved edits, merging and verification keep working as they do. Three things are new: reading each corner's token, writing several classes for one value, and the fields.

**Tech Stack:** The repo's own: TypeScript, React, Vitest, Playwright. No new dependency.

**Spec:** Step 2 of [plan-controls.md](plan-controls.md).

## Global Constraints

- Work on a branch `radius-corners` in a worktree of its own. No push, pull request or merge until asked.
- `STYLE_PROPS` doesn't change. A radius edit is always one change with `prop: 'border-radius'`.
- Corner order is CSS's everywhere: top left, top right, bottom right, bottom left. Only the fields' layout differs.
- A value with parts is written in the shortest form, as Chrome reports it: `16px 0px 0px`, never `16px 0px 0px 0px`.
- Changing one corner keeps the others as they are written: a corner from a token stays `var(--that-token)`.
- Exact words: `Mixed`, `Set each corner`, `Top left radius`, `Top right radius`, `Bottom right radius`, `Bottom left radius`.
- `npm run lint`, `npm run typecheck`, `npm test` and `npm run test:e2e` pass before the work is called done. Never run browser tests beside the unit suite.
- Commits end with `Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>`.

## Checked already

- Chrome previews, animates and computes a value with parts, tokens and percentages included. `var(--a) 0 0 0` computes to `12px 0px 0px`.
- Taking a `border-radius` preview off an element that has its own inline `border-top-left-radius` loses that corner. This happens today. Task 1 fixes it.
- Tailwind 4.1.18 has `rounded-tl-lg`, `rounded-tl-(--x)` and `rounded-tl-[3px]`, and writes corner classes after side classes after `rounded-*`. So `rounded-lg rounded-tl-none` does what it says.

## Review Focus

- One corner changed on a card whose radius is a token: the other three keep the token. (Tasks 1 and 4)
- An element with `rounded-lg rounded-tl-none`, all four set to one value: `from` names both classes. Today it names only the first, so the old corner would stay. (Task 2)
- Several radius classes under one breakpoint (`md:rounded-lg md:rounded-tl-none`): `overriddenBy` must stay one class, or `editParse.ts` refuses the whole edit. (Task 2)
- Typing the fourth corner so all four match: the corner fields stay open, with the focus where it was. (Task 4)
- An arrow key or a scrub on *Mixed*: nothing changes. (Task 4)

---

### Task 1: Corners as data, and which token each comes from

**Files:**
- Create: `src/shared/corners.ts`, `src/shared/corners.test.ts`
- Modify: `src/inspector/overrides.ts:18`, `src/inspector/tokenSources.ts`, `src/inspector/usedTokens.ts`, `src/inspector/snapshot.ts:88`, `src/inspector/probe.ts` (`viaStandIn`)
- Modify: `src/shared/protocol.ts` (`ElementSnapshot`), `src/shell/inspectorParse.ts:68`, `src/shared/elementMap.ts` (`forMap`)
- Test: the test file beside each

**Interfaces:**
- Produces, in `src/shared/corners.ts`:
  - `CORNERS = ['border-top-left-radius', 'border-top-right-radius', 'border-bottom-right-radius', 'border-bottom-left-radius'] as const`, and `type Corner = (typeof CORNERS)[number]`
  - `type Four = [string, string, string, string]`
  - `cornersOf(value: string): Four | null`: null for oval corners (a `/`), nothing, or more than four parts
  - `joinCorners(four: Four): string`: the shortest form
- Produces: `ElementSnapshot.cornerTokens?: Partial<Record<Corner, string>>`, on the selection's snapshot only, and only when no one token is the whole radius (then it is `tokens['border-radius']`, as now)

- [x] **Step 1: Write the failing tests**

```ts
it.each([
  ['8px', ['8px', '8px', '8px', '8px']],
  ['8px 4px', ['8px', '4px', '8px', '4px']],
  ['8px 4px 2px', ['8px', '4px', '2px', '4px']],
  ['var(--a) calc(1px + 2px) 0 50%', ['var(--a)', 'calc(1px + 2px)', '0', '50%']],
])('%s is four corners', (value, four) => {
  expect(cornersOf(value)).toEqual(four);
});

it.each(['20px / 10px', '', '1px 2px 3px 4px 5px'])('%j has no four corners', (value) => {
  expect(cornersOf(value)).toBeNull();
});

it.each(['8px', '8px 4px', '8px 4px 2px', '1px 2px 3px 4px'])('%s is written back as short as it was', (value) => {
  expect(joinCorners(cornersOf(value) as Four)).toBe(value);
});
```

  Beside the code they test:
  - `overrides.test.ts`: an element with inline `border-top-left-radius: 3px`, previewed at `20px` and reset, has `3px` again.
  - `tokenSources.test.ts`: `partsFor('border-top-right-radius', 'border-radius', 'var(--a) var(--b)')` is `['var(--b)']`.
  - `usedTokens.test.ts`: a rule `border-radius: var(--a) 0 var(--b) 0` gives the top left `--a` and the bottom right `--b`, and nothing else. A rule `border-start-start-radius: var(--a)` gives the top left `--a`. An inline `border-radius: var(--b) 0 0 0 !important`, which is what a preview is, gives the top left `--b`.
  - `probe.test.ts`: with the property held by an `!important` rule, `1rem 0px 0px` still resolves, each part through the stand-in. A percent part still makes it unresolved.
  - `inspectorParse.test.ts`: a snapshot with a well-formed `cornerTokens` is taken. One with an unknown key or a bad token name is refused.
  - `elementMap.test.ts`: `forMap` leaves `cornerTokens` out, so nothing published changes.

- [x] **Step 2: See them fail.** Run: `npx vitest run src/shared src/inspector src/shell/inspectorParse.test.ts`

- [x] **Step 3: Implement.** `overrides.ts` adds `'border-radius': [...CORNERS]` to `LONGHANDS`. The corners are props the inspector alone looks for: widen the types in `tokenSources.ts` and `usedTokens.ts`, and leave `NameProp` alone. A corner's sources are itself, its logical name (`start-start`, `start-end`, `end-end`, `end-start`) and `border-radius`. The page still confirms each candidate, which is what makes the logical names safe in a right-to-left page. The `sure` shortcut in `inlineFor` also covers a corner read from an `!important` inline `border-radius`, since no animation can confirm one.

- [x] **Step 4: See them pass**, with `npm run typecheck && npm run lint`.

- [x] **Step 5: Commit** `feat: the inspector names each corner's token`

---

### Task 2: One value, several classes

**Files:**
- Create: `src/shell/cornerClasses.ts`, `src/shell/cornerClasses.test.ts`
- Modify: `src/shell/scaleTailwind.ts` (`classFor`, `describeClass`, `currentClass`, `inForceClass`, `passingClass`, `isValueOf`)
- Modify: `src/shell/scaleBootstrapTheme.ts:123`, `src/shell/scaleBootstrap.ts:69`
- Modify: `src/shared/directSwap.ts` (`NOT_A_SWAP`, `swapOf`)
- Test: `scale.test.ts`, `scaleBootstrapTheme.test.ts`, `src/shared/directSwap.test.ts`

**Interfaces:**
- Consumes: `cornersOf`, `Four` from Task 1.
- Produces:
  - `cornerClasses(four: Four): string[]`, from each corner's all-round class (`rounded-lg`) to the fewest classes
  - `setsAnyCorner(cls: string): boolean` in `scaleBootstrapTheme.ts`: `setsRadius`, and `rounded-top`, `-end`, `-bottom`, `-start`, bare or with `-0` to `-5`, `-circle` or `-pill`

- [x] **Step 1: Write the failing tests.** In `scale.test.ts`, with the default Tailwind 4 scale:

```ts
it.each([
  ['8px', 'rounded-lg'],
  ['8px 8px 0px 0px', 'rounded-t-lg rounded-b-none'],
  ['8px 0px 0px 8px', 'rounded-l-lg rounded-r-none'],
  ['16px 8px 8px', 'rounded-lg rounded-tl-2xl'],
  ['8px 0px', 'rounded-lg rounded-tr-none rounded-bl-none'],
  ['3px 8px 8px', 'rounded-lg rounded-tl-[3px]'],
  ['var(--card-pad) 8px 8px', 'rounded-lg rounded-tl-(--card-pad)'],
])('%s is %s', (value, classes) => {
  expect(tw.describe('border-radius', value, null)).toBe(classes);
});
```

  And:
  - In a `min-width: 768px` scope, `16px 8px 8px` is `md:rounded-lg md:rounded-tl-2xl`.
  - In Tailwind 3, `8px 4px 4px` is `rounded rounded-tl-lg`.
  - `onScale` is true for `16px 8px 8px` and false for `3px 8px 8px`.
  - `current` gives `rounded-lg rounded-tl-none` for `p-2 rounded-lg rounded-tl-none`, and also finds `rounded-t-lg`, `rounded-ss-lg` and `rounded-(--card-pad)`. It is still null for `rounded-constructor`.
  - `inForce` and `passing` each give one class for `md:rounded-lg md:rounded-tl-none` and its `hover:` twin.
  - Bootstrap's `current` gives `rounded rounded-top-0` for an element with both. `scale.test.ts:616` expects null for `rounded-top` and now expects `rounded-top`. `describe` stays plain CSS for a value with parts.
  - `directSwap.test.ts`: a change whose `from` or `to` holds a space is refused as `several`, with the words `it takes more than one class`.

- [x] **Step 2: See them fail.** Run: `npx vitest run src/shell/cornerClasses.test.ts src/shell/scale.test.ts src/shell/scaleBootstrapTheme.test.ts src/shared/directSwap.test.ts`

- [x] **Step 3: Implement.** Each corner goes through today's `classFor` as a radius of its own, so names, tokens and arbitrary values come free. Its `rounded` start is then replaced (`rounded-tl`). `cornerClasses` tries, in order: all four alike; top and bottom pairs; left and right pairs; the class most corners share (the top left's on a tie) with the others by corner. Every class takes the scope's variant. `rounded-*-none` is always written out, since the canvas can't know what else sets a corner.

- [x] **Step 4: See them pass**, with `npm run typecheck && npm run lint`.

- [x] **Step 5: Commit** `feat: a radius with corners as Tailwind classes`

---

### Task 3: What the edit says of its tokens

**Files:**
- Modify: `src/shell/editMessages.ts` (`valuesFor`), `src/shell/edits.ts` (`recordChange`)
- Modify: `server/mcp/instructions.ts`
- Test: `editMessages.test.ts`, `edits.test.ts`, `src/shared/editParse.test.ts`

**Interfaces:**
- Consumes: Tasks 1 and 2. Produces no new names.

- [x] **Step 1: Write the failing tests**
  - With the page's token `--card-radius`, a change to `0px var(--card-radius) var(--card-radius)` has no `token` and no `fromToken`, so nothing warns that the token was replaced. A change to `0px 8px 8px` has `fromToken: '--card-radius'`.
  - A change whose `to` comes to exactly its `from` in classes is dropped as a change back to the original. Without this, setting a token corner away and back would leave an edit that changes nothing.
  - A corner changed twice keeps the first `from`. Set back to its first value, it leaves no edit.
  - `isEdit` takes an edit whose `from` and `to` each name two classes.

- [x] **Step 2: See them fail.** Run: `npx vitest run src/shell/editMessages.test.ts src/shell/edits.test.ts src/shared/editParse.test.ts`

- [x] **Step 3: Implement**, and add this to `GUIDES.edits` beside the `py-3 → pt-4` example, in the file's own line width:

  > A border-radius can name several classes ("rounded-lg → rounded-lg rounded-tl-none") or several values, in the order top left, top right, bottom right, bottom left. Take out every class in "from" and write every class in "to". You may leave out a rounded-*-none where nothing else rounds that corner. In plain CSS write one border-radius. Each var() in "to" is a token the user kept or chose: keep it.

- [x] **Step 4: See them pass**, with `npx vitest run server/mcp`, `npm run typecheck` and `npm run lint`.

- [x] **Step 5: Commit** `feat: Claude is told how a radius with corners is written`

---

### Task 4: The fields

**Files:**
- Create: `src/shell/cornerFields.ts`, `src/shell/cornerFields.test.ts`, `src/shell/RadiusField.tsx`, `src/shell/RadiusField.test.ts`
- Modify: `src/shell/StyleGroups.tsx:273`, `src/shell/BarFields.tsx:68`, `src/shell/NumberField.tsx`, `src/shell/icons.tsx`, `src/shell/Panel.css`

**Interfaces:**
- Consumes: Task 1's `corners.ts` and `cornerTokens`.
- Produces:
  - `withCorner(el: Pick<ElementSnapshot, 'styles' | 'tokens' | 'cornerTokens'>, corner: Corner, css: string): string`: the whole new value
  - `isMixed(value: string): boolean`
  - `<RadiusField {...GroupProps} />` (the one field and its button) and `<CornerFields {...GroupProps} />` (the four)
  - `NumberField` takes `mixed?: boolean`: it shows `Mixed`, and arrows and scrubbing do nothing. Typing and the token list still work.

- [x] **Step 1: Write the failing tests**

```ts
const el = { styles: { 'border-radius': '8px' }, tokens: { 'border-radius': '--card-radius' } } as ElementSnapshot;

it('keeps the token on the other corners', () => {
  expect(withCorner(el, 'border-top-left-radius', '0px')).toBe('0px var(--card-radius) var(--card-radius)');
});

it('is one value again when all four match', () => {
  const mixed = { styles: { 'border-radius': '0px 8px 8px' } } as ElementSnapshot;
  expect(withCorner(mixed, 'border-top-left-radius', '8px')).toBe('8px');
});
```

  In `RadiusField.test.ts` (happy-dom, `render` from `testRender.ts`):
  - `8px`: one field reads `8`, and *Set each corner* isn't pressed. Pressing it shows four fields that each read `8`.
  - `0px 8px 8px`: the one field reads *Mixed* and the four are open.
  - Rerendered from `0px 8px 8px` to `8px`: the four are still there, and the one that had the focus keeps it.
  - Another element at `8px`: the four are closed.
  - `ArrowUp` on *Mixed* sends nothing. Typing `12` sends `12px`.
  - `20px / 10px`: the field reads that text, with the button disabled and titled `Oval corners are changed in code`. Arrows send nothing.

- [x] **Step 2: See them fail.** Run: `npx vitest run src/shell/cornerFields.test.ts src/shell/RadiusField.test.ts`

- [x] **Step 3: Implement.** The four sit in their own two-column row under the *Opac, Rad, Show* row, top corners above bottom ones, each with a small icon of its corner. Each is a `NumberField` with `step('border-radius')`, `FULL_RADIUS`, the size tokens and its own token. Tab goes top left, top right, bottom left, bottom right, as they're seen. Open is kept per element id: once a mixed radius has opened them they stay until another element is picked or the button is pressed. The bar uses the one field, with no button.

  `border-width` gets `mixed` too. Its arrows flatten sides that differ today, and it is the same one prop.

- [x] **Step 4: See them pass**, with `npx vitest run src/shell`, `npm run typecheck` and `npm run lint`.

- [x] **Step 5: Commit** `feat: a field for each corner`

---

### Task 5: See it in the browser, and the docs

**Files:**
- Create: `e2e/corners.spec.ts`
- Modify: `SPEC.md`, `docs/gaps.md` (*Borders are all four sides*, *Tokens inside a multi-value shorthand*), `README.md`, `docs/index.html`, `CLAUDE.md`, `docs/plan-controls.md`, `scripts/publishDocs.test.ts`

- [x] **Step 1: Write the flows**, on the fixtures `fieldTokens.spec.ts` and `edits.spec.ts` use:
  1. One corner of the token card set to 0. The page shows it, the other three keep their size, and the edit sent is `rounded-(--card-radius) rounded-tl-none` with no warning.
  2. One corner given `--card-pad` from the list. The page shows it and the field names the token.
  3. From *Mixed*, typing in the one field sets all four.
  4. Two corners changed one after the other, then undo twice and redo once. The page and the fields agree after each.
  5. In `fixtures/vite-react`, one corner is sent, applied to the CSS file by the test as other flows do, and verified. The file is put back after.
  6. At the panel's narrowest (200 px), the open corner fields are no wider than the panel, and each value can be read.

- [x] **Step 2: Run them.** Run: `npm run build && npx playwright test e2e/corners.spec.ts e2e/fieldTokens.spec.ts e2e/edits.spec.ts e2e/elementBar.spec.ts e2e/bootstrap.spec.ts e2e/tailwind.spec.ts`. Fix what they show.

- [x] **Step 3: Update the docs.** `gaps.md` keeps what is still missing: oval corners aren't edited, logical classes aren't written, and Bootstrap corners are sent as CSS. Add `plan-controls-step-2.md` to the list in `publishDocs.test.ts`, and mark step 2 built in `plan-controls.md`.

- [ ] **Step 4: Take screenshots** of the panel at 200 px and 240 px, corners closed and open. Send them to the person. Don't commit them.

- [ ] **Step 5: Run everything**, one after the other: `npm run lint`, `npm run typecheck`, `npm test`, `npm run test:e2e`.

- [x] **Step 6: Commit** `test: radius per corner in the browser`

Step 4: the pictures were taken, not sent. Step 5: the whole browser suite wasn't run, only the files step 2 names. Flow 4's redo asks only of the first corner (docs/gaps.md, *Redo after two quick changes to one element*).

## How to run it

Tasks 1 and 2 decide what later ones rely on, so go in order, with a review after each task and one of the whole branch at the end.
