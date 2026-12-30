# Token layers: implementation plan

**Status: built.** As built: `TokenChoice` also carries `follows`, since a `calc()` of a token is never raw; a new token that points must point at a colour; the branch is `token-step-2`.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. Run every executing agent on Sonnet.

**Goal:** Tokens that say what they are for come before the raw values they point at, in fields and in the Tokens list.

**Architecture:** One pure module sorts tokens into the two layers from what each points at, which the panel reads already. Fields, the list and one hint draw it. Nothing new is read from the page.

**Tech Stack:** The repo's own: TypeScript, React, Vitest, Playwright. No new dependency.

**Spec:** Step 2 of [plan-tokens.md](plan-tokens.md). Drawn in `canvas.pen`, frame 9.

## Global Constraints

- Needs step 1 of this plan. Task 4’s form also needs step 4 of [plan-controls.md](plan-controls.md).
- Work on a branch `token-layers` in a worktree of its own. No push, pull request or merge until asked.
- A layer orders a list. It never hides a token for good or stops one being chosen.
- A project where no token points at another looks exactly as it does after step 1.
- The hint is view state for the tab: never saved, sent or undone.
- Exact words: `Raw values`, `Used by 3`, `Use --radius-control`, `A colour`, `Another token`.
- `npm run lint`, `npm run typecheck`, `npm test` and `npm run test:e2e` pass before the work is called done. Never run browser tests beside the unit suite.
- Commits end with `Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>`.

## Checked already

- `TokenRow.pointsAt` (`src/shell/tokenRows.ts`) is set only when a declaration, or its edit, is exactly `var(--other)`. `calc(var(--x) * 2)` doesn’t count, and shouldn’t.
- `referenceProblem` in `tokenRefs.ts` already refuses a loop, so no new check is needed for one typed. A loop the page itself has must still not hang.
- `TokenChoice` doesn’t carry `pointsAt`; `choicesOf` drops it. Task 1 adds it.
- A row shows the theme in force, so its pointer is that theme’s. A value only another theme points at counts as plain. This goes in `docs/gaps.md`.

## Review Focus

1. **A chain** (`--button → --action → --clay-500`): only the last is a raw value, and each row shows its next step alone. (Task 1)
2. **The page has a loop:** no hang, and neither token is raw. (Task 1)
3. **Only raw values fit a field:** they are listed as the ones that fit, not closed away. (Task 2)
4. **Two fitting tokens point at the raw value picked:** no hint, since the canvas can’t tell which is meant. (Task 3)
5. **Undo after taking the hint** goes back to the raw value in one step. (Task 3)

---

### Task 1: The two layers

**Files:** Create `src/shell/tokenLayers.ts`, `tokenLayers.test.ts`. Modify `src/shell/tokenRows.ts`, `tokenRows.test.ts`.

**Interfaces:**
- Produces:
  - `TokenChoice.pointsAt?: string` and `TokenChoice.usedBy?: string[]`, filled by `choicesOf`
  - `usersOf(rows: readonly Pick<TokenRow, 'name' | 'pointsAt'>[]): Map<string, string[]>`: the names that point at each, one step only
  - `isRaw(t: { pointsAt?: string; follows?: string; usedBy?: string[] }): boolean`: something points at it, and it points at and follows nothing

- [x] **Step 1: Write the failing tests**
  - `--action: var(--clay-500)`, `--button: var(--action)`, `--clay-500: #cd6f49`: only `--clay-500` is raw, used by `--action` alone.
  - A token nothing points at isn’t raw, nor is one declared `calc(var(--space) * 2)`.
  - Two tokens that point at each other: neither is raw, and the function returns.
  - `choicesOf` carries both fields. A part’s token has neither, and one that hides a page’s token of the same name isn’t given that token’s users.
- [x] **Step 2: See them fail.** Run: `npx vitest run src/shell/tokenLayers.test.ts src/shell/tokenRows.test.ts`
- [x] **Step 3: Implement.** `usersOf` is one pass over the rows, not a walk along the chain, so a loop can’t hang it.
- [x] **Step 4: See them pass**, with `npm run typecheck` and `npm run lint`.
- [x] **Step 5: Commit** `feat: tell a raw token from one that says what it is for`

---

### Task 2: Layers in a field’s list

**Files:** Modify `src/shell/tokenScope.ts`, `SizeTokenList.tsx`, `TokenMenu.tsx`, `Panel.css` and their tests.

**Interfaces:**
- Consumes: Task 1; step 1's `scoped`.
- Produces: `Scoped.raw: TokenChoice[]`. `fits` and `others` no longer hold what is in it.

- [x] **Step 1: Write the failing tests**
  - `--radius-control → --radius-8`, `--radius-8`, `--gap` in a radius field: fits `--radius-control`, raw `--radius-8`, others `--gap`.
  - A raw value whose name says nothing (`--size-8`) is in `raw` when a fitting token points at it, else in `others`.
  - With only raw values that fit, they are `fits` and `raw` is empty.
  - A size list shows *Raw values* closed with its count, above *Other sizes*, and open when it holds the field’s token. A colour list shows it open, last.
  - A row that points at another has `→ --radius-8` under its name, and it’s in the row’s title. Search still finds everything as one list.
- [x] **Step 2: See them fail.** Run: `npx vitest run src/shell/tokenScope.test.ts src/shell/NumberField.test.ts src/shell/TokenMenu.test.ts`
- [x] **Step 3: Implement.** The closed group from step 1 becomes one component used twice. `rowsTall` counts a row with a second line as 1.5, as it does a part’s.
- [x] **Step 4: See them pass**, with `npm run typecheck` and `npm run lint`.
- [x] **Step 5: Commit** `feat: fields list raw values after the tokens that use them`

---

### Task 3: The hint

**Files:** Create `src/shell/tokenHint.ts`, `TokenHint.tsx` and tests. Modify `src/shell/StyleGroups.tsx`, `BorderShadow.tsx`, `Panel.css`.

**Interfaces:**
- Produces:
  - `betterToken(prop: string, token: string | undefined, choices: readonly TokenChoice[]): string | null`: the one fitting token that points straight at this raw one
  - `tokenHints`: a store with `close(prop)`, `isClosed(prop)` and `subscribe`, for the life of the tab
  - `<TokenHint group props />`, which shows one line at most under a group's fields

- [x] **Step 1: Write the failing tests**
  - `--radius-8` in a radius field gives `--radius-control`; with a second fitting token pointing at it, null; in a padding field, null.
  - The line shows only for a property changed in this edit, never for what the page already had, and never on a last-seen snapshot.
  - *Use --radius-control* gives the field `var(--radius-control)`. The × closes it for that property in every element until the tab is reloaded.
  - All four sides changed at once show one line, and taking it sets all four.
- [x] **Step 2: See them fail.** Run: `npx vitest run src/shell/tokenHint.test.ts src/shell/TokenHint.test.ts`
- [x] **Step 3: Implement.** Work it out from `el.tokens`, `changed` and the choices each time. Keep only the closed properties. The bar at the element has no hint: it has no room.
- [x] **Step 4: See them pass**, with `npm run typecheck` and `npm run lint`.
- [x] **Step 5: Commit** `feat: a raw value offers the token that names its use`

---

### Task 4: Layers in the Tokens list, and a new token that points

**Files:** Modify `src/shell/TokensPanel.tsx`, `tokenRows.ts`, `NewTokenForm.tsx` and tests. Create `fixtures/tailwind-html/layers.html`. Test `e2e/fieldTokens.spec.ts`, `e2e/tokens.spec.ts`.

**Interfaces:**
- Consumes: Tasks 1 to 3; `NewTokenForm` and `TokensApi.add` from step 4 of [plan-controls.md](plan-controls.md).
- Produces: `groupRows` gives each group `rows` and `raw`.

- [x] **Step 1: Write the failing tests**
  - *Colours* and *Sizes* list their raw values last, under *Raw values*, each with `Used by 3` and the names in its title. *Other* has no second group.
  - A search shows matches in both, with no empty heading. Going to a pointed-at token’s row still works.
  - The form offers *A colour* or *Another token*. With *Another token*, *Add* records `var(--clay-500)`, and a name that isn’t a token is refused in `referenceProblem`’s words.
  - Browser: on `layers.html`, pick `--radius-8` for a radius, take the hint, undo once, and see `--radius-8` again. Then add a token that points at another and check what is sent.
- [x] **Step 2: See them fail.** Run: `npx vitest run src/shell`
- [x] **Step 3: Implement.** If step 4 of the controls plan isn’t merged, leave the form out, say so in `docs/gaps.md`, and do the rest.
- [x] **Step 4: See them pass**, with `npm run typecheck` and `npm run lint`.
- [x] **Step 5: Commit** `feat: the Tokens list shows layers`

---

### Task 5: The whole check and the documents

**Files:** `README.md`, `docs/index.html`, `SPEC.md`, `docs/gaps.md`, `CLAUDE.md`, the plan this belongs to, `scripts/publishDocs.test.ts`

- [x] **Step 1:** Say what it does in `README.md` and `docs/index.html`, how it works in `SPEC.md` and `CLAUDE.md`, and its limits in `docs/gaps.md`.
- [x] **Step 2:** Commit this file and its plan with the branch, listed in `scripts/publishDocs.test.ts`. Mark the step built in the plan.
- [x] **Step 3:** Run lint, types, unit tests, then the browser suite, one after another. All pass.
- [ ] **Step 4:** Look at it in the running canvas beside its drawing.
- [x] **Step 5: Commit** `docs: token layers`

## Order

One task after another, with a review after each.
