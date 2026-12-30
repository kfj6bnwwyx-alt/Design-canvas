# Controls: tidy the side panels, radius per corner, OKLCH, new colour tokens

**Status: steps 1 to 3 are built. Step 4 is a plan to review.** Once approved, each gets its own task list before any code.

**Goal:** Let a designer do more of the work in *Controls*: set one corner on its own, pick colours in OKLCH, and add a colour token without leaving the canvas.

## Order

Four steps, each a branch and pull request of its own.

| Step | What | Size | Needs |
|---|---|---|---|
| 1 | Tidy the side panels: Activity, Comments and page names | Small to medium | |
| 2 | Radius per corner (built) | Medium | |
| 3 | The OKLCH colour picker (built) | Medium | |
| 4 | New colour tokens | Largest | Step 3's picker |

## Decided

| Question | Decision |
|---|---|
| Which format does a new token start in? | The one the project's colour tokens mostly use; OKLCH where it has none |
| Does a pick change a colour's format? | No. OKLCH stays OKLCH and hex stays hex, unless the person switches it |
| Who writes a new token to source? | Claude, as with every other token edit. The canvas writes no source itself |

The rest of this document is proposed, and open to change.

## Step 1: Tidy the side panels (built)

The task list is in [plan-controls-step-1.md](plan-controls-step-1.md).

**The fault.** `ActivityList.tsx` prints the active screen's whole address in a button that `.scope button` in `Panel.css` fixes at 20 px high. A draft's address (`/__canvas-draft/placed-html-order-placed-celebration`) wraps and spills over the text below.

- The choices read **All pages** and **This page**. The second one's tooltip says which page.
- `.scope` buttons stay on one line and end in an ellipsis. The columns may shrink (`minmax(0, 1fr)`).
- One helper says a page as a person knows it. An app page is its path. A draft is `Draft · <its screen's name>`, or its slug when no screen shows it. Used in the Activity rows, *Only this page (…)* and each thread's place in Comments, `DetachedNote.tsx`, and the hint under *Send this version*. The Page field keeps the real address, since it is edited there.
- With *This page* on and nothing to list, it says *Nothing on this page yet*. Today it says *Nothing yet: sending an edit starts the log*, even when other pages have activity.
- The choices are hidden while the log is empty.
- The chosen option is grey in Activity and Comments. Blue stays for *Laptop only* and the like, where it warns that an edit is limited.

**Comments is a tab.** An icon with the count of open threads, beside *Controls*. The panel turns to it whenever the Comment tool is pressed or a comment is left, and goes back to the tab before when the tool is left, unless a thread is open. The button over the board shows only while the right panel is closed.

**Activity sits with Claude (decided 30 December 2026).** A clock button in the header of Claude's panel, with the count of what's new, shows the list in place of the conversation. The edits waiting and the message box stay. The section at the foot of *Controls* goes.

**Checks:** unit tests for the helper and for which panel shows; a browser flow with a 60-character draft name at the panel's narrowest (200 px) and widest (560 px).

## Step 2: Radius per corner (built)

The task list is in [plan-controls-step-2.md](plan-controls-step-2.md).

**Today.** `border-radius` is one property with one field. `docs/gaps.md` lists corners as missing.

**What the person sees**

```
Rad [ 8        ] [⌗]          one field, as now

Rad [ Mixed    ] [⌗]          opened, with corners that differ
    ┌ [ 16 ]   [ 16 ] ┐
    └ [ 0  ]   [ 0  ] ┘
```

- The button opens four fields, set out as the corners are. They open by themselves when the corners differ.
- Each corner takes a number or a size token, with the list, arrow keys and scrubbing other fields have.
- Typing in the single field sets all four. The arrow keys do nothing on *Mixed*, so one press can't flatten four different corners.
- The bar at the element keeps one Radius field, which also reads *Mixed*.

**How it works**

- `border-radius` stays one property, whose value may have up to four parts (`16px 8px 8px`). A corner's field changes its part and keeps the others, tokens included. An earlier draft had four new properties; one value needs far less, since previews, undo and verification already work on it.
- **Tailwind:** the fewest classes that say it: `rounded-lg`, `rounded-t-lg rounded-b-none`, or `rounded-lg rounded-tl-none`. The edit's `from` is every radius class the element has today.
- **Bootstrap and plain CSS:** CSS values, as radius mostly is now. Claude is told to write one short `border-radius` where it can.
- **Tokens:** a corner's token is read from its own part of `border-radius: var(--a) var(--b)`. Today a radius made of different tokens names none.
- **Oval corners** (`20px / 10px`) are shown as they are, and not edited per corner.
- Logical corners (`rounded-s-*`, `border-start-start-radius`) are recognised as what sets a corner. The canvas doesn't write new ones.

**Checks:** unit tests for the classes, shorthand parts and tokens. Browser flows: one corner sent and verified; one corner given a token; all four set from *Mixed*; undo.

## Step 3: The OKLCH colour picker (built)

The task list is in [plan-controls-step-3.md](plan-controls-step-3.md).

**Today.** The canvas reads and shows `oklch()`. The well is the browser's own picker, which only gives hex. So a pick writes hex or `rgba()` over an OKLCH colour, and changing only the alpha rewrites it as `rgb()` too (`withAlpha` in `colors.ts`). A colour token's value can't be typed.

**What the person sees**

```
┌──────────────────────────────┐
│ ███████  oklch(0.72 0.11 75) │   swatch, and a box to type any format
│ Lightness ──────●───── 72%   │
│ Chroma    ───●──────── 0.11  │
│ Hue       ──●───────── 75    │
│ Alpha     ───────────● 100%  │
│ Format  [ OKLCH ▾ ]          │
│ Too vivid for some screens   │
└──────────────────────────────┘
```

- It opens from every colour field: element colours, borders and tokens. It takes the focus, closes on Esc or a press outside, and one drag is one step of undo.
- Each slider's track shows the colours it would give, and marks where standard screens stop.
- The formats are OKLCH, hex, `rgb()` and `hsl()`. It opens in the one the colour is written in. Bare-number tokens (`222 47% 11%`) keep their form, with no format choice.
- *Too vivid for some screens* is quiet text, and never blocks. A third of Tailwind 4's own colours are that vivid.
- An eyedropper, where the browser has one, as its own picker does today.
- Switching the format changes nothing by itself. The next pick is written in it.

**How it works**

- `colorSpaces.ts` has the maths from OKLCH to sRGB. This adds the way back, and a check for whether a colour fits in sRGB.
- One pure function writes a colour in a given format, and picks and alpha changes both go through it. OKLCH is written with lightness and chroma to four decimals and hue to two. Fewer visibly shifts colours.
- The hue is kept while chroma is 0, so greying a colour and bringing it back doesn't turn it red.
- An element's computed colour doesn't always say how source writes it. The format is taken from the token or class behind it where that is known, and otherwise from what the browser reports.
- Verification must compare vivid colours without clipping both to sRGB first, or two different ones pass as equal. This already happens, and can also drop a small change to a vivid token.

**Checks:** unit tests that go there and back in each format. Browser flows: an OKLCH token stays OKLCH after a pick and after an alpha change; a hex one stays hex; the picker by keyboard alone.

## Step 4: New colour tokens

The task list is in [plan-controls-step-4.md](plan-controls-step-4.md). It needs step 3 built first.

**What the person sees**

- A **+** beside *Colours* in the Tokens list. It also shows on a page that declares no tokens.
- *New token from this colour…* at the end of a colour field's token list. It makes the token and gives it to the field, as one step of undo.
- A form with a name, a colour (Step 3's picker) and a swatch. The name's start follows the project: `--color-` in Tailwind 4, otherwise whatever its colour tokens share, or nothing.
- It refuses, with the reason, a name that isn't valid or is taken. Taken means on the page, in the project's stylesheets, in another waiting edit, or one of Tailwind's own colours.
- The new row is marked *New*. It can be removed, which puts back any field that uses it. To rename one, remove it and add it again.

**How it works**

- A token edit marked as new. It has no `from`, and it carries the file Claude should add it to: the one that declares most of the project's colour tokens.
- `editParse.ts` stays the one validator. The mark goes through saved edits, undo, merging between browsers, publishing and sending.
- The preview already works for a token the page doesn't declare, as it writes the property on the root.
- **In a Tailwind 4 project** a field that uses the new token is written as `bg-(--color-clay)`, which works whether or not the token exists yet, so the order of the two edits doesn't matter. Claude may write the shorter `bg-clay` once the token is in `@theme`.
- **Claude's instructions** gain a case: add this declaration, beside the tokens like it, and change no other.

**Checking it landed.** This is the main risk. Tailwind 4 leaves a theme token nothing uses out of the page (seen on 4.1.18 with `@theme`; `@theme static` keeps it, and `@theme inline` leaves it out even where `bg-clay` uses it). Today's check reads only the page, so it would wait for ever. Instead:

1. Where an open page declares the token, check it there, as now.
2. Otherwise look in the project's stylesheets, which the server already reads for tokens. Declared there with the right value, it is verified, and its row says *Added. No open page uses it yet.*
3. Found in neither, it fails and says so.

**Undo once it's in source.** The canvas can't take a token out of the project, so undo leaves it listed. A field that used it is put back.

**Not in this version:** a separate dark-mode value, size and radius tokens (the same form could make them later), renaming or deleting a token already in source, and tokens in a Tailwind 3 config or Sass. In those last two a new token is a `:root` property, and the form says so.

**Checks:** unit tests for names, formats, parsing and where it goes. Browser flows: add a token and verify it; make one from a field and undo both; a taken name; a Tailwind 4 token nothing uses.

## With every step

- Lint, types, unit tests and browser flows pass before a pull request.
- `SPEC.md`, `docs/gaps.md`, `README.md` and `docs/index.html` change with what they describe.
- Before and after screenshots at the panel's narrowest and usual widths.
- Executing agents run on Sonnet, with a review after each task.
