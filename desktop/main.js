// Canvas as a desktop app, on Chrome's engine. The window opens on the start page (in ui/), which asks for a project folder; the app then starts the canvas for it, waits for it to answer, and shows
// its board. Quitting the app stops the canvas it started. A canvas already running on the port is shown as it is,
// and left running.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { app, BrowserWindow, dialog, ipcMain } from 'electron';
import { boardUrl, listening, spawnCanvas, targetOptions, waitUntilUp } from './canvasProcess.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const START_PAGE = path.join(here, 'ui/index.html');

/** The canvas this app started, if it started one. */
let started = null;

const isFolder = (p) => {
  try {
    return fs.statSync(p).isDirectory();
  } catch {
    return false;
  }
};

/** The folder the app was opened with, for the start page to offer: the first argument that is one, after the app's. */
const openedWith = () =>
  process.argv.slice(app.isPackaged ? 1 : 2).find((arg) => !arg.startsWith('-') && isFolder(arg)) ?? null;

async function startCanvas({ project, target, noApp }) {
  if (await listening()) return boardUrl();
  if (!isFolder(project)) throw new Error(`${project} isn't a folder.`);
  const child = spawnCanvas(project, targetOptions(target ?? '', !!noApp));
  try {
    await waitUntilUp(child);
  } catch (why) {
    child.kill('SIGTERM');
    throw why;
  }
  started = child;
  return boardUrl();
}

async function chooseFolder(window) {
  const { canceled, filePaths } = await dialog.showOpenDialog(window, { properties: ['openDirectory'] });
  return canceled ? null : (filePaths[0] ?? null);
}

/** What the start page may ask for. */
const commands = {
  canvas_running: async () => ((await listening()) ? boardUrl() : null),
  opened_with: async () => openedWith(),
  start_canvas: (args) => startCanvas(args),
  choose_folder: (_args, window) => chooseFolder(window),
};

/** Only the start page may ask: the board and the pages in it are the project's, not the app's. */
const fromStartPage = (event) => event.senderFrame?.url.startsWith('file://') === true;

ipcMain.handle('invoke', (event, name, args) => {
  const command = commands[name];
  if (!command || !fromStartPage(event)) throw new Error(`Not allowed: ${name}`);
  return command(args ?? {}, BrowserWindow.fromWebContents(event.sender));
});

function openWindow() {
  const window = new BrowserWindow({
    title: 'Canvas',
    width: 1440,
    height: 900,
    minWidth: 900,
    minHeight: 600,
    backgroundColor: '#141517',
    webPreferences: { preload: path.join(here, 'preload.cjs'), contextIsolation: true, nodeIntegration: false },
  });
  window.loadFile(START_PAGE);
}

app.whenReady().then(openWindow);
app.on('window-all-closed', () => app.quit());
// Ask the canvas to stop as Ctrl-C would, so it stops a dev server it started.
app.on('will-quit', () => started?.kill('SIGTERM'));
