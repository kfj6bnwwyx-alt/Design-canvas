# Canvas as a desktop app

A small [Tauri](https://tauri.app) app around the canvas. It doesn't replace the `canvas` command: it runs it for you
and shows the board in a window of its own.

- The start page asks for a project folder and what to show: the project's own dev server, an app that's already
  running (its address), or no app at all.
- It starts the canvas there, on port 4400, the port Claude's connection to it is set up for, and shows the board once
  it answers.
- Quitting the app stops the canvas it started. A canvas already running on the port is shown as it is, and left
  running.

## Building it

It needs Rust (`rustup`), Node on your login shell's `PATH`, and the canvas itself built (`npm install` at the top of
the repository).

```bash
cd desktop
npx @tauri-apps/cli@2 build --debug
open src-tauri/target/debug/bundle/macos/Canvas.app
```

Leave out `--debug` for a smaller, faster build in `src-tauri/target/release/bundle/macos/`.

To open a project straight away, pass its folder:

```bash
open src-tauri/target/debug/bundle/macos/Canvas.app --args /path/to/project
```

## What it reads from the environment

- `CANVAS_BIN`: the canvas command to run. The default is `bin/canvas.js` of the repository the app was built from, so
  an app built here stops working if the repository moves.
- `CANVAS_PORT`: another port than 4400.

## Limits

- macOS only so far: it starts the canvas through `/bin/zsh -lc`, so that an app opened from the Dock finds `node`.
- Not signed or notarized: an app copied to another Mac is stopped by Gatekeeper.
- The canvas is not inside the app. It is the one in this repository, run with the Node you have installed.
- The icon is a placeholder (`icon-source.png`; `npx @tauri-apps/cli@2 icon icon-source.png` makes the rest).
