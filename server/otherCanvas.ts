// Two canvases on one project share its `board.json`, so each can overwrite the other (docs/gaps.md "Saved board").
// Each canvas leaves a small local file in `.canvas/` while it runs, and one that starts finds the others by them. A
// file is believed only when its process is alive and its port answers the canvas's own API for this same project:
// a process id alone is reused by anything.

import fs from 'node:fs';
import path from 'node:path';
import { CANVAS_FOLDER } from '../src/shared/drafts.ts';
import { isObject } from '../src/shared/guards.ts';
import {
  canvasFile,
  keepLocalFilesOutOfGit,
  listOwnFolder,
  readOwnFile,
  removeOwnFile,
  writeOwnFile,
} from './ownFile.ts';

/** What a running canvas says about itself. No path: the file is shared through folders that may be copied or synced. */
export interface Running {
  pid: number;
  port: number;
  /** When it started, in milliseconds since 1970. */
  startedAt: number;
}

const NAME = /^running-(\d+)\.json$/;
export const runningName = (pid: number): string => `running-${pid}.json`;

const whole = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v > 0;

/** An entry read as untrusted: the three numbers, or nothing. */
export function parseRunning(text: string | null): Running | null {
  if (text === null || text.length > 500) return null;
  try {
    const entry: unknown = JSON.parse(text);
    if (!isObject(entry) || !whole(entry.pid) || !whole(entry.port) || !whole(entry.startedAt)) return null;
    return { pid: entry.pid, port: entry.port, startedAt: entry.startedAt };
  } catch {
    return null;
  }
}

/** What is asked of the machine, so a test can answer for it. */
export interface Probes {
  /** Whether a process with this id is running. */
  alive: (pid: number) => boolean;
  /** Whether this port answers the canvas's own API, for the project with this key. */
  answers: (port: number, key: string) => Promise<boolean>;
}

export const realProbes: Probes = {
  alive(pid) {
    try {
      process.kill(pid, 0);
      return true;
    } catch (err) {
      // Not allowed to signal it: it is there.
      return (err as NodeJS.ErrnoException).code === 'EPERM';
    }
  },
  async answers(port, key) {
    try {
      const res = await fetch(`http://localhost:${port}/__canvas/api/config`, { signal: AbortSignal.timeout(1500) });
      const config: unknown = await res.json();
      return isObject(config) && config.project === key;
    } catch {
      return false;
    }
  },
};

/** Another entry's file, and what it says; null where it says nothing a canvas could have written. */
async function readEntry(root: string, name: string): Promise<Running | null> {
  const text = await readOwnFile(root, canvasFile(root, name), 1000).catch(() => null);
  return parseRunning(text);
}

/**
 * The other canvases running on this project, found by the entries in `.canvas/`. An entry nobody wrote, or of a process
 * that is gone, is stale and is removed quietly; one whose process is alive but whose port doesn't answer as a canvas
 * of this project is left alone, since it may only be slow, and isn't counted.
 */
export async function otherCanvases(root: string, key: string, self: number, probes: Probes = realProbes) {
  const names = (await listOwnFolder(root, path.join(root, CANVAS_FOLDER)).catch(() => [])).filter((n) => NAME.test(n));
  const found: Running[] = [];
  for (const name of names) {
    const entry = await readEntry(root, name);
    if (entry?.pid === self) continue;
    if (!entry || !probes.alive(entry.pid)) await removeOwnFile(root, canvasFile(root, name));
    else if (await probes.answers(entry.port, key)) found.push(entry);
  }
  return found.sort((a, b) => a.startedAt - b.startedAt);
}

/** What to tell the person, in the terminal and on the board. */
export function otherCanvasNote(others: Running[]): string {
  const where = others.map((o) => `http://localhost:${o.port}/`).join(', ');
  const count = others.length === 1 ? 'Another canvas is' : `${others.length} other canvases are`;
  return `${count} already open on this project, at ${where}. They share one board file, so each can overwrite the other's changes: use one.`;
}

/**
 * Write this canvas's entry, and say how to take it away: in one step that needs no waiting, so it can run as the
 * process exits. A project folder that takes no `.canvas/` (a home folder) gets no entry, nor does one whose write fails.
 */
export async function announce(root: string, entry: Running): Promise<() => void> {
  const file = canvasFile(root, runningName(entry.pid));
  try {
    await keepLocalFilesOutOfGit(root);
    await writeOwnFile(root, file, `${JSON.stringify(entry)}\n`);
  } catch {
    return () => {};
  }
  return () => {
    try {
      if (!fs.lstatSync(path.dirname(file)).isSymbolicLink()) fs.rmSync(file, { force: true });
    } catch {
      // gone already
    }
  };
}
