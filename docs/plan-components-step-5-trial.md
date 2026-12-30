# The component sheet: the trial

**Task 1 of [step 5](plan-components-step-5.md), measured on 30 December 2026. Step 5 stops here for the owner's answer: more than half the components showed in both projects tried, but only one of the two is a Vite app.**

## The two projects

- **Project A, an app with a router and data.** React 19, Vite 7, CSS modules, no TypeScript, no Storybook. Its lists are kept in the browser's storage.
- **Project B.** A React component library, in a workspace whose only app is its Storybook (Vite 8). There is no `index.html`, and its own `vite build` fails for want of one.

Both were worked on as copies, with no env files, and the browser was kept from every address but the copy's own server.

**Project B isn't a fair second case.** Its sheet would be its stories, so the canvas would never have a page written there. It was measured since no other React project with Vite was found on this machine, and its number says only that a library's components show with little help. The question the trial was for, whether components that live inside an app show outside it, has one project's answer.

## What showed

One cell for each component the canvas lists, written by hand with example content and the fewest providers. A cell *shows* when it didn't throw and something in it takes up room and isn't hidden.

| | Components | Show | Threw | Empty |
|---|---|---|---|---|
| Project A | 12 | 10 | 0 | 2 |
| Project B | 60 | 58 | 0 | 2 |

**Why the four were empty:**

- **Three draw nothing until something happens, and no prop changes that:** in A, a banner that waits for the browser to go offline and a toast that waits for a function to be called; in B, a link that shows only on keyboard focus.
- **One was cut off:** B's list of options opens below whatever holds it, so it fell outside its cell. Inside a short box of its own it shows, which makes B 59.

In A, three things were needed: a router, and the app's two own providers. In B, only its stylesheet. A few of B's cells show with their pictures missing, since the address of its images wasn't set.

## The build

| | Files built | Hold something of the sheet |
|---|---|---|
| Project A, as it is | 10 | 0 |
| Project A, its config changed to list both pages | 14 | 3 |
| Project B's Storybook | 290 | 0 |

So a config that lists the page does ship it, the app's offline cache included. Not tried: a Tailwind project, where classes in the sheet's script may reach the app's CSS, and a build that type-checks `src` first.

## What the plan doesn't say, and must

1. **The sheet empties the canvas's own list.** A page that shows every component makes each one read as what may be a page, so project A's list went from 12 components to 0. The canvas must leave its sheet's files out when it reads components.
2. **A provider may write to the app's data.** The sheet is at the app's own address, so it shares its storage. Project A's provider fills an empty store and saves it as it starts.
3. **Something drawn over the page needs a tall cell.** `contain: paint` kept a dialog inside its cell, but cut it to a strip 160 px high. A bar fixed to the bottom needs a height too, or it has none, and a popup needs something short to open from.
4. **A component can take the focus** as the sheet opens. Project A's dialog did.
5. **Many of a library's components have props that can't all be read:** 26 of B's 60, and none of A's 12. Each would have to be marked or left out.

## Doing it again

`npx tsx scripts/trySheet.ts <copy> --components <a copy without the sheet>` counts the cells of a sheet written by hand in a copy, then builds the copy and searches the output. Its first run, with no sheet in the copy, fails. Project B's Storybook was built and searched by hand.

## The question for the owner

Which of these?

1. **Go on with all of step 5** on project A's 10 of 12, with the five points above added to the plan.
2. **Name another Vite React app** to try first.
3. **Keep the Storybook part alone.** Then a sheet is offered only where the canvas's target is a Storybook.
