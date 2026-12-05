# Known gaps

What the canvas doesn't do yet, or does with a catch. [SPEC.md](../SPEC.md) stays the source of truth for goals and phases; this is the working list. Remove an entry when it's fixed.

Sizes are rough guesses unless they come from a plan. "Recommended" marks the default order.

## Needs a running app

The biggest limit of the approach, and the cost of showing the real thing rather than a copy.

| Gap | What happens | Way out | Size |
|---|---|---|---|
| A snapshot keeps a page broken by its backend | While the dev server is up, what a page shows is kept, so an app whose API is down (or that shows its own error page) can replace a good snapshot with that. A dev server's error overlay (Vite's, so Astro's and Nuxt's, Next's error dialog, webpack-dev-server's) is never kept (`devOverlays.ts`) | Keep a snapshot only when the page's requests succeeded | 1 day |
| A snapshot is only a picture of the page | With the app down a screen shows its last-seen snapshot (`.canvas/snapshots/`), but nothing on it works: no selecting, editing, comments or links, and Claude's `screenshot_page` still needs the app. A page never shown on this machine has none, and screens of one page at one width share theirs | Select and comment on a snapshot through the read-only inspector (`src/inspector/view.ts`), which would need its scripts served | 2–3 days |
| What a snapshot leaves out | Fonts from anywhere but the app and Google Fonts (a CDN's icon font), another site's stylesheets that don't allow being read (no CORS), a WebGL canvas that doesn't keep its drawing (left out as an empty box: it reads back blank), and the images over its 1.5 MB come back only with the app, as do background images in CSS, anything in a closed shadow root or a frame, and scroll positions inside the page. Fields are empty (checkboxes, radios and selects show their state); the page's scroll is kept. A page of more than 12,000 elements isn't kept, and says so | Inline fonts and CSS images within the budget | Small |
| A snapshot can hold what a page showed | A logged-in page's snapshot is on disk as you saw it, out of git (`snapshots/` in `.canvas/.gitignore`), but in the project folder. Fields are written empty, and attributes and `<meta>` named like a secret keep their name but not their value, as do framework state in attributes (`data-page`), a `<button>`'s value and a `<meta>` address's query, but a token the page shows in its text or in an address it shows (an `<img>`'s signed link) is kept as seen. An image is fetched once per address a page, so one that changes at the same address shows as it first was until the page reloads. None are kept of a deployed site | Leave out what a page marks private | Small |
| Drafts aren't the real thing | A draft (`.canvas/drafts/`, from `draft_screen`, *Add a draft* or `--no-app`) needs no app, but it's a copy: it doesn't use your components, its links to the app's stylesheets need the app running, and it has to be built for real and swapped with `promote_draft`. Edits on it use the project's scale even if the draft doesn't have those classes | Small, per catch | |
| Starting is one script | The canvas starts the project's `dev` or `start` script and nothing else: an API or database the app needs has to be started by hand. A script that comes up on another port of this machine is followed there, but only by what it prints (`Local: http://localhost:5174/`, `Listening on port 3000`): one that says nothing leaves the canvas waiting with its last line, and one on another protocol or on one of the canvas's own ports is named in the notice but not followed. The page check doesn't reach a name under `.localhost`. A script that puts the app in the background itself and ends leaves it running when the canvas stops | A backend command in the project's settings | Small |
| Reviewers need the canvas | `--review` shows a deployed site with nothing of the app running, but each reviewer still runs the canvas on their machine, shares `.canvas/` through git, and needs someone with the repo to apply edits. A published board (`canvas publish`, below) lets people with nothing installed look and comment, but not edit or ask Claude; editing from a link needs the hosted relay and sign-in ([plan-hosting.md](plan-hosting.md)) | 2–3 weeks, after sign-in | |

## Many screens

Every screen is a live page, so a board costs what its pages cost. Measured with `scripts/measureBoard.ts` on 24 Laptop screens, all in view, in a Chrome with no window (which draws without the graphics card, so a real window should cost less), before and after holding animation loops, each pair run one after the other on a machine busy with other work: the low rows move by about a point from run to run, the costly ones by up to 15 points between sessions. Share of one core:

| Pages | Before | After |
|---|---|---|
| Still | 0.8% | 0.6% |
| Looping CSS animations | 0.6% | 1.4% |
| Redrawing from a script every frame | 62.3% (all 24 drawing) | 2.3% (none) |
| The pointer resting on one screen, still pages | 6.9% | 2.1% |
| The same, looping CSS animations | 25.8% | 21.0% |
| The same, redrawing every frame | 61.7% (all 24 drawing) | 46.9% (only that one) |

The pointer on a screen used to keep the inspector's redraw loop going every frame, which kept the browser drawing that screen whatever the page did: about 5 points on a still page. Now the loop runs only while what it draws moves. What's left with one screen in use is the browser drawing the board for that screen's motion: with the inspector's loop taken out, the last row measured the same (57–58% against 58–60%, in an earlier session). One screen redrawing costs nearly what 24 did, so it's the drawing of the whole board on each frame, without the graphics card, rather than each page's own work.

| Gap | What happens | Way out | Size |
|---|---|---|---|
| A moving screen in use is costly in a Chrome with no window | One screen whose page moves, while it's in use, makes the browser draw the whole board on every frame, about a fifth of a core for a CSS loop and nearly half a core for a page redrawing itself in the measurement above. Not checked in a window that uses the graphics card, where drawing is the graphics card's work | Measure in a real window | Unknown |
| Timers aren't held | A page that changes itself from `setInterval` or `setTimeout` (a ticking clock, a carousel) keeps going in every screen. Timers are left alone on purpose: apps fetch data and run their logic on them, so holding them would change what the app does | By design | |
| Only loops are held | Of a page's animation frames, only a loop is held: a chain of frames, each asked for in the one before, that has gone on for a second and 30 frames (`src/inspector/frameHold.ts`). Anything else runs while the screen is held: a one-off frame, the two frames of an enter or leave transition, `await` on a frame in the app's logic, an animation that ends within the second, so the app does what it would. A loop is held again at once after the pointer only brushes past, since its chain goes on. At most 300 frames are kept; past that the oldest runs. When the page changes from outside its loops while held (its document changed from a timer, an event or arriving data, or a chain of frames started outside any frame), its loops run again for two seconds after the last such change (`lateFrames.ts`, `pageChanges.ts`), so a tween on GSAP's ticker, a Lottie or a progress bar started late finishes. That time comes out of a budget (`leeway.ts`: four seconds, refilled by four a minute, opened only with half a second in hand), so a page that changes itself without end, as a clock does, runs its loops under 7% of the time once the first four seconds are spent. Measured on 24 screens that redraw every frame and also tick a clock every second: 9.7% CPU over a minute, against 2.8% for the clock alone and 1.3–1.7% for the loops alone (62.3% with nothing held). The *Paused* mark goes while a window is open, since the loop is moving | By design | |
| Long animations on a shared ticker | A library that runs every animation from one loop (GSAP's ticker, some chart libraries) is one chain, held once it has run a second. An animation it starts while the screen is held runs because starting it changes the page (see above), but only for two seconds after the page last changed from outside the loop, and only while the budget lasts: a tween longer than that, or one started by something that changes nothing in the document (a canvas-only chart fed by a websocket with no DOM change), still stops part-way until the screen is used, as does one started once a page that changes without end has spent the budget. Changes made in a promise callback a loop's frame starts are counted as from outside, so such a loop runs while the budget lasts. The same goes for a one-off frame asked for from inside a held loop's own callback (an event the loop dispatches, a focus it moves): it counts as the loop's next frame and is held with it. And on release, everything kept runs together, inside one callback of a later frame, so a one-off asked for between hold and release runs before the loop's frames rather than in the order asked. | Known limit | |
| Loops that go through a timer | A loop that asks for its next frame from a timer or a promise (`setTimeout(() => requestAnimationFrame(tick))`, or after an `await`) starts a new chain each time, so it's never held. Nor is a worker's own `requestAnimationFrame` (an `OffscreenCanvas` drawn in a worker) | Follow chains through timers and promises | Unknown |
| Frames only in the page itself | A frame inside the page (an embedded player, a chart in an iframe) isn't held. A page can also undo the hold in its own window, which only costs its own frames | | |
| The hold can be noticed | The page's `requestAnimationFrame` and `cancelAnimationFrame` are proxies of the browser's own, with their names, lengths and errors, but `Function.prototype.toString` gives them without their names (`function () { [native code] }`), which a script looking closely, such as bot detection, can tell. Pages from another machine and `--review` get no hold at all, so a deployed site sees the browser's own | Leave it | |
| Some use isn't counted | A screen is in use while the pointer is on it, something in it is selected, focus is in its page, the board has chosen it, or Claude is working on an element in it. Claude working on the whole screen doesn't count, and nor does checking an edit after Claude applies it (`useVerification.ts`): it measures styles, which a held loop doesn't change, but a page that draws only from a held loop (a canvas app) is measured as it was before the edit until someone uses the screen | Count whole-screen work and verification | Small |
| Resizing still changes the board on every move | Moving anything is drawn by a transform and put on the board once, on release (`src/shell/itemDrag.ts`). Dragging a screen's bottom edge or a document card's right edge still changes the board on every move of the pointer, so the whole shell draws again each time (a screen's page has to be laid out at its new height anyway) | Draw the size from the drag, as moving does, and the panel's height field from it too | Small |
| A zoom still lays out the screens' names | Names, tags and lines keep their size on screen through rules written for each zoom (`src/shell/zoomStyle.ts`) rather than a variable every element inherits, so a zoom styles only them. A name is no wider on screen than its screen, which changes with the zoom, so the 48 names are laid out again each frame (about 0.25 ms a frame at 48 screens in headed Chrome); between zooms 0.4 and 0.65 the font's optical size steps too, as it did when names were set at their size in world px. Names are set at 11px and scaled, so they can be a px or two longer or shorter than they were at zooms other than 100% | Clip instead of cutting with an ellipsis, which would change how names look | Leave it |
| Esc doesn't cancel a drag | Letting go puts a dragged thing where it is; there's no way to drop the drag and leave it where it was, other than undo | Esc while dragging ends the drag without moving | Small |
| Every screen stays loaded | No screen is unloaded or swapped for its snapshot, however many there are or how far out the board is zoomed. Snapshots are shown only while the app is down | Show a screen that's at its page's starting state as its last-seen snapshot (`SnapshotView.tsx`), and bring it back live when it's used | 2–3 days |
| A hover box left drawn, with a real mouse | The inspector now also clears its hover box when a `pointerout` says the pointer left the page's window (`src/inspector/leftWindow.ts`), as well as on a `pointerleave` on `document`, which didn't always arrive. The leftover box was only ever seen with automated mouse input, and no flow looks at the box itself, which is drawn in a closed shadow root | Check with a real mouse | Small |

## Drafts and review

| Gap | What happens |
|---|---|
| Promoting on a single-page app | `promote_draft` checks that the app serves the page, but a dev server that answers every path with the app says yes to any path |
| Deleted screens leave their draft | Removing a draft's screen keeps its file in `.canvas/drafts/`, so a later draft of that name replaces it. As the canvas starts, drafts unchanged for 14 days and on no screen of the saved board, nor linked to from a draft that is, move to `.canvas/drafts/.removed/` (`server/draftTidy.ts`); git sees them as moved. Drafts named in comments or a set-aside board stay, and nothing moves for a month after a board was set aside or when the board isn't one the shell reads. It goes by the file's age, not when a screen last showed it, so a draft whose screen was removed today can move if its file is old |
| Review verifies against the deployed site | An edit applied in source shows as failed until the change is deployed, since the canvas re-measures the site it's showing |
| Protected previews | `CANVAS_BYPASS_TOKEN` sends Vercel's bypass header; it's tested against a stand-in server, not a real protected preview. Other logins aren't handled |
| Links in scripts | `--review` keeps a deployed site's `<a href>` links in the canvas; a script navigating to its full URL still leaves it |

## Published board

`canvas publish` and the viewer it copies (SPEC.md phase 8). What it does and how to use it is in the README.

| Gap | What happens | Way out |
|---|---|---|
| Unsent edits are never published | Only the saved board, its comments and drafts are read, so the people looking see the page without what you're trying. There's no option to include them | A flag that publishes the unsent edits as a variant, after saying so |
| No class or token behind a value | The viewer's panel shows each value as the page computed it and lists the element's classes. A published board carries no project scale, so `p-3` or `var(--space-4)` isn't named | Publish the scale with the board, or the class that set each value |
| Comments show late | A comment is a GitHub issue. It shows on the board only after someone runs `canvas issues` and publishes again | Needs a server, so hosting ([plan-hosting.md](plan-hosting.md)) |
| Nothing goes back to GitHub | Replying to a pulled thread, or marking it complete, on the canvas stays on the canvas: the issue isn't commented on or closed, and a closed issue resolves a thread but never the other way | Post replies with `gh`, which the pull already uses |
| Only 1,000 issues, only github.com | `canvas issues` reads the 1,000 most recently updated issues at most (GitHub's limit for one search) and says so when it hits it; older ones aren't read. Only github.com repositories are understood, by the Comment tool and by `canvas issues`; with any other `origin` the board has no repository and Comment is off | Page through them; other hosts are undecided |
| Element pins on a live screen with no script | Only a screen whose page carries the script tag can follow an element, so a pin on an element there isn't placed and the thread says *Not placed on the board*. A comment made on such a screen is pinned to a spot on it instead | Add the tag to the site |
| Pins on a picture that don't land | A pin is placed from where the element was when the picture was taken. An element hidden then, or below the part of the page taken, has nowhere to show one | |
| SVG internals are one element | In a picture an `svg` or `math` element is recorded as one, so the paths in an icon can't be pointed at, which keeps a big icon set from using the map's limits up | Record them when the map has room |
| A page's elements are capped | A picture's file of elements keeps the first 2,000 in document order, or about 2 MB. Past it, the rest of the page can be looked at but not inspected | Keep what's on screen first |
| Pictures are logged out and one-off | They're taken in a separate Chrome with no cookies, so a page behind a login is a picture of the login, and a picture is as old as the last publish, with the time on it. Without Chrome or `playwright-core` they aren't taken, and the screen is not shown | Let the person pass a session; as `screenshot_page` ([above](#claude-on-the-canvas)) |
| A draft has no app to borrow from | A published draft can't load the app's stylesheets or images: they'd be at the board's own address, where they aren't. A draft that links them shows unstyled. Its own scripts are removed, as in the canvas | Copy the files a draft links |
| Pinch on a touch screen | The viewer reads a trackpad's pinch (`⌘`/`Ctrl` and the wheel) and a mouse drag, but there's no touch handling, so two fingers don't zoom and a drag may scroll the page instead of panning the board | Handle touch pointers |
| *Hide from AI* is not hiding | A note or document marked so is kept from Claude, but it's on the published board like any other. The summary says so, but there's no way to leave them out | Leave them out of the publish, or ask |
| Needs the built files | `dist/viewer` has to exist (`npm run build`, which a clone's `npm install` runs). Without `dist/inspector-view.js` nothing on a published board can be inspected, and the output says so. Without `dist/inspector-capture.js` pictures are taken with no list of elements, so they can't be inspected, and the output doesn't say so | |
| `.canvas/issues.json` only grows | It lists every issue ever pulled, so a thread deleted on the canvas stays deleted. Nothing takes an issue off it, so a thread deleted by mistake isn't brought back by pulling again | A way to forget one |
| A new issue may not be listed at once | `canvas issues` lists through GitHub's search (`--search`), which can be a few seconds behind. A comment just left may be missing from a pull and arrive in the next | Run it again |
| A draft with `<plaintext>` | Its markup keeps changing as it's written out, so it can be published as a page saying it couldn't be shown. Seen when markup follows the tag | Leave it out of a draft, or find why the markup changes |
| Your own page's cookies on the board | A live page of the site owner's, framed on the board's own origin, is framed without access to that origin, so it has no cookies, `localStorage`, `sessionStorage` or IndexedDB inside the board, and touching them throws. A page that doesn't catch that breaks there | Undecided |
| A page that redirects can't be inspected | The board hears a screen only from the origin its page was published at, so a live site that redirects to another origin (apex to `www`) can be looked at but not inspected | Publish with the address it ends up at |
| A page in a frame can still pose as an inspector | A page on a screen's own published origin, or anything loaded in a sandboxed frame, can act like an inspector for the one person viewing: pan and zoom their board (no more than a real wheel would), show a made-up selection while Inspect is on, and pre-fill the issue link with an anchor it chose. It can't reach the board's script or storage. The person still reads the issue on GitHub before filing it, and `canvas issues` checks everything it reads back | Undecided |
| Picking in two screens back to back | When elements are picked in two screens faster than the viewer redraws, it goes by the pick it last drew to decide which screen to tell to let go, so the first screen can keep its box drawn (`picked` in `src/viewer/useInspecting.ts`). Not seen in use | Move the decision into the reducer, as `element-gone` was |
| A page that answers with an error isn't pictured | A screen whose page answers 400 or above is published as not shown, saying what it answered, where a picture of the error page would pass for the screen. A page that shows an error with a 200 is still pictured | Nothing planned |

## Documents and outline

Documents (`.canvas/docs/`) and the outline, in the canvas and in a published board (SPEC.md phase 9). What they do is in the README.

| Gap | What happens | Way out |
|---|---|---|
| Two tabs can each place a card | A document Claude creates is announced to every open tab, and each places a card for it, so with two tabs open it can end up with two cards. Nothing removes the extra one | Place it on the server, or have the tabs agree on one |
| Waiting cards are lost on a restart | A document Claude writes while no board is open waits in the server's memory for the next board. A canvas restarted first forgets, and the document is listed under *Not on the board* instead | Keep the queue in `.canvas/` |
| The *too many documents* notice isn't on the page | Past 200 files the canvas lists 200, those with cards first, and says so in the server's log only. A person looking at the board isn't told, and a card for a file past the limit says its file is missing | Say it in the outline |
| A title can show that a name is taken | `write_doc` with a title that matches a document hidden from Claude makes `<name>-2`, so the reply shows that the name is taken | Say nothing of the name, or number past it without saying |
| A slow parse can lose formatting at its end | A document is parsed in parts against a 1.5 s budget (`PARSE_BUDGET` in `src/shared/markdown.ts`): what wasn't reached is shown as plain text under a note saying so. A document built to be slow costs up to about two seconds, and a very large one on a slow device can lose its formatting at the end. Inline parsing can't be interrupted; a cost model bounds it. Bounding can also change how a hostile document draws: markers past the eighth on a line are text, and an over-long paragraph is cut into pieces | A parser run off the main thread |
| A file renamed by hand doesn't move its card | Renaming a file in `.canvas/docs/` in an editor or a shell leaves its card under the old name, which shows *missing* until you place the file again from the outline's *Not on the board* list. Only a rename made through the canvas moves the card If the card hid the document from AI, the file under its new name has no card and is visible to Claude again until someone places its card and hides it again. | Notice a rename on disk |
| Un-hiding right after another tab saved is undone once | A tab that hasn't seen another tab's save is out of date, so the server keeps *Hide from AI* on what it had hidden, for notes and documents, and tells the tab. An un-hide made in that moment comes back hidden; doing it again works. A hidden card put back this way loses the lines that were attached to it | Tabs hearing each other's saves | Small |
| 200 documents, and 200 cards | `.canvas/docs/` takes at most 200 documents through the canvas (`create` refuses past that), and no card is placed once the board has 200 document cards | |
| Images from the project don't show | Only an absolute `http` or `https` image is kept. A relative path (`./shot.png`) is shown as its alt text, since no route serves the project's files to a document (`safeImageSrc` in `src/shared/markdown.ts`) | A route for files under the project, with the same checks as the others |
| Footnotes | A footnote's marker shows as `[1]` and its definition is dropped, so the note is never shown | Draw them at the foot of the document |
| Kept blocks are edited as text | A kept block is always a whole top-level block: `Backspace` at its start doesn't pull it into a list or quote before it. Typed into, it's Markdown: blank lines typed in it make it several blocks the next time it's opened, a fence or raw HTML left open is closed when a block follows it, and a definition typed in it defines (a reference elsewhere becomes a link). In the formatted editor, a top-level block holding anything it can't show (raw HTML, a footnote or its definition, a reference link or definition, a link or image with a title, a `javascript:` link, a relative image, code with more than a language after its fence, a list mixing tasks and items) is a *Kept as written* block, edited as its Markdown, whole: a long list with one raw tag in it is all text | Keep only the part it can't show as text, inline |
| Some formatting can't be written | A changed block is written only in a way that reads back as itself, and is checked (by parsing it again) at every change. Where emphasis can't close (bold ending in punctuation or code with a letter straight after it: `**Note:**text`), the punctuation at its ends is left out of it (`**Note**:text`); the editor takes the emphasis off that punctuation too. Where even that fails (`x**a`c`**y`, code with `\|` in a table cell), marks are taken off until the block reads back, which plain text always does: the likeliest at fault first (emphasis on code, then those nearest where it first reads wrong), one at a time and then by halving, so a fault in one place never takes the formatting off a whole paragraph; and should a changed block still not read back, or not stay apart from the block before it, the last resort writes it as plain text, one paragraph of its words with a line break where each line ended, which always reads back (200,000 random texts over every ASCII punctuation mark, addresses, line breaks, tabs, CJK, emoji, combining marks and invisible spaces, in `plainText.test.ts` and `npm run test:plain`; a line's leading spaces and tabs, a code line's indent among them, are dropped, since four spaces would make code), and the editor shows that paragraph and says so (seeded editing sessions in the real editor never reach it; each time it fires is a bug to mend); the editor takes them off as well, so what's shown is what's saved, and a notice names the formatting. Measured on 20,000 ordinary paragraphs: all saved, exactly as then shown, about 2% with some formatting taken off, mostly emphasis off a colon or stop | HTML in the file for what Markdown can't say |
| Unclosed blocks are closed when something follows | A fence or raw HTML (`<pre>`, `<!--`, `<?`, `<![CDATA[`, `<!X`) that runs to the end of the file because nothing closes it gets its closing line when a block is typed or moved after it, since otherwise everything after it would become part of it. Raw HTML is shown as text, so the closing tag shows | |
| Blocks that would join are rewritten | When deleting or moving blocks makes two lists with the same marker, or a list and indented code, neighbours, one of them is written afresh (another marker, fenced code). When neither can be (both kept as written), a line `<!-- -->` goes between them, which the reader shows as nothing (any other HTML comment still shows as text). In the editor that line is space between the blocks, not a block of its own, and it goes when the two are no longer neighbours or one of them changed and they no longer need it. A block kept as written that read as it did only after the block it followed (`3. three` and `===` after indented code is a heading) reads as its text does alone once it's moved | |
| A large changed block is checked at every key | A changed block is parsed again to check it at each change; others are remembered. In a list of 2,000 items, a table of 1,500 rows or one 190,000-character paragraph that costs about 100 ms a key | Check after a pause, or item by item |
| Small normalising in rewritten blocks | A changed block is written one way: `-` bullets, `1.` numbers, ATX headings, fenced code, tight lists, a short table row padded to the head's width, reference links can't be made in it. A soft line break stays a line break in the file and shows as one while writing, though it reads as a space. What Markdown can't keep is dropped: spaces at a line's start or end (a table cell, head cells too, of only spaces is saved empty), a line break at a paragraph's start or end, blank lines inside a paragraph, a line break in a heading or a table cell (a space). A code block's language can't have a space. Characters Markdown can't keep or show (NUL, the other control characters but tab and line end, a byte-order mark) are taken out of text as it comes into the editor, pasted, dropped or typed, and a form feed, a vertical tab or a line or paragraph separator (U+2028, U+2029) becomes a space; a file that has them opens with them out of sight, and its blocks nobody changes are written back byte for byte. A byte-order mark the file starts with stays at its start. What `Enter` leaves empty inside a quote or a list (an empty paragraph, an empty item or task) is written as nothing until it has text. A table cell holding several lines (pasted, say) is made one line, its lines joined by a space, on screen too, and a notice says so. A list written afresh is tight unless an item holds several blocks; one rewritten only to change its marker (to keep it apart from a list beside it) keeps its blank lines, though not the characters the editor took out of it on opening (a control character, a byte-order mark). An item's nested list follows its first line straight on only when it could start there (a bullet, or numbers from 1), else after a blank line | |
| Tables in the formatted editor | Cells can be edited; `Enter` moves to the cell below, adding a row after the last, and `⇧Enter` does nothing, as a cell can't hold a line break; `Tab` adds a row at the end; there's no way to add a column, delete one, or align one, except in *Source*. A pasted table is made one Markdown can hold as it's pasted: a merged cell becomes a cell with empty ones beside or below it, the first row the head, and each column aligned as its head is | Table controls |
| A text over the editor's limits opens in *Source* | A document the parser can't read as written in time, or with more than `MAX_NODES` parts, is edited as Markdown, with a note saying so | A parser off the main thread |
| Windows line endings open in *Source* | A document with a carriage return (CR LF line endings) always opens in *Source*, with a note saying it's because of its line endings, which are kept as they are. The formatted editor would have to write every changed block with them | Read and write CR LF in the editor |
| An address typed in text becomes a link | Text like `https://example.com` typed without a link is written as a link to itself (`<https://example.com>`, `www.` ones as `[www.…](http://www.…)`), since GitHub-flavoured Markdown reads a bare address as a link however it's escaped, and takes in the escapes after it. It shows as a link next time it's opened. An email address, and `www.` with nothing after it, stay text: GitHub-flavoured Markdown links them (an email to `mailto:`), but the canvas shows them as their text and writes them as typed, never as a link; on GitHub an email still shows as a mail link. `www.` followed by no name (`www.~`, `www._`) is text too. An email whose name starts `www.` (`www.-@e.f`) is an email | Make it a link as it's typed |
| No links within a document | Headings have no ids, so `[a heading](#steps)` goes nowhere, and a table of contents can't link | Give headings ids |
| A rename can't be undone | The file's new name isn't a step in undo; every earlier step is rewritten to follow it, so undo never points a card at a name that's gone. Nothing goes back to the old name | |
| A rename can be lost as the tab closes | Closing a document starts the rename with a plain request, and a page that's going away may not finish it (the text is written with `keepalive`; the rename isn't). The file then keeps its old name | Send it with `keepalive`, or rename on the server when the title is saved |
| A card can say *missing* during a rename | The server announces the new file name before the answer to the rename arrives, so for a moment the card, or the open document, finds no file under the old name. The reader keeps writing through it | Move the card first, or hold the announcement |
| Claude can't rename a document | `write_doc` writes to a slug or makes a new file from a title; there's no rename. Writing to a new slug leaves the old file | A `rename_doc` tool |
| Comments aren't on a document | A comment can't be attached to a document or its text. With the Comment tool in a published board a click on a card comments on that spot of the board | Anchors inside a document |
| Nothing to write in a published board | Documents are read-only there. A new document, or a change, needs the canvas and a publish | Needs a server, so hosting ([plan-hosting.md](plan-hosting.md)) |
| The outline has no shortcut | It opens from its toolbar button, or the viewer's bar, only | A key |
| The outline covers the first screen | It floats over the board's left edge, so with it open the leftmost screen is partly under it until something is picked, which flies the board clear of it | Shift the board when it opens |
| Other frontmatter is published | A published document is the whole file, so keys other than `title` and `about` go out with it. The summary now says so, but the keys still go out | Publish only the keys that are read |
| *Hide from AI* on a document is published | As for notes ([above](#published-board)): the mark keeps a document from Claude, not from a published board | Leave them out of the publish, or ask |
| A file that isn't UTF-8 is guessed at | A file is read as UTF-8, and one with the replacement character whose size doesn't match the text's is taken as another encoding and refused. A file that really holds that character, in a size that happens to match, can't be told from one that doesn't | Detect the encoding properly |
| Limits | 200,000 characters a document, 200 documents, 2 MB of documents in a published board. A longer or later one is left out, with the reason in the summary | |

## Claude from the board

| Gap | What happens |
|---|---|
| One conversation, one request at a time | Later requests wait in line, so two screens can't be worked on at once |
| Runs alongside a connected session | *Send to Claude* and `@Claude` start a run here even if another Claude Code session is connected over MCP, and both may pick up the same edits |
| Allow is per action | There's no "always allow" for a run, so a big change means many clicks |
| Options for an app page need rebuilding | A winning draft is a copy of the page, not your components, so Claude has to build it for real; a style variant doesn't |
| Removed options keep their files | They stay in `.canvas/drafts/` so undo can bring them back, until a later draft of that name replaces them |
| Drafts have no behaviour | None of a draft's scripts run, so it shows a look, not how something works. A script could send its frame elsewhere with data in the address, and no policy stops that |
| A link in a draft | Someone clicking a link in a draft goes where it says, with whatever's in the address. It takes a click, and the page says where in the status bar |
| Your own Claude settings aren't used | A run reads no settings files, so your own `permissions.deny`, MCP servers and hooks don't apply, and CLAUDE.md is read as a file rather than loaded. A cloned project's settings could otherwise run a command outside the sandbox or send Claude's traffic elsewhere |
| Secrets in the environment by name only | Variables are dropped by name (`server/claude/command.ts`), so one called `MY_CONFIG` holding a key reaches a run. Claude Code's own credentials are kept from a run's commands (`CLAUDE_CODE_SUBPROCESS_ENV_SCRUB`) |
| The login in the Keychain | On a Mac, Claude Code's sandbox doesn't stop a command finding its sign-in entry in the Keychain. Reading the token itself hasn't been tried. A command waits for Allow first, so read one that mentions `security` before allowing it |
| An address can carry something | A run can't load a page with a query or hash, and what a draft loads from the app goes without its query. A path still gets through, so what a run read can reach the app's log, or anything on the page that reports its address |
| What a page leaves behind | The app's origin is its port, so a page's storage and cookies stay for the next project on that port. Service workers are refused for that reason, so an app that needs one won't have it here, and one registered through an older canvas stays until it's removed in the browser |
| Cookies of a site off this machine | In `--review`, or with any target not on this machine, the site's cookies stay on the canvas's server, shared by everyone using that canvas, and a page's script can't read or set them. A site that needs `document.cookie`, as some CSRF schemes do, won't work. Local cookies and remembered Basic sign-ins don't go to it. Outside `--review` a bearer token from the page's own script does |
| Very large files | A file of the canvas's over 32 MB, or a draft over 8 MB, isn't read: the board and conversation are set aside with a notice, edits start empty, comments show as unreadable, and a draft shows a page saying so. The project's CSS and config over 32 MB are passed over. A folder holding very many files is still walked |
| HMR in safe mode | Only Vite's at `/` gets through by protocol, since a page can ask for any protocol. A custom `server.hmr.path` or `base` means reloading by hand |
| Remote targets | Claude doesn't run unless the target is on this machine, including a staging site you're working on locally |
| Secrets by name only | `SECRET_FILES` knows the usual names. A key in `config/prod.json` or a source file is readable like any other file. `.env.example` is refused too |
| No sandbox everywhere | On Windows, and Linux without bubblewrap and socat, a run has no sandbox, so `grep -r` can read a `.env` without asking. The panel says so (`whyNoSandbox`), and only the Read rules are left |
| Pages can forge the inspector's messages | A page shares its realm with the inspector, so a hostile page can send what it sends, such as a false selection, or its own view of the page. Shortcuts that save need a key or click in a screen in the last few seconds, and aren't taken within that time of the shell's own, nor faster than twice a second. So a page can still act just after a click in its own screen: delete what's selected or add a draft, all of it undoable. It can't reach beyond its own origin, and only the drafts' origin, where no page script runs, can change a draft. A private channel the page can't reach would close this |
| Local processes count as trusted | The canvas has no sign-in. Only a request sending the canvas's own `Origin` can answer an approval, but a local process can send that header too. `npm run test:claude` checks that a run's own command can't reach this machine's servers without someone saying yes to the network |
| Starting the app | *Run* runs the project's own script outside any sandbox, without the tokens in your shell. The notice shows what it runs and its `pre` and `post` steps, but not another script it calls, but a package manager's own config (which the notice names when it finds one) in the project can change how |
| Earlier runs' leftovers | A dev server left by a finished run outlives the canvas. It's kept deliberately, since a process group id can't safely be signalled long after its leader has gone |
| Secrets in `.git/config` | A token in a remote's URL stays readable, since git can't run without that file |
| An element that's gone doesn't shimmer | If a run's element isn't in a screen, say the page navigated, that screen shows nothing until it's back. The status line and marker still show the work |
| Sandboxed commands can fail | A command the sandbox blocks can't ask to run outside it. Running it yourself is the way out |
| Tokens | Runs use your Claude plan like any other Claude Code session, and exploring draws several whole pages |

## Undo

| Gap | What happens |
|---|---|
| Not everything undoes | Comments, sending edits to Claude and what Claude changed in source aren't steps. Undoing an edit already sent leaves it with Claude until it's withdrawn |
| Only this tab, this session | History is gone after a reload |
| Claude's changes count | A screen Claude adds is a step like yours. A draft Claude redrew since your text change keeps Claude's version when you undo |
| Text only | Double-clicking changes text in a draft. Images, layout and new elements go through Claude, and app screens can't be changed this way because their text comes from source |

## Single-page apps

| Gap | What happens | Way out |
|---|---|---|
| States with no URL | A modal or wizard step reached by clicking in Interact is lost when the screen reloads, and verification reloads screens | Give the state a route or query parameter in the app; or snapshots, above |
| Hash routes count as one page | `samePage` ignores everything after `#`, so `#/orders` and `#/settings` share previews, edits and variants, and Claude's variant and suggested-edit lookups treat them as one | Compare the hash when the app routes by it. Path routes aren't affected |
| Deep links need a fallback | A plain static server returns a 404 for `/orders` | The app's server has to return the app; dev servers usually do |

## Projects without a `package.json`

| Gap | What happens |
|---|---|
| Nothing is detected | Framework is `unknown` and CSS is `none`, so edits are plain CSS values with no scale snapping |
| No project context | Tokens, breakpoints and components stay empty. Claude's context says "No project folder found", though the board, comments and edits are saved in that folder |
| Saving depends on where you start it | With no `--project`, `.canvas/` goes in the current folder at the first change, even if that's your home folder |

Generated output (a build folder or a static mirror) has a related catch: Claude's changes land in the generated files, and the next build overwrites them. The canvas can't tell that a folder is generated.

## Saved board

| Gap | What happens |
|---|---|
| Two tabs | The last save wins, with no merge and no warning |
| Outside changes | A `git pull` or an edit to `board.json` shows only after a reload. Comments reload live; the board doesn't |
| Two canvases on one project | They share `board.json`, so each can overwrite the other |
| Newer files | A board from a newer canvas that this one can't read opens as the default, and the next change overwrites the file. One that isn't JSON at all is kept as `board.json.unreadable` |
| A held board can open in another project | The copy the browser keeps when a save hasn't reached the server is stored under the app's address (`canvas:board:<address>`, `storageKey` in `src/shell/boardStore.ts`), and `heldBoardWins` takes it when the project has no `board.json` yet. A second project started on the same port against the same address can open the first project's held board |
| Merge conflicts | `board.json` is plain JSON with no merge help when shared through git |
| Waiting threads after a restart | Who asked Claude about a thread is held in memory, since the file can come with a clone. After a restart a thread isn't waiting until someone asks again, and a teammate's doesn't show as asked |
| Older boards | One saved in a browser moves over only if that browser opens the canvas while the project has no board. Otherwise the project's wins, and the old one is dropped at that browser's next save |
| Stamp in the file | The server's `savedAt` changes on every save, so `board.json` always shows a change in git |
| Still per browser | Unsent edits and show/hide settings stay in browser storage |

## Board and layout

| Gap | What happens | Size |
|---|---|---|
| Tidy up is one row | *Tidy up* makes a single row, so many screens get very wide. `arrange_screens` makes a grid, but only Claude can call it | Small |
| Adding pages only finds links | *Add pages* offers what the loaded screens link to, in this browser session. A page nothing links to still needs `F` and its path, or Claude. It can't tell a link that 404s until the screen shows it | Small |
| A scroll that leaves its screen | A scroll that began in a chosen screen holds the board still if the pointer drifts off mid-gesture, for as long as the screen kept the wheel (180 ms after its last), then the board pans; the rest of the gesture doesn't go on scrolling the page. A gesture that began on the board can't be held | Forward the rest of the gesture to the screen to scroll |
| A page's passive wheel listener still hears the board's pan | Over a chosen screen where nothing scrolls, the page's own handlers get the wheel first. One that listens passively can't say it used it, so it reacts (a map zooms) and the board pans too. Over a screen not chosen, the page never hears the wheel | Inherent |
| Tab into a screen doesn't choose it | In Interact a screen is chosen by a click into its page. Moving focus into it with Tab isn't a press, so the wheel still pans over it until it's clicked or selected | Small |
| A screen with no inspector takes no pointer | Until a screen's inspector answers (loading, the app down, a response that isn't a page, or a page that navigated itself to one: each load waits 1.5 s for it, `src/shell/frameHearing.ts`), the board takes its wheel and clicks, so a page whose inspector can't start can't be used in Interact | Undecided |
| Comment doesn't choose a screen by clicking in it | In Comment mode a click in a page drops a comment and selects nothing, so to scroll a page there select its screen by its name first | Small |
| A page with the pointer on it can pan and zoom the board | Which way a wheel goes inside a screen is decided by the inspector, in the page's own realm, so a page's script can make up wheels for the board. While the pointer rests on its screen, with nobody touching the wheel, a page can pan and zoom the board by posting them, up to what a real wheel could do (8,000 px in 100 ms, `src/shared/wheelBudget.ts`). It can also keep a wheel from the board, make up a selection that makes its screen chosen, say it was pressed (which chooses it in Interact), that `Esc` was pressed in it (which lets go of it, only when it's the screen with focus) or that it kept a wheel (which holds the board's wheel for a moment after, never in a gesture that began on the board). The board takes none of this while its own evidence has the pointer elsewhere (`pointerOnScreen` in `src/shell/boardWheel.ts`), so it can't be closed fully: the pointer resting on a page is the same to the board whether the person is wheeling or not | Inherent |
| Zoom floor | The minimum zoom is 10%, which can't fit a long row; labels keep their size, so long ones overlap | Small |
| A first click into a page's own frame only chooses | In Interact a frame inside a page (a map, a video) takes no pointer until its screen is chosen, so the click that chooses the screen doesn't reach the frame; a second click does. A frame inside a shadow root isn't held back this way, and catches the wheel as before | Small |
| `Esc` that closes a page's own menu also lets go | In Interact, `Esc` pressed in a page lets go of its screen unless it was typed into a field, a dialog, modal (`aria-modal`) or popover is open, or the page's handler kept it (`preventDefault`). A menu of the page's own that closes on `Esc` without keeping it closes and lets go too | Small |
| The published viewer guesses when the pointer goes into a draft | A draft runs in a process of its own, so the viewer hears no pointer over it. It takes the pointer to be on a draft whose edge is within 32 px of where it last saw it, until it sees it elsewhere. A pointer that jumps further into a draft in one move isn't known to be on it (its wheel does nothing until it moves again), and a draft can pan the board from within that reach (`src/viewer/viewerWheel.ts`) | Small |
| The edge of a screen is the board's | Chrome gives a wheel at a screen's fractional edge to nobody, which stalled a pan under a still pointer. A ring 2 px either side of every screen's edge (`.device::before` in `src/shell/Stage.css`) takes the pointer there, so a click or hover in the page's outermost 2 px goes to the board | By design |
| Pages that can't fit | A page that sizes itself to the window from script, or has its own scroll area, stays at the device height and scrolls once its screen is chosen (selected, or clicked into in Interact); until then the wheel pans the board over it. Window units in another origin's stylesheet, and `height` media queries, still see the real frame. A page that changes height only through an element taller than its `body` isn't noticed until the next load | By design for now |
| Fitted heights per browser | Measured heights are kept in browser storage, so a new browser measures again and Claude doesn't see them | Small |
| 50 screens at most | Larger apps have to choose what goes on a board | By design for now |
| No drawing a screen | People add a screen on a page that exists, or ask Claude to build one. Drawing a new one on the canvas is undecided, and adding elements is a non-goal | Undecided |
| Documents aren't duplicated | ⌘D and the right-click menu duplicate screens and notes only. A board shows each document once, so a copy would have to be a new file with its own name and history, which is the document's business rather than the board's | Undecided |
| The right-click menu has no Paste | The board has no clipboard of its own, so there's nothing to paste; the empty board's menu only adds and fits | With copy and paste |
| Sets of sizes don't survive a rearrange | *Tidy up* and Claude's `arrange_screens` place each screen on its own, so a set's row can be split up (it still drags as one). Claude doesn't see sets | Small |
| Copy name and Ask Claude need the controls | With the interface hidden (`⌘\`) the menu greys them out, since both work through the panel and the ask box | Small |
| A page can open its screen's menu | A screen's page can post the right-click message too. The canvas takes it only while its own pointer events (and the browser's hover) have the pointer on that screen's iframe, never in Interact, at most once a second, never while a field of the canvas has focus, clamped to the screen and the window. What the page can do: show the menu under the pointer, choosing where on the screen it opens, and so put a row where the pointer rests. What it can't: give it focus or keys (only the person's click after 300 ms does; a click that doesn't count leaves focus in the page), make its screen the selection the board's keys act on (only taking the menu up does), have a click count in the first 300 ms, or have a click on a dangerous row (Delete, Discard variant, Remove card) count until the pointer has come in from outside the menu, the person has clicked elsewhere in it, or their pointer has travelled 24 px over it; clicks from a resting pointer never count, however many, and only show *Move the pointer, then click*. The residual: a page that asks the person to move their pointer about and then click where it says can still get a dangerous row clicked, as it can get any click it asks for; undo takes Delete back, and *Discard variant* back except the withdrawal from Claude. So a person who clicks where the page asks, after 300 ms, can still choose a harmless row there (Duplicate, Reload, Screen size, Ready for dev, Copy name, Detach from its sizes), each of which undo takes back | By design for now |
| A page's menu can sit over the board | Until the person clicks it, a menu a page opened stays up while keys go elsewhere; a click elsewhere, a scroll, a zoom or Esc in the canvas closes it, but Esc pressed while the page has focus goes to the page | Undecided |
| A screen's menu, not an element's | Right-clicking inside a page selects the screen and opens its menu, not one for the element under the pointer | Undecided |

## Claude on the canvas

| Gap | What happens | Way out | Size |
|---|---|---|---|
| Status depends on Claude | The status line and marker show what Claude reports. Between tool calls, and if it skips `set_status`, nothing moves, and it fades after a minute | Instructions ask it to; nothing can force it | |
| Marker is per screen | It sits on the screen showing the page, not on the element, and only moves between tool calls | Resolve an element the way comment pins do | 1–2 days |
| Screenshots are logged out | `screenshot_page` runs a separate browser with no cookies, so a page behind a login shows the login, and previews waiting in the canvas aren't in it | Let the user pass a session, or capture from the open screen | Unknown |
| Screenshots need Chrome | They use Google Chrome through the optional `playwright-core`; without them the tool says so | | |
| No screenshots in edit context | Claude has to ask for a page; edits don't carry a picture of the element | Attach one when an edit is sent | Small |
| Ready for dev is advisory | The flag and the instruction to treat a screen as settled don't stop Claude changing it, and nothing records who set it or when | Add to the activity log | Small |
| Edits Claude never reports on | An edit it skips stays pending, with no timeout or warning | Flag edits waiting too long | Small |
| Rejected versions | Claude sees only the chosen variant | Send the rest as context | Small |

## Going online

Parked in [plan-hosting.md](plan-hosting.md), which has the estimates. SPEC.md and CLAUDE.md list hosting as out of scope, so they change first.

| Gap | What's missing | |
|---|---|---|
| Demand is untested | Share a board through a tunnel, under a day, before building anything. Not started: it exposes the machine, and the canvas has no sign-in | Recommended first |
| No sign-in | The canvas and its MCP endpoint trust anything on `localhost`. Online needs accounts and per-person agent access | Needed for all below |
| No browser-only use | Review mode (2–3 weeks), live sessions through a relay (2–2.5 weeks) and multiplayer (3–4 weeks) are unbuilt | Review mode is the recommended start |

An embedded local database isn't a gap: it would store what `.canvas/` already stores, and lose sharing through git. Revisit it with multiplayer.

## Scales and verification

| Gap | What happens | Way out |
|---|---|---|
| Tailwind 4's `--radius-*` | Theme radii aren't read: detection (`parseThemeCss`) doesn't pass them to the scale, so a custom radius comes out arbitrary and flagged, and arrows step through the default names | Add `radius` to `TailwindTheme`, as `text` is |
| Custom colour names | `bg-primary` is recognised by excluding Tailwind's own non-colour families, since the scale doesn't have the project's palette. A plugin's `bg-noise` reads as a colour; a colour named `left-panel` doesn't | Pass the theme's `--color-*` to the scale and look names up |
| Bootstrap's colours and radii | `text-primary`, `bg-primary` and `rounded-3` aren't seen as what sets the property, so `from` is the computed value and the old class may stay. Colours and radii go as raw CSS | Add them to the table, with the default theme's values |
| Values under `!important` | A percent or unitless line height can't be worked out on a property an `!important` rule holds, so the edit fails saying so, even if it landed. Lengths and colours are fine | Resolve percents by hand against the parent |
| Older browsers and `display` | Animating `display` needs a recent browser. Without it a keyword reads as written, so `inline` on a flex child, which computes to `block`, fails | |
| `rounded-full` in its field | Reads as the huge length the browser reports (33554400) | Show the class's name |
| Picking over alpha | The colour well has no alpha, so picking a colour makes it opaque | An alpha control |

## From earlier phases

- Custom Tailwind 3 config values aren't read, and there's no detection from class patterns (phase 2).
- The canvas chrome doesn't follow the app's theme (phase 3).
- No `file:line` source mapping (phase 4), and no direct class swaps without the LLM (phase 5).
- Design tokens are planned, not built (phase 6).
- The hard cases in SPEC.md still stand: `text-*` line heights, runtime classes, one component in many places, and Shadow DOM.

## Other agents

- `@Claude` goes to whichever agent is chosen, and the activity log's verbs still say "asked Claude about a thread".
- Comments written by an agent over MCP are signed with the name of the one running. With none running they say Claude, which is what connects from outside.
- Devin can read `.env` and the like. The canvas can't tell it not to except by writing to its config files, which it shouldn't.
- Codex's commands have no network, even after a yes, so `npm install` from a run fails.
- A project under `/tmp` gets no secret-file protection from Codex's sandbox, which keeps `/tmp` readable.

## Flaky tests

- `e2e/undo.spec.ts:95` (an undo of draft text that can't be written) fails about 1 run in 20, and did before the Codex and Devin work. `e2e/edits.spec.ts:72` failed once in a full run and passed 5 of 5 alone.

## Small bugs

- A click within milliseconds of pressing `C` is treated as a selection, because the mode message hasn't reached the screen yet. A script hit this; a person is unlikely to.

## Not tried yet

- A real Devin. It isn't installed on the machine this was written on, so its run has only met `fixtures/fake-devin.mjs`, written from the Agent Client Protocol's schema. How it names canvas tools, and whether it trusts a folder under ACP without asking, are guesses until it does.
- Claude Code itself connected over MCP, building a screen and posting its status. The tools have been called directly, in tests and scripts, in the same protocol.
- `add_screen` on a single-page app. Such an app answers every path, so the check for a missing page passes and only `screenshot_page` shows the page isn't there.
- A real single-page app with client-side routes. The fixtures are one small React app and two static pages, and what's written here about routes comes from reading the code.
- Vue, Angular or Bootstrap projects in the browser. Detection has unit tests only.
