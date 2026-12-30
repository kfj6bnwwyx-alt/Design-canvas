# Tokens: the right ones in each field, and in layers

**Status: step 1 is built; step 2 is a plan to review.** Each step has its own task list.

**Goal:** A radius field offers radius tokens first, and the canvas helps you use a token that says what it's for over a raw value.

Drawn in `canvas.pen`, page *What's next (review)*, frame 9.

## Order

| Step | What | Size | Needs |
|---|---|---|---|
| 1 | Scope: fitting tokens first (built) | Small | |
| 2 | Layers: semantic before primitive | Medium | Step 1 |

## Proposed decisions

| Question | Proposal |
|---|---|
| Does scope block anything? | No. Tokens that don't seem to fit are one click away under *Other sizes*, and typing a name always works |
| Where is scope kept? | Read from the name each time. Nothing is saved, and no project has to adopt a format |
| Which layers? | Semantic and primitive. A component's own tokens (`--button-radius`) count as semantic |
| How is a layer told? | A token that points at another is semantic. One that is pointed at and holds a raw value is primitive |
| What if a project has no layers? | Nothing changes. No hints, no groups |

## Today

- Tokens are sorted by value: colours, sizes, other (`choicesOf` in `src/shell/tokenRows.ts`). A radius field offers every size token, spacing included.
- The canvas already knows when a token points at another. It shows it, and lets you change where it points.
- Arrow keys already step through a family (`--space-2`, `--space-3`).

Measured on 30 December 2026 in the stylesheets of 10 local projects:

- 570 of 757 size tokens (75%) say what they're for by name. The rest don't, so names may order the list and never hide from it.
- 75 of those names fit two uses (`--card-padding-width`).
- 7 of the 10 have at least one token that points at another.

## Step 1: Scope

Task list: [plan-tokens-step-1.md](plan-tokens-step-1.md).

**What the person sees**

- A radius field's list opens on **Radius**, then **Other sizes**, closed, with its count.
- The same for spacing, text size, line height and border width. Colour fields put text, background and border colours first, and **Other colours** follows below, open. Only 14% of colour names say what they're for (161 of 1,119 in 10 projects), so closing it would hide most of a palette.
- Searching looks through all of them.
- The token a field has now is always shown, whatever its group.

**How it works**

- One pure function gives a name's uses, by its parts: `radius`, `rounded`, `corner`; `space`, `gap`, `padding`; `text`, `font`, `leading`; `border`, `stroke`. A name may have several. One with none is in *Other sizes*.
- Tailwind 4's own prefixes (`--radius-*`, `--spacing-*`, `--text-*`, `--leading-*`) decide it by themselves, since there they are the rule.
- If no token fits the field, the list looks as it does today.

**Checks:** unit tests for the names, including those with two uses and none. A browser flow: open a radius list, choose from *Other sizes*, and find one by search.

## Step 2: Layers

Task list: [plan-tokens-step-2.md](plan-tokens-step-2.md).

**What the person sees**

- **In a field's list**, semantic tokens come first, each with what it points at: `--radius-control → --radius-8`. Primitives follow under **Raw values**.
- **When you pick a raw value** that a fitting semantic token points at, one quiet line says so: *--radius-control points at this. Use it.* It never blocks, and it doesn't come back for that field once closed.
- **In the Tokens list**, *Colours* and *Sizes* each have the two groups. A primitive says how many tokens point at it, since changing it changes them all.
- **A new token** (step 4 of [plan-controls.md](plan-controls.md)) can point at an existing one in place of a value, so making a semantic token is one form.

**How it works**

- Everything comes from `pointsAt`, which the panel has already. A chain (`--button → --action → --clay-500`) shows its next step only.
- A token that is raw and that nothing points at is in neither layer. It's listed with the semantic ones, as in a project without layers.
- Themes keep working as they do: a dark theme usually changes where a semantic token points, and the canvas edits the declaration in force.

**Main risk:** calling a token a raw value when the project uses it directly on purpose. So the hint appears only where a fitting semantic token already points at it.

**Checks:** unit tests for chains, loops, themes and projects with no pointers. Browser flows: the hint, taking it, and closing it.

## Not in this plan

- Saving scopes, or writing them into the project's files.
- Renaming tokens, or turning a flat set into layers. That's a job to ask Claude for.
- A fourth layer, or modes beyond the themes the page has.

## With every step

- Lint, types, unit tests and browser flows pass before a pull request.
- `SPEC.md`, `docs/gaps.md`, `README.md` and `docs/index.html` change with what they describe.
- The first branch adds `plan-tokens.md` to the list in `scripts/publishDocs.test.ts`.
- Executing agents run on Sonnet, with a review after each task.
