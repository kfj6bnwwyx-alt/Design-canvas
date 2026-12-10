# Canvas as a desktop app

A small [Electron](https://www.electronjs.org) app around the canvas. It doesn't replace the `canvas` command: it runs
it for you and shows the board in a window of its own.

It is on Chrome's engine on purpose. On the system's own (Safari's, which the first version used through Tauri), zooming
a board of six live screens ran at 25 to 37 frames a second; here it holds close to 60.

- The start page asks for a project folder and what to show: the project's own dev server, an app that's already
  running (its address), or no app at all.
- It starts the canvas there, on port 4400, the port Claude's connection to it is set up for, and shows the board once
  it answers.
- Quitting the app stops the canvas it started. A canvas already running on the port is shown as it is, and left
  running.

## Running and building it

It needs Node on your login shell's `PATH`, and the canvas itself built (`npm install` at the top of the repository).

```bash
cd desktop
npm install
npm start
```

`npm run build` makes `out/Canvas-darwin-arm64/Canvas.app` (the folder is named for your Mac's processor), which you
can keep in the Dock:

```bash
npm run build
open out/Canvas-darwin-arm64/Canvas.app
```

To open a project straight away, pass its folder:

```bash
open out/Canvas-darwin-arm64/Canvas.app --args /path/to/project
```

## What it reads from the environment

- `CANVAS_BIN`: the canvas command to run. The default is `bin/canvas.js` of the repository the app was built from, so
  a built app stops working if the repository moves.
- `CANVAS_PORT`: another port than 4400.

## Limits

- macOS only so far: it starts the canvas through `/bin/zsh -lc`, so that an app opened from the Dock finds `node`.
- Not signed or notarized: an app copied to another Mac is stopped by Gatekeeper.
- The canvas is not inside the app. It is the one in this repository, run with the Node you have installed.
- The app is large, about 250 MB, since it carries its own browser.
- The icon is a placeholder (`icon-source.png`, made into `icons/icon.icns`).
