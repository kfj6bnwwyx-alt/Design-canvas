// The canvas this app starts for a project: the same `canvas` command, as a child process.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/** The port the canvas listens on unless `CANVAS_PORT` says another: the one Claude's connection to it is set up for. */
const DEFAULT_PORT = 4400;
/** How long a canvas may take to answer: it may have a dev server to start first. */
const START_WAIT_MS = 90_000;

export const port = () => Number(process.env.CANVAS_PORT) || DEFAULT_PORT;
export const boardUrl = () => `http://localhost:${port()}/__canvas/`;

const here = path.dirname(fileURLToPath(import.meta.url));

/** The canvas command a built app was built beside (`built.json`, written by `npm run build`), if this is one. */
function builtBeside() {
  try {
    return JSON.parse(fs.readFileSync(path.join(here, 'built.json'), 'utf8')).canvasBin ?? null;
  } catch {
    return null;
  }
}

/** Where the canvas command is: `CANVAS_BIN`, the one a built app was built beside, or this repository's. */
const canvasBin = () => process.env.CANVAS_BIN ?? builtBeside() ?? path.resolve(here, '../bin/canvas.js');

/** Whether something answers on the canvas's port. */
export const listening = () =>
  new Promise((resolve) => {
    const socket = net.connect({ host: '127.0.0.1', port: port(), timeout: 300 });
    const done = (up) => {
      socket.destroy();
      resolve(up);
    };
    socket.once('connect', () => done(true));
    socket.once('timeout', () => done(false));
    socket.once('error', () => done(false));
  });

/** The canvas's own options for what to show: a running app's address, or no app. Empty leaves it to the dev script. */
export function targetOptions(target, noApp) {
  if (noApp) return ['--no-app'];
  const url = target.trim();
  return url ? ['--target', url] : [];
}

/** Start the canvas in `project`. Through a login shell, since an app opened from the Dock has no PATH with node on it. */
export function spawnCanvas(project, options) {
  const args = ['-lc', 'exec node "$@"', 'canvas', canvasBin(), '--project', project, '--port', String(port())];
  return spawn('/bin/zsh', [...args, ...options], { cwd: project, stdio: ['ignore', 'inherit', 'inherit'] });
}

/** Wait for the canvas to answer. Throws if it stopped first, or never did. */
export async function waitUntilUp(child) {
  const began = Date.now();
  while (Date.now() - began < START_WAIT_MS) {
    if (await listening()) return;
    if (child.exitCode !== null) throw new Error(`The canvas stopped before it was ready (code ${child.exitCode}).`);
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error("The canvas didn't answer in time.");
}
