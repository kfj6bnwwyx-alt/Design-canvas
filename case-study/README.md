# Case study: Canvas

*Why a senior product design leader is building a design tool that runs on the real product.*

> **Draft.** The product facts, dates and measurements below come from this repository as of 1 January 2027 (version 0.4.8), and the reason for starting is in my own words. A few passages are still marked **[confirm]** where only I can say whether they're true.

## The short version

Canvas is a board that sits in front of a running web app. You point it at a dev server, lay the app's pages out as screens at different sizes, change what you see, comment on it, and sketch screens that don't exist yet. An AI coding agent then applies the changes to the source, and the canvas checks that they landed.

It started as an experiment with one question: do I still need Figma?

## Why I started

I wanted to find out whether a design tool could be thinner than the ones I use, and more mine to control.

- **Thinner.** Most of what I do in a design tool is look at screens side by side, adjust them, comment, and sketch the next one. If the screens can be the running product, most of the tool isn't needed.
- **More controllable than pen.dev.** Pencil showed that a local tool an AI agent connects to is a good shape. I wanted that shape, with less in it and every decision my own.
- **Not dependent on someone else's roadmap or pricing.** I can't count on a tool I don't own staying free, or staying aligned with what I want to do. A tool I build can't move away from me.
- **For work, for the same reasons.** I want the same independence on the job as on my own projects.

## The problem underneath

The experiment kept pointing at the same thing: the most expensive part of product design is no longer drawing the interface. It's the distance between the drawing and the thing people use.

Design teams work on pictures of the product. The picture and the product start to disagree the day the first one ships, and from then on a designer has three ways to make a small change:

1. Change the picture and write a ticket. The change waits in a queue behind real features, and "increase the padding" loses to everything.
2. Sit with an engineer. It works, and it costs two people's time for a one-line change.
3. Open the code. Most designers can read a component; few can find the right file in an unfamiliar repo, run it, and trust that they haven't broken something.

So small problems pile up. The spacing that's slightly off, the heading that's one step too large on tablet, the empty state nobody designed. None of them is worth a ticket, and together they are the difference between a product that feels cared for and one that doesn't. A design leader can set the bar, but can't lower the cost of clearing it. **[confirm: add a real example from my own work if there is one]**

## What changed

Two things made a different tool possible.

- **Agents can now make the change.** Given a precise description of what to change and where, a coding agent finds the file and edits it correctly in any framework. The hard part moves from *writing* the change to *describing* it well enough.
- **A designer's description can be exact.** If the tool works on the running app, "this element, at this breakpoint, padding from 12 to 16" isn't a sketch of an intent. It's data.

That's the whole idea: let the designer work directly on the product, capture what they did as structured data, and let the agent do the part that needs to know the codebase.

## Principles, and what each one cost

These are in `CLAUDE.md` and `SPEC.md`; they decided most of the hard calls.

**Work on the real app, in any framework.** The canvas reaches the app through a local proxy and acts on the page itself, so it needs nothing added to the project and no per-framework code. An optional plugin for Vite projects lets each element say which file and line it came from, and nothing depends on it. The cost is that everything has to be worked out from the page as it is, with no help from the framework.

**Speak the design system's language.** If the project uses Tailwind or Bootstrap, a change snaps to that scale and is expressed as a class change (`p-3` to `p-4`), not as raw pixels. If it has design tokens, a change can name the token, and the token itself can be edited. A design tool that writes one-off values into a system erodes the system. The cost is detecting the framework and its scale from outside.

**Never change the app's state.** Everything a designer does on the canvas is a preview that can be thrown away. No source is written until they send it or apply it. This is what makes it safe to hand to someone who doesn't own the code.

**The agent applies; the canvas verifies.** With one exception, the canvas doesn't write source. It sends a payload rich enough for an agent to find the element without a file and line, then checks the page afterwards to confirm the change is really there. Trust comes from the check, not from the agent saying it's done.

The exception is a plain swap of one class for another. With a switch that is off to begin with, a person can apply that kind of edit directly, and only where the canvas finds the one place in the source that it belongs. Anything that needs judgement still goes to the agent.

**A page inside a screen is untrusted.** The app runs on its own origin and talks to the board only through validated messages. A design tool that loads your product, your staging site or a draft an agent wrote has to assume any of them could misbehave.

## What it does today

- An infinite board of live screens: any page, at any device size, side by side.
- Edits scoped to a breakpoint, snapped to the project's scale, sent to the agent and verified after. Everyday controls sit in a small bar beside the selected element.
- Design tokens read from the project, previewed across the board and edited in one place.
- The project's components in a view of their own, with a choice between changing every use of one or only this one, and its Storybook states as screens.
- Claude working from a panel on the board, asking before it changes source. Codex or Devin can take its place.
- Variants of a screen to compare, and options the agent proposes to pick between.
- Comments pinned to elements, shared through git, with the agent able to answer and suggest edits.
- Draft screens for pages that don't exist yet, and documents on the board beside them.
- A read-only published board, as static files, for people who will never run it. Comments on it come back as GitHub issues, and a walkthrough can step a reader from screen to screen.
- Last-seen snapshots, so the board is worth opening when the dev server is down.

What it doesn't do is kept in the open, in `docs/gaps.md`.

## How it's being built

The first commit was 26 October 2026. About ten weeks and 1,650 commits later it is at version 0.4.8, where the list above says. It is a public repository that installs with one command. I'm directing it as a product; the code is written by AI agents working to a spec I own. **[confirm the working arrangement and any collaborators]**

A few practices have mattered more than the rest:

- **The spec is the source of truth.** Decisions go into `SPEC.md` before or with the code, so every agent session starts from the same understanding.
- **Independent review, in rounds.** Work isn't done when its author says so. Separate reviewers, who haven't seen the author's reasoning, try to break it against real frameworks and must reproduce a defect in a browser before reporting it. Fixes go back for review. On the scrolling, focus and screen-height work this ran 29 rounds. Almost every round found something real, including bugs in the previous round's fixes, and the first round with nothing to report was the twenty-ninth.
- **Measure in real conditions.** The first performance numbers came from a headless browser with no graphics card. Measuring in a real Chrome window found a different set of problems and a bug the tests had missed: a pan that stalled when the pointer sat on a sub-pixel seam at a screen's edge.
- **Say what isn't done.** Every limit that's left is written down where users can read it.

Some results from that work, measured on a board of 48 screens:

| | Before | After |
|---|---|---|
| Paints per frame, panning over screens | 35.5 | 0.6 |
| Paints per frame, panning over empty board | 30.8 | 0.1 |
| Idle cost of 24 pages that redraw from script (% of a core) | 62.3 | about 2 |

## What I've learned so far

**[confirm and rewrite in my own words; these are what the project's history suggests]**

- **The designer's job in an AI-built product is the spec and the bar.** The agents are fast and literal. The quality of what comes back tracks the quality of the decision that went in.
- **Verification is a design problem.** "Did it work?" has to be answered by the tool, visibly, or nobody trusts it. That applies to the canvas checking the agent's edits and to how the canvas itself gets built.
- **Small interaction details carry the product.** Whether a scroll pans the board or the page under the pointer took more rounds to get right than any feature. It's also the first thing a person feels.
- **Restraint is a feature.** Keeping source writing to one narrow case, leaving per-framework code out of the canvas and not building hosting yet are the decisions that kept this buildable. Thin was the point from the start.

## What's next

- Multiplayer and a hosted version are planned and deliberately parked (`docs/plan-hosting.md`).
- Direct writes stay limited to plain class swaps. Everything else goes through the agent.
- Support for monorepos is wanted at some point. Today the canvas indexes components in one project folder at a time.
- Using it at work, on a real product and with a real team, is the test the experiment was for.
- Packaging it as a local app that an agent connects to, the way Pencil does, is a possible next shape; today it is a command and a browser tab.
- **[confirm: what would tell me the answer to the Figma question is yes]**

## To fill in

- My role and the teams or products where I ran into this. A sentence or two is enough.
- One concrete story of a small change that cost too much.
- Whether this stays a tool for me and my team, or becomes a product in its own right.
- An honest answer so far to the opening question: what I still open Figma for.
- Screenshots or a short recording of the board. `docs/board/` has a published board of the fixture app that could be linked.
