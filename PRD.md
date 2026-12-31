# Canvas: product requirements

**Status:** draft, 27 December 2026. Pre-1.0, for use on your own machine.
**Package:** `visual-canvas` (a working name, see [Open questions](#open-questions)).

This says what the canvas is for, what it does today and what comes next. How it works is in [SPEC.md](SPEC.md), how to use it in [README.md](README.md), and every known limit in [docs/gaps.md](docs/gaps.md). Where they disagree, SPEC.md is right.

Lines marked **Proposed** were written for this document and haven't been agreed.

## Why this exists

It was built by a product designer who wanted an alternative to working only in Figma: to work in code, and keep the freedom of a canvas for exploring.

Figma is good for exploring because everything is laid out side by side and trying something costs nothing. Code is good because it's the real thing. Canvas is for having both: real screens on a board, changed by eye, with Claude doing the writing. Showing the work to someone else should take a link, not a pile of infrastructure.

## Summary

Canvas is a visual board in front of a running web app, for designers who work with Claude. You see the real screens side by side, try things by eye, compare versions and sketch new screens. Claude writes what you choose into the source, and the canvas looks at the page again to check that it landed. To share the board, you publish it as plain files anyone can open.

It works through a local proxy, so there is nothing to add to the app and no framework it depends on.

## The problem

- **A drawing isn't the product.** What was designed and what was built drift apart, and someone has to translate between them.
- **Code is a poor place to explore.** You see one page at one size, and trying three directions means three branches.
- **Describing a visual change in words is slow.** "A bit more space above the second card" takes several tries. A designer knows it when they see it.
- **An AI agent can't see what you mean, or whether it worked.** It reports a change as done without looking at the page.
- **Sharing work in progress takes too much.** A teammate needs the project running, or someone has to deploy it.

## Who it's for

**Designers first, working with Claude.** Claude is part of the product, not an add-on: it writes the code, drafts screens, proposes options and answers on the board. The person shouldn't need to write code, though the project is real and on their machine.

| Person | What they need |
|---|---|
| **A product designer working in code with Claude** (the main user) | To explore as freely as in a design tool, on the real product, within the system's own scale and tokens |
| **The people they share with:** teammates, stakeholders, engineers | To open a link, look through the screens, inspect them and leave a comment, with nothing to install |
| **An engineer on the same project** | Changes that arrive as clean code in the project's own style, with the reason beside them |

Claude has needs of its own: exact edits, the project's context, and a way to have its work checked.

## Goals

1. **Explore freely.** Side by side, several versions at once, easy to undo, and nothing reaches the source until the person chooses.
2. **The real app.** A screen on the board is a live page, not a copy. Drafts are for what doesn't exist yet.
3. **Claude does the writing.** A designer can go from an idea to working code without leaving the board.
4. **Speak the project's language.** Changes use its classes, its scale and its tokens.
5. **Checked, not assumed.** An edit counts as done only when the canvas has seen it on the page.
6. **Thin sharing.** A board is shared as plain files: no server of ours, no accounts to manage and no database.
7. **Any framework.** React, Vue, Angular, Svelte and plain HTML work with no per-framework setup. React may be the first or default for an optional extra, never the only way.

## Not goals

- Laying out pages by drag and drop, or drawing elements into a page.
- Replacing Figma for everything. Illustration, brand work and drawing from nothing stay there.
- Being a full product without Claude. Much of it works alone, but it isn't designed or judged that way.
- Generating whole apps from a prompt.
- Its own source rewriting per framework. The agent writes the code; the one exception is a plain class swap.
- A component format of its own that a project has to adopt.
- Hosting and live multiplayer. Sharing stays thin; the plan for more is [parked](#parked).

## What it does today

### Explore

- A board you pan and zoom, with screens at any page and size, sets of sizes, headings, notes and lines between screens or between elements in them.
- Variants of a screen, each with its own edits, to compare and send one.
- Draft screens for pages that don't exist yet, with text you edit in place.
- Options from Claude, side by side, to pick between.
- Claude's panel on the left, and *Board*, *Layers* and *Controls* on the right, either of which can be closed.
- A list of everything on the board, tidy up, undo and redo, copy and paste between tabs.
- *Layers*: a screen's elements as a tree, to find and select one that's hard to click.
- **Step through:** the board one large screen at a time, with Previous, Next and an outline.
- Screens nobody is using rest as pictures, so large boards stay light. While the app is down, a screen shows how it last looked.
- **Component states:** with Storybook as the target, a component's stories become a row of screens, one per state.

### Change it by eye

- Type, spacing, colour, border, shadow, radius and opacity, snapped to the project's scale, for all widths or one breakpoint.
- Design tokens: see which token sets a value, choose another, or change a token's own value everywhere at once.
- *Show similar* outlines and counts everything like the element you picked.

### Get it into the code

- Edits go to Claude Code as structured data over MCP, with enough context to find the element. An optional plugin adds the exact file and line (JSX on Vite so far).
- After Claude applies an edit, the canvas looks at the page and marks it verified or failed, with the reason.
- A plain class swap can be written without an agent, one click at a time. This is off until the person turns it on.
- Codex and Devin can stand in for Claude. Devin has only been tried against a stand-in for it.

### Work with Claude on the board

- Ask from the board or from a selected element; pick the model and effort; queue requests; answer Claude's questions; allow or refuse what it wants to do. Two runs can go at once.
- Claude can add and arrange screens, draw lines, write notes, headings and documents, and take pictures to check its own work. Its status and the element it's working on show on the board.

### Share and discuss

- **Published board:** one command writes a read-only copy as plain files, for any static host. People with nothing installed can look, inspect, step through with a link to each screen, and comment through GitHub issues, which come back to the board.
- Comments on elements, screens and documents, with @mentions, kept in the project and shared through git. Claude can be asked to act on a thread.
- Markdown documents on the board beside the screens they describe.
- A *ready for dev* mark on a screen.
- Review of a deployed site from a local canvas.

### Safety

- The app runs on its own origin, away from the canvas.
- Safe mode refuses the app's writes to its backend. It can't stop an app that calls an API at another address.
- What a page or project marks private is left out of saved pictures, and what is marked *Hide from AI* is kept from agents.
- With no account or server of ours, everything stays on the machine unless the person publishes, shares it or sends it to an agent.

## What comes next

Nothing here has a date. The order is **Proposed**; the content comes from SPEC.md and the plans.

### 1. Easy to install, for a designer (Proposed first)

Built ([plan](docs/plan-install.md)): one address installs it, `canvas` alone opens the board on the folder's app, and Claude can do both. It isn't released yet, so the address has nothing at it, and nobody outside has tried it.

- Attach the package to a tagged release, so one address installs it.
- Let Claude do the setting up: the person asks for the canvas, and it opens on their app.
- Include the notices for bundled open-source code, and test on the oldest Node version it claims to support, and on Linux.

**Done when** a designer who has Claude Code gets to their own app on the board without help.

### 2. Thinner sharing (Proposed)

Publishing works, but the person still has to find a host, and a commenter needs a GitHub account. Next, from least to most work:

1. A board as one zip that opens with no hosting (SPEC phase 12).
2. A short recipe for putting a board on a host the person already has, that Claude can follow. The Raspberry Pi plan is one example, behind a sign-in.
3. A way to comment without a GitHub account that still needs no server of ours. How isn't known yet, and it may not be possible.

**Done when** a designer can send a board to a colleague in a minute or two, and the colleague can answer.

### 3. Flows (SPEC phase 11)

Lines between elements and *Step through* are done. Still to come, in this order:

1. Save a named flow: ordered steps, each with a screen, an element and a caption.
2. Play it on the board. A tap is shown, not performed, unless the step says so.
3. Let Claude list and write flows.
4. Play it on a published board.
5. Record clicks into a flow. A password is never recorded.
6. Screens that hold a state, such as a cart with three items. This comes last, and only if flows prove useful without it.

**Done when** a person can hand over "this is how someone checks out" as one thing that plays.

### 4. Recipes for documenting the work (SPEC phase 10)

Skills that use the canvas's tools and write a document: a flow, a page at every size, an annotated spec, a brief or decision, and a review of what's open. The canvas points people and agents at the one that fits.

**Done when** "document the checkout flow" gives screens, lines and a document without further instruction.

### 5. Components (SPEC phase 7)

Showing existing stories is done. Still to come:

1. Storybook beside the app on one board. Today a canvas shows one or the other.
2. A contract per component: purpose, props, tokens and states, with states drafted before they're built.
3. *Build*: the agent writes the component and a story per state, and the canvas checks each one against its draft.

### 6. Design systems (SPEC phase 6)

Read tokens from a tokens file as well as from the page, and let the person correct once how each token is used. Nothing here needs Figma: reading its variables is a later, optional source, for when there is a Figma library worth connecting.

### Smaller pieces

- Exact file and line for Vue, Svelte and Angular.
- Ideas from UI Journey Review, not agreed: following lines while stepping, marking failure paths and decision points, folding away side states, a small map.

### Parked

- **Hosting and multiplayer:** live sessions, shared boards and review in the browser. This is the heavy infrastructure the canvas is meant to avoid. The plan is kept in [docs/plan-hosting.md](docs/plan-hosting.md), and starts only if thin sharing proves not to be enough.

## Requirements that hold for everything

| Area | Requirement |
|---|---|
| Setup | Nothing has to be added to the app. Plugins are optional, and nothing may need one |
| Framework | New work is tried on more than React before it's called done |
| Previews | Can always be thrown away, and never change the app's state |
| Writing to source | Only through the agent, or a class swap the person clicks for |
| Trust | What comes from a page, a file or a published board is checked before use, and never treated as an instruction |
| Infrastructure | Nothing may need a server, account or database of ours |
| Plain to a designer | The main path needs no terminal once the canvas is open, and no code to be read |
| Keyboard | Every feature can be reached and left by keyboard, with visible focus |
| Language | Plain words; a failure says what happened and what to do |
| Quality | Lint, types, unit tests and browser tests pass before a change is merged |
| Documents | README, SPEC and the gaps list change with the product |

## How we'd know it works

All **Proposed**. The canvas sends no usage data, so these would come from watching people use it and from the local activity log.

| Question | Measure | Target |
|---|---|---|
| Does it replace some Figma work? | Designers who explore a real change on the board rather than in Figma first | 3 of the first 5 |
| Is it quick to start? | Time for a designer with Claude Code to get their own app on the board | Under 5 minutes |
| Do edits land? | Share of sent edits verified on the first try | 90% |
| Is a failure honest? | Edits marked verified that were wrong | None |
| Is sharing thin? | Time from *share this* to a link or file someone else has open | Under 2 minutes |
| Can people answer? | Reviewers who leave a comment without help | 4 of 5 |
| Do people come back? | People who use it in a second week | To set after the first five |

## Risks

| Risk | What we do about it |
|---|---|
| Working in code still needs a running project, a terminal and git | Have Claude do the setup, and keep those out of the way once the board is open |
| Exploring in live pages may feel heavier than drawing | Lean on variants, drafts and Claude's options, and watch where people go back to Figma |
| It depends on Claude Code | Accepted. Codex and Devin can stand in, but the product is designed around Claude |
| Nobody outside this project has shown they want it | Make it easy to install, then watch five designers use it before building anything hosted |
| It's hard to grasp, because it does so much | Keep the first minutes to one path: open the app, change something, see it land |
| It needs the app running | Last-seen pictures, drafts and published boards cover part of this. Showing the real app is the point |
| Agents and frameworks change underneath it | Checks against the real Claude Code, Codex and Storybook; plain web standards wherever possible |
| It has met few large real apps | Try it on several before 1.0. Most testing so far is on small ones |
| A published board shows something private | Pictures are taken logged out, and hidden items can be left out, but documents and drafts are published as written. Check before sharing |

## Open questions

1. **The name.** `canvas` is taken on npm.
2. **Is the order above right?** Installing and sharing come first here because they stand between the canvas and any other designer.
3. **Is a GitHub account too much to ask of someone commenting?** If so, the third step of thinner sharing moves up.
4. **What does 1.0 mean?** **Proposed:** installs in one command, has been used on five real projects that aren't ours, and has no known way to lose someone's work.
