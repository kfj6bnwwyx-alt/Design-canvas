# Components: recognise them, browse them, edit the main one, make new ones

**Status: steps 1 to 5 are built: the label, the Components view, editing everywhere or only here, making a component, and the component sheet. The rest is a plan to review.** Each step has its own task list.

**Goal:** A designer can tell a component from a one-off, see every component with its props and uses, change one everywhere on purpose, and turn a one-off into a component.

## Order

Six steps, each a branch and pull request of its own. Each has its task list: `plan-components-step-1.md` to `plan-components-step-6.md`.

| Step | What | Size | Needs |
|---|---|---|---|
| 1 | The label: component, repeated or one-off | Medium | |
| 2 | The Components view: a list, and a page for each | Large | Step 1 |
| 3 | Edit everywhere, or only here | Medium | Step 1 |
| 4 | Make a component | Large | Steps 1 to 3 |
| 5 | The component sheet | Large | Step 2 |
| 6 | Explore options for a component | Medium | Steps 3 and 5 |

## Proposed decisions

| Question | Proposal |
|---|---|
| Who keeps the list of components? | The code. The canvas reads it and nobody keeps it by hand |
| What is the "main" component? | Its file. There is no copy on the board that could drift from it |
| Where do changes go by default? | Everywhere, as Claude is told today, but said on screen and easy to switch |
| Who writes the code? | Claude. The canvas writes no component |
| How does it look? | Drawn in the pen.dev file `canvas.pen`, on the page *What's next (review)*. Purple marks components, so blue still means selected |
| Should components have slots? | Yes, read from the code. A slot is a prop that takes content; the canvas adds no format of its own |
| What is on the sheet? | The real components, never drawings of them |
| Which frameworks? | React first. Vue, Svelte, Astro and Angular get the list and uses where files say enough, and *Not sure* where they don't |

## What the canvas knows today

- **A component index**, by file name, 500 at most (`componentsByFileName` in `server/context.ts`). Only Claude sees it. An edit's likely components are guessed by matching class names to file names, which finds little in a Tailwind project.
- **Where an element is written**, to the line, in a project with the optional Vite plugin (`data-canvas-source`). It covers React, Preact and Solid, not Next.js.
- **Where a class list is written**, with no plugin (`server/direct/sourceSearch.ts`), when it's in one place only.
- **What looks alike**, across every screen (*Show similar*).
- **Explore options**, for a screen or a selected element, up to five side by side.
- **Stories**, when the canvas's target is a Storybook. A canvas has one target, so a board usually shows the app or its Storybook, not both.

Measured on 30 December 2026, reading files only:

- Counting uses by following imports took about a second or less in each of 15 local project folders, the largest with over 6,000 imports.
- 202 of 203 exported React components found have no props or name them in their first line, so their names can be read as text.
- In one Tailwind project, a search by classes alone was certain of 64% of the class lists written out.
- Components imported by a package's name, as in a monorepo, came out with no uses. So the canvas says *No uses found*, never *Unused*.

## Step 1: The label

**What the person sees**, under the element's name in *Controls*:

| Label | When |
|---|---|
| **Component: Card** · used in 6 files | It's written in a component's file |
| **Looks repeated** · 5 alike | It's written in a page, or its file isn't known, and *Show similar* has found others |
| **One-off** | It's known to be written in a page |
| **Not sure** | The canvas can't tell where it's written. The tooltip says what would help, such as the plugin |

- The label opens the component's page (step 2).
- An element inside a component names the nearest one: a button inside a card is *Button*, and *Select parent* leads to *Card*.
- Content a page passes into a component belongs to the page. The text in a card is often a one-off though the card isn't.

**How it works**

- A server module gives each component its name, file, line, and the files that use it. It follows imports, aliases (`importAliases.ts` already reads them) and `index` files that pass exports on.
- A **page** is a route's file, or the file the app starts from. Any other file that exports a component is a component, even if it's used once.
- Where the element is written comes from the plugin; else from the class search, only when it is certain. A name that merely matches is never enough for the label.
- A file with several components is told apart by the line: the export the line is in.
- Claude's context for an edit uses the same answer in place of today's guess by name.

**Main risk:** a wrong label is worse than none, since it says how far a change goes. Anything uncertain is *Not sure*.

## Step 2: The Components view

**What the person sees**

```
┌ Components ─────────────── 42 ┐    ┌ ‹  Button ─────────────────────┐
│ Search                        │    │ src/ui/Button.tsx              │
│ Button             14 files   │    │ The main action on a page.     │
│ Card                6 files   │    │                                │
│ Field               5 files   │    │ On the board   9 on 4 screens  │
│ PageHeader          1 file    │    │ [ Outline them ]  [ Go to one ]│
│ Tooltip        No uses found  │    │                                │
└───────────────────────────────┘    │ Props                          │
                                     │  variant  primary, ghost       │
                                     │           primary ×8, ghost ×3 │
                                     │  size     sm, md       md ×11  │
                                     │  children any                  │
                                     │                                │
                                     │ Used in                        │
                                     │  src/pages/Orders.tsx      ×3  │
                                     │  src/ui/Card.tsx           ×1  │
                                     │                                │
                                     │ [ Edit component ]             │
                                     └────────────────────────────────┘
```

- **The list** is an icon tab of the right panel, between *Controls* and *Comments*. A fifth word doesn't fit in 240 px. It has a search, and is sorted by use.
- **The page** has the component's description, what it's made of, and the files that use it. A file that is a page on the board goes to that screen.
- **What it's made of** is its props, sorted by what a designer does with them, each with its default and the values really used:

| Part | Example | What you do with it |
|---|---|---|
| **Variants** | `variant`: primary, ghost | See how often each is used |
| **States** | `disabled`, `loading` | See which exist |
| **Content** | `label`, `image` | See what goes in |
| **Slots** | `children`, `icon`, `footer` | See which components really go in each |
| **Tokens** | `--radius-control` | Go to the token |

- With one on the board selected, *Controls* lists its slots and what is in each. *Change…* asks Claude to put something else there.
- Over four slots, one line says *Many slots. It may be easier as two components.* It's advice only.
- **The description** is the comment above the component in code, so other tools see the same words. Where there is none, *Ask Claude to describe it* writes one.
- **Outline them** marks its instances in every screen. With the plugin these are exact; otherwise they are what *Show similar* finds, and the page says so.
- **Its states** are listed where the project's stories are known.
- *Copy name* gives `Button · src/ui/Button.tsx`, and Claude has the same through a new `list_components` tool.

**How it works**

- **Sorting the parts** goes by type, then by name. A list of fixed words is a variant. On or off is a state. Text, numbers and images are content. A type that takes content (`ReactNode`, `ReactElement`, `children`) is a slot. In Vue, Svelte and Astro a `<slot>` says so itself. Anything else is under *Other props*.
- Its tokens are those its own file names. One that comes in through a shared class isn't listed.
- Props are read as text, never run: a destructured first argument, its type or interface in the same file, and defaults. `cva` variants give their names. What can't be read says *See the file*, with no guess.
- Values used are read from the places it's used, by the same careful reading `routeJsx.ts` gives `<Route>`. A value worked out in code counts as *set in code*.
- The index is read again when code changes, which the canvas already hears (`codeChanges.ts`).

**Not in this step:** each variant drawn on its own, apart from the app. That is step 5.

## Step 3: Edit everywhere, or only here

This is the part that answers "can I edit the main component and have it change across the app?" In code it already does: every use draws from the one file. What's missing is choosing it on purpose, and seeing it.

**What the person sees**

- With an element of a component selected, a switch: **Every Button** or **Only this one**. The first says how far it goes: *9 found on the board, 14 files*.
- *Edit component* on its page selects one on the board with **Every** chosen. With none on the board, it offers to add a page that uses it.
- With **Every**, all its instances on the board change as you edit, not only the one selected.
- The edit's row says which was chosen.

**How it works**

- An edit carries the component and the choice. With *Every*, Claude changes the component's file. With *Only this one*, it changes the place it's used: an existing prop or variant if one fits, else a class passed in. It never makes a copy of the component. If the component takes neither, it reports failed and says why.
- The live preview reaches every instance only with the plugin, where elements written on the same line are the same part. Without it the preview is on the selected one, and the switch says so.
- Checking looks at the selected element as now. With *Every* it also looks at the others on the board, and one that differs, perhaps through a variant of its own, is told but doesn't fail the edit.
- **A direct class swap is refused for *Only this one*** on a component. It writes to the component's file, so it would change them all.

**Main risk:** instances from one line in a loop share that line. *Only this one* may mean "every row of this table", and the switch has to say so.

## Step 4: Make a component

**What the person sees**

- *Make a component…* on a one-off or repeated element, in *Controls* and the right-click menu.
- A form:
  - **Name**, refused if it's taken or isn't a valid one.
  - **What varies:** the texts, images, links and colours that differ between the matches, each ticked and named. With one match, those found in it, unticked.
  - **Replace:** the matches, each of which can be left out. These are *Show similar*'s, with its × at a corner.
- Before the form, a component that already looks the same is offered: *This looks like Card. Use it instead?*
- Advice, never a block: under three matches it says *Used in 2 places. A component helps most from three.*

**How it works**

- It is a request to Claude, like any other: one run, with its own approvals. It carries the name, what varies, the chosen matches and the component index, and says where the project keeps components.
- Claude writes the component, replaces the matches, and adds a story if the project has stories.
- **The canvas then checks that nothing moved.** It measures the matches before, and again after. Each should look the same. Any that differ are listed, and can be outlined.

**Main risk:** this rewrites several files at once, and the canvas can't undo it. The form always says so, and to commit first. It can’t say whether there is uncommitted work, since the canvas never runs git.

**Not in this step:** phase 7's contracts, drafted states and *Build*. This starts from something that exists; those start from nothing. A component made here can be given a contract later.

## Step 5: The component sheet

The sticker sheet: the components themselves, laid out to look over.

**What the person sees**

- **All components:** *Show on a sheet* on the Components list. One example of each, under its name.
- **One component:** *Show on a sheet* on its page. A grid with its variants down and its states across.
- A sheet is a screen on the board. You can select, edit, comment on, compare and publish it like any other. Editing a cell with *Every Button* on changes the whole grid.
- A component that can't be shown by itself says why in its cell, and the rest still show.

**How it works**

- **With Storybook as the canvas's target**, the sheet is its stories, placed as *Component states…* places them today.
- **In a Vite app**, Claude writes one page that draws the real components: a page and its script in a hidden folder, `.canvas-sheet/`, at the project's root. Vite serves it in development and leaves it out of a normal build. The person sees and approves the files like any change.
- **Anywhere else** (Next.js among them) a page like that would ship with the app, so the canvas says a sheet needs Storybook.
- The combinations come from step 2's variants and states: 40 cells at most, then only the ones really used.
- Example content comes from a real use in the project. Where a component needs data or a provider, Claude adds the least that makes it show.
- Hover and focus aren't columns. The browser gives them only to a real pointer or keyboard, so try them in *Interact*.

**How it fits phase 7:** this is phase 7's sheet for components that already exist. Contracts and drafted cells can use the same grid later.

**Main risk:** components that only work inside the app (routing, sign-in, live data). Before building, try the page on two real projects and count how many components show.

## Step 6: Explore options for a component

*Explore options* works today for a screen or an element. This points it at a component.

**What the person sees**

- *Explore options* on a component's page, with a box to say what to try.
- Up to five options beside the current one, each drawn with the same variants, so they compare fairly.
- **Pick this**, on an option's name bar as today, applies it everywhere. **Keep this** on the current one keeps it. The others leave the board.

**How it works**

- Options are drafts, as they are today, so no source changes while you explore. An option holds one component's cells and not the whole sheet.
- *Pick this* is an edit of every use (step 3), written by Claude and checked on the board.
- An option that adds a prop or a slot says so before you pick it, since the places that use the component may need it too.

**Main risk:** a draft is a picture in HTML of the component, not the component. The real one may come out slightly different, so the check compares the two and lists what differs.

## Not in this plan

- A main component drawn on the board as an object of its own, as Figma has. It would be a second source of truth.
- Renaming, merging or deleting components, and changing a component's props or slots by hand. Ask Claude.
- Enforcing what may go in a slot.
- Components from an installed package (MUI, Radix). They can't be edited in the project, so the canvas never offers to. They may show as *Not sure*.

## With every step

- Lint, types, unit tests and browser flows pass before a pull request.
- What a project's files say is read as text, within a budget, and treated as untrusted.
- `SPEC.md`, `docs/gaps.md`, `README.md` and `docs/index.html` change with what they describe.
- The first branch adds `plan-components.md` and its task lists to the list in `scripts/publishDocs.test.ts`.
- Executing agents run on Sonnet, with a review after each task.
