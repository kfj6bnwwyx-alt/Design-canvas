# New colour tokens: implementation plan

**Status: a plan to review. Nothing is built.**

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. Run every executing agent on Sonnet.

**Goal:** A person can add a colour token to the project from the Tokens list or from a colour field, and see that it landed.

**Architecture:** A new token is a token edit marked `added`, with an empty `from`. It previews, saves, merges and is sent as any other token edit. Where no open page declares it after Claude applies it, the server looks for it in the project's stylesheets.

**Tech Stack:** The repo's own: TypeScript, React, Vitest, Playwright. No new dependency.

**Spec:** Step 4 of [plan-controls.md](plan-controls.md).

## Global Constraints

- **Step 3 must be built first.** This uses its `ColorPicker`, `toOklch` and `writeColor`.
- Work on a branch `new-color-tokens` in a worktree of its own. No push, pull request or merge until asked.
- Colours only, and the base declaration only: never a theme's.
- The canvas never writes the token to source. Claude does.
- Exact words: `New colour token`, `New token from this colour…`, `Name`, `Add token`, `Cancel`, `New`, `Remove`, `Added. No open page uses it yet.`
- `npm run lint`, `npm run typecheck`, `npm test` and `npm run test:e2e` pass before the work is called done. Never run browser tests beside the unit suite.
- Commits end with `Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>`.

## Checked already

On Tailwind 4.1.18:

- An unused token in `@theme` is left out of the page's CSS. `@theme static` keeps it. `@theme inline` leaves it out even where `bg-clay` uses it, so Claude is told not to add it there.
- `bg-(--color-clay)` works whether or not the theme knows the token, and once it does, puts it on the page. This is what `tokenClass` writes today for a token it doesn't know. So the field's class needs no change, and the order Claude applies the two edits in doesn't matter.
- `bg-clay` works only for a token in `@theme`, not one on `:root`.

In the code:

- `TokenPreview` shows a token the page doesn't declare, and the canvas's own sheet isn't read back as the page's.
- `tokenRows` already lists a token that has an edit and isn't on the page.
- `swapOf` refuses a class with brackets, so the canvas can never write a field's new token to source itself.
- `rootDeclarations` on the server reads `@theme` as well as `:root`.

## Review Focus

- A name Tailwind already has (`--color-red-500`) that the page doesn't use, so the canvas can't see it: refused, since adding it would change every `red-500`. (Task 1)
- Undo after Claude has added the token: the token stays listed, since the canvas can't take it out of source. The field that used it is put back. (Task 2)
- Discarding a new token from the edits list, not its row: the fields that used it are put back too. (Task 2)
- A project whose tokens are bare numbers (`222 47% 11%`): the new one is a whole colour, or `var(--clay)` in a field would be no colour. (Task 1)
- Someone else adds the same name to a stylesheet while the form is open: refused at *Add token*. (Task 4)

---

### Task 1: The name, the format and the place

**Files:**
- Create: `src/shell/newToken.ts`, `src/shell/newToken.test.ts`

**Interfaces:**
- Consumes: `ColorFormat` and `formatOf` (step 3), `TokenRow`, `isDefaultColor` in `tailwindColors.ts`.
- Produces:
  - `interface TokenHome { rows: readonly TokenRow[]; files: Record<string, string[]>; tailwind?: 3 | 4 }`: `files` is the context's `tokenFiles`
  - `newTokenFormat(home: TokenHome): ColorFormat`
  - `namePrefix(home: TokenHome): string`
  - `cleanName(typed: string): string`
  - `nameProblem(name: string, home: TokenHome, taken: ReadonlySet<string>): string | null`: `taken` is the tokens with a waiting edit
  - `addTo(home: TokenHome): string | undefined`: the file Claude should add it to

- [ ] **Step 1: Write the failing tests**
  - **Whose tokens count.** Only literal colours: a row with `pointsAt` doesn't. Those named in `files` are the project's own, and decide. Where there are none, the page's decide.
  - **Format.** Most of them hex gives `hex`; most OKLCH gives `oklch`; a tie goes to the first listed; none at all gives `oklch`. Triplets for `hsl()` give `hsl`, for `rgb()` give `hex`, and for `oklch()` give `oklch`.
  - **Prefix.** Tailwind 4 gives `--color-`. Otherwise it is the longest start, ending in `-`, that more than half of them share, at least two: `--brand-red`, `--brand-blue`, `--ink` give `--brand-`. Else `--`. Never `--bs-` or `--tw-`, which are the frameworks' own.
  - **Cleaning.** `cleanName(' clay dark ')` is `--clay-dark`, and `cleanName('--color-clay')` is itself.
  - **Place.** The file that declares the most of the project's colour tokens; the first listed on a tie; `undefined` where there is none.
  - **Problems**, with these words:

| Name | Reason |
|---|---|
| `--`, or the prefix alone | `Type a name.` |
| `--clay!`, or over 100 characters after the dashes | `Use letters, numbers, - and _ only, up to 100.` |
| `--tw-clay` | `Names that start with --tw- are Tailwind’s own.` |
| `--color-red-500` in Tailwind 4 | `Tailwind already has --color-red-500.` |
| in `rows`, `files` or `taken` | `There is already a token called --clay.` |
| `--clay` otherwise | none |

- [ ] **Step 2: See them fail.** Run: `npx vitest run src/shell/newToken.test.ts`
- [ ] **Step 3: Implement.** Pure functions, nothing read from the page.
- [ ] **Step 4: See them pass**, with `npm run typecheck && npm run lint`.
- [ ] **Step 5: Commit** `feat: a new colour token's name, format and place`

---

### Task 2: An edit that adds a token

**Files:**
- Modify: `src/shared/edit.ts` (`TokenTarget`), `src/shared/editParse.ts:64`, `src/shell/tokenEdits.ts`, `src/shell/tokenRows.ts`, `src/shell/editOperations.ts` (`resetElement`), `src/shell/useEditSending.ts:64`, `src/shell/undoRebase.ts`, `src/shell/EditRow.tsx`
- Test: the test file beside each, with `savedEdits.test.ts`, `editsMerge.test.ts`, and the test for `server/publish/unsentCss.ts`

**Interfaces:**
- Produces:
  - `TokenTarget.added?: true`: the project doesn't declare it yet. `declaredIn` then holds the one file to add it to, or is absent
  - `TokenChange.added?: true`
  - `TokenRow.added?: true`
  - `withoutToken(edits: TrackedEdit[], name: string): TrackedEdit[]` in `tokenEdits.ts`: the list without that added token, and without each change whose `token` it is; an edit left with no changes goes

- [ ] **Step 1: Write the failing tests**

```ts
const added = { name: '--clay', from: '', to: 'oklch(0.72 0.11 75)', added: true } as const;

it('records a token the project has not got', () => {
  const [t] = recordToken([], added, ctx);
  expect(t.edit.token).toEqual({ name: '--clay', added: true });
  expect(t.edit.changes).toEqual([{ prop: '--clay', from: '', to: 'oklch(0.72 0.11 75)' }]);
  expect(isEdit(t.edit)).toBe(true);
});
```

  And:
  - `isEdit` refuses an empty `from` without `added`, a `from` that isn't empty with it, and `added` with a `selector`, `media` or `computed`, or as anything but `true`.
  - A second change to it before it is verified keeps `added`, the edit's id and the empty `from`. One with `restart`, after it verified, is an ordinary edit from the value it was given.
  - It comes back from `parseSavedEdits`, and two browsers that added the same name end with one edit.
  - Its row is in *Colours*, `added`, with no `original` shown.
  - `withoutToken` takes the token and a field's change that uses it. The field's other changes stay.
  - `resetElement` on an added token goes through `withoutToken`, and any sent edit that leaves the list is withdrawn.
  - `rebaseUndone` past an added token that is in source keeps that edit as it was, with no `putBack`. The field that used it comes back as a `putBack` edit, as today.
  - The unsent stylesheet has `:root { --clay: oklch(0.72 0.11 75) !important; }`.
  - Its row in the edits list reads `New: oklch(0.72 0.11 75)`, with no arrow. Its tooltip is `To add to src/app.css`, or `To add to the project` with no file.

- [ ] **Step 2: See them fail.** Run: `npx vitest run src/shell src/shared server/publish`
- [ ] **Step 3: Implement.** `resetElement` shows the list `withoutToken` gives through `restoreList`, which puts the previews right.
- [ ] **Step 4: See them pass**, with `npm run typecheck && npm run lint`.
- [ ] **Step 5: Commit** `feat: an edit can add a design token`

---

### Task 3: Claude adds it, and the canvas checks

**Files:**
- Create: `server/declaredTokens.ts`, `server/declaredTokens.test.ts`, `src/shell/declaredApi.ts`, `src/shell/addedCheck.ts`, `src/shell/addedCheck.test.ts`
- Modify: `server/routes/project.ts`, `server/context.ts` (the reading of stylesheets, shared), `src/shell/useVerification.ts`, `src/shell/tokenVerify.ts` (`noScreenCanCheck`), `server/mcp/instructions.ts:69,231`, `server/edits.ts:25`, `server/mcp/resources.ts:135`

**Interfaces:**
- Produces:
  - `GET /__canvas/api/tokens/declared?name=--clay`, giving `{ declared: { file: string; value: string }[] | null }`. Null where the canvas has no project folder. Read afresh each time, from the stylesheets the context reads, with paths in the project
  - `declaredInFiles(name: string): Promise<{ file: string; value: string }[] | null>` in `declaredApi.ts`
  - `addedVerdict(want: string, page: string[] | null, files: { file: string; value: string }[] | null): { kind: 'verified'; reason?: string } | { kind: 'failed'; reason: string } | { kind: 'wait' }` in `addedCheck.ts`: `page` is what is wrong on the open pages that declare it, null where none does

- [ ] **Step 1: Write the failing tests**
  - **Lookup:** a token in `@theme`, `@theme inline`, `:root` and `html` is found, each with its file and value. One in `.dark`, a media query or a comment isn't. The route answers 400 for a name that fails `TOKEN_NAME`, and has the same origin check as its neighbours.
  - **Verdict:**

| Open pages | Stylesheets | Verdict |
|---|---|---|
| right | not asked | verified |
| wrong | not asked | failed, as a token edit fails now |
| none declares it | right, in any file | verified, `Added. No open page uses it yet.` |
| none declares it | another value | failed: `--clay: wanted oklch(…), declared as #fff in src/app.css` |
| none declares it | not there | failed: `--clay: not found in the project’s stylesheets` |
| none declares it | null | wait |

  - **Timing:** an applied added token looks at the pages for as long as any edit does (10 s) before the stylesheets decide, so a page still reloading has its say. Right on the page ends it at once.
  - **A deployed site:** the stylesheets never verify it. It waits for a deploy, as now.
  - `noScreenCanCheck` is false for an added token, unless the site is deployed or the lookup gave null.
  - `canvas://edits/{id}/context` gives `added: true`.

- [ ] **Step 2: See them fail.** Run: `npx vitest run server src/shell/addedCheck.test.ts src/shell/useVerification.test.ts src/shell/tokenVerify.test.ts`
- [ ] **Step 3: Implement.** The verdict is pure; `useVerification.ts` only gathers what it needs. Claude is told, in all three places:
  - `"token.added": true` means the project doesn't have this token. Add one declaration, in `token.declaredIn` when it names a file, beside the tokens like it, and change no other.
  - With Tailwind 4, a name that starts `--color-` goes in `@theme`: a plain one, made if the file has only `@theme inline`. Any other goes in `:root`.
  - If it is already there, from an earlier send, change its value.
  - An element edit in the same batch may use it as `bg-(--color-clay)`. With the token in `@theme`, `bg-clay` is the same and reads better.
- [ ] **Step 4: See them pass**, with `npm run typecheck && npm run lint`.
- [ ] **Step 5: Commit** `feat: a new token is checked on the page or in the stylesheets`

---

### Task 4: The form, and where it opens

**Files:**
- Create: `src/shell/NewTokenForm.tsx`, `NewTokenForm.css`, `NewTokenForm.test.ts`
- Modify: `src/shell/TokensPanel.tsx`, `src/shell/useTokens.ts`, `src/shell/TokenMenu.tsx`, `src/shell/StyleFields.tsx`, `src/shell/BarFields.tsx`, `src/shell/useEditing.ts`, `src/shell/domains.ts`
- Test: `TokenMenu.test.ts`, `TokensPanel.test.ts`, `useTokens.test.ts` (create any that isn't there)

**Interfaces:**
- Consumes: Tasks 1 to 3; step 3's `<ColorPicker>`.
- Produces:
  - `TokensApi.add(name: string, value: string): Promise<string | null>`: checks with `nameProblem`, then `declaredInFiles`, then records it. Gives the reason when it can't
  - `TokensApi.home: TokenHome` and `TokensApi.taken: ReadonlySet<string>`
  - `<NewTokenForm color tokens onAdded onClose />`, with `color?: string`, `tokens: Pick<TokensApi, 'add' | 'home' | 'taken'>`, `onAdded?: (name: string) => void`, `onClose: () => void`

- [ ] **Step 1: Write the failing tests**
  - **The form:** a dialog named `New colour token`. The focus starts in *Name*, at the end of the prefix. A given colour is shown in the project's format; with none it starts at `oklch(0.6 0.15 250)` in that format. Enter in *Name* adds it. A reason shows under *Name* as it's typed, but not before anything is, and *Add token* is off while there is one. Esc closes the form and nothing is recorded.
  - **Notes:** in Tailwind 4, a name without `--color-` says `Start it with --color- to get classes such as bg-clay.` and can still be added. In Tailwind 3 it says `Added to :root, not to your Tailwind config.`, and with Sass values in the project `Added to :root, not to your Sass variables.`
  - **The list:** a **+** named `New colour token` beside *Colours*. That heading shows with the **+** alone when the page has no colour token, once the page has been read.
  - **The row:** an added token has a `New` tag, and `Remove` in place of *Reset*. When fields use it, its tooltip says `Remove, and put back the 2 fields that use it`. Once it's verified both are gone.
  - **A field:** its token list ends with a line and `New token from this colour…`, even where the page has no tokens. It isn't there for *None*, *Mixed*, or in a last-seen snapshot.
  - **From a field:** *Add token* records the token first, then gives the field `var(--clay)`. Both are one step of undo.
  - If `add` answers with a reason because a stylesheet has the name by now, the form stays open and shows it.

- [ ] **Step 2: See them fail.** Run: `npx vitest run src/shell/NewTokenForm.test.ts src/shell/TokenMenu.test.ts src/shell/TokensPanel.test.ts src/shell/useTokens.test.ts`
- [ ] **Step 3: Implement.** The picker sits in the form itself, not in a popup over it. From a field, the form takes the list's place at the same spot, with `menuSpot`, `useOutsideClose` and `PreferredSide` as step 3's `ColorWell` uses them. A press outside closes the form without adding anything.
- [ ] **Step 4: See them pass**, with `npx vitest run src/shell`, `npm run typecheck` and `npm run lint`.
- [ ] **Step 5: Commit** `feat: add a colour token from the list or a field`

---

### Task 5: See it in the browser, and the docs

**Files:**
- Create: `e2e/newTokens.spec.ts`
- Modify: `SPEC.md` ("Tokens"), `docs/gaps.md`, `README.md`, `docs/index.html`, `CLAUDE.md`, `docs/plan-controls.md`, `scripts/publishDocs.test.ts`

- [ ] **Step 1: Write the flows.** Those that change source use a page and stylesheet of their own in `fixtures/static-edit`, put back afterwards.
  1. **+** on `bare.html`, which has no tokens: the token shows in the list, and `--clay` computes to it in every screen. It is still there after a reload.
  2. *New token from this colour…* on a card's fill: the field reads the token's name. One undo takes both away.
  3. `--brand` is refused as taken, and `--color-red-500` as Tailwind's.
  4. Sent, added to `:root` in the stylesheet and marked applied: *Verified*, with no reason.
  5. Added inside `@theme { … }`, which a browser ignores, just as Tailwind leaves out an unused token: *Verified*, with `Added. No open page uses it yet.`
  6. Marked applied with the stylesheet unchanged: *Failed*, `not found in the project’s stylesheets`.
  7. Undo after flow 4 with a field using it: the token stays listed, and the field's change waits to be sent back.
  8. By keyboard alone, from the bar at the element. At the panel's narrowest (200 px) and a 700 px high window, all of the form is on screen.
- [ ] **Step 2: Run them.** Run: `npm run build && npx playwright test e2e/newTokens.spec.ts e2e/tokens.spec.ts e2e/fieldTokens.spec.ts`. Fix what they show.
- [ ] **Step 3: Update the docs.** `gaps.md` says what is missing: a dark value for a new token, size and radius tokens, a Tailwind 3 config or Sass as the place, renaming a new token (remove it and add it again), deleting one from source, a stylesheet the canvas doesn't read (in HTML, or from a package), and a real Tailwind 4 build in a browser flow. Add `plan-controls-step-4.md` to the list in `publishDocs.test.ts`, and mark step 4 built in `plan-controls.md`.
- [ ] **Step 4: Take screenshots** of the form from the list, the panel's field and the bar, in both themes. Send them to the person. Don't commit them.
- [ ] **Step 5: Run everything**, one after the other: `npm run lint`, `npm run typecheck`, `npm test`, `npm run test:e2e`.
- [ ] **Step 6: Commit** `test: adding colour tokens in the browser`

## How to run it

In order, after step 3 has landed, with a review after each task and one of the whole branch at the end. Task 3 is the one to review hardest: it decides when the canvas says a token is in the project.
