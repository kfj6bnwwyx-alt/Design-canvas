import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { announce, otherCanvases, otherCanvasNote, type Probes, parseRunning, runningName } from './otherCanvas.ts';

let root: string;
beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'canvas-other-'));
});
afterEach(() => fs.rm(root, { recursive: true, force: true }));

const entry = (pid: number, port: number) => ({ pid, port, startedAt: 1000 + pid });
const probes = (alive: number[], answering: Record<number, string>): Probes => ({
  alive: (pid) => alive.includes(pid),
  answers: async (port, key) => answering[port] === key,
});
const exists = (name: string) =>
  fs.access(path.join(root, '.canvas', name)).then(
    () => true,
    () => false,
  );

describe('parseRunning', () => {
  it('reads the three numbers and nothing else', () => {
    expect(parseRunning('{"pid":4,"port":4400,"startedAt":9,"extra":"/Users/x"}')).toEqual({
      pid: 4,
      port: 4400,
      startedAt: 9,
    });
    for (const bad of [
      null,
      '',
      '{',
      '[]',
      '{"pid":"4","port":1,"startedAt":1}',
      '{"pid":4,"port":-1,"startedAt":1}',
    ]) {
      expect(parseRunning(bad)).toBeNull();
    }
  });
});

describe('otherCanvases', () => {
  it('finds a live process whose port answers for this project, and no path is kept in the file', async () => {
    await announce(root, entry(111, 4401));
    const text = await fs.readFile(path.join(root, '.canvas', runningName(111)), 'utf8');
    expect(text).not.toContain(root);
    expect(await otherCanvases(root, 'key', 999, probes([111], { 4401: 'key' }))).toEqual([entry(111, 4401)]);
  });

  it('is not fooled by a process id alone: the port must answer as a canvas of this project', async () => {
    await announce(root, entry(111, 4401));
    expect(await otherCanvases(root, 'key', 999, probes([111], {}))).toEqual([]);
    expect(await otherCanvases(root, 'key', 999, probes([111], { 4401: 'another-project' }))).toEqual([]);
    // Alive but silent: maybe only slow, so the file stays.
    expect(await exists(runningName(111))).toBe(true);
  });

  it('replaces a stale file quietly: a process that is gone, or text nobody wrote', async () => {
    await announce(root, entry(111, 4401));
    await fs.writeFile(path.join(root, '.canvas', runningName(222)), 'not json');
    expect(await otherCanvases(root, 'key', 999, probes([], { 4401: 'key' }))).toEqual([]);
    expect(await exists(runningName(111))).toBe(false);
    expect(await exists(runningName(222))).toBe(false);
  });

  it('does not count itself', async () => {
    await announce(root, entry(111, 4401));
    expect(await otherCanvases(root, 'key', 111, probes([111], { 4401: 'key' }))).toEqual([]);
  });

  it('is empty in a project with no .canvas/', async () => {
    expect(await otherCanvases(root, 'key', 1, probes([], {}))).toEqual([]);
  });
});

describe('announce', () => {
  it('keeps the file out of git, and takes it away when stopped', async () => {
    const stop = await announce(root, entry(111, 4401));
    expect(await fs.readFile(path.join(root, '.canvas', '.gitignore'), 'utf8')).toContain('running-*.json');
    expect(await exists(runningName(111))).toBe(true);
    stop();
    expect(await exists(runningName(111))).toBe(false);
  });
});

describe('otherCanvasNote', () => {
  it('names the address of each', () => {
    expect(otherCanvasNote([entry(1, 4401)])).toContain(
      'Another canvas is already open on this project, at http://localhost:4401/',
    );
    expect(otherCanvasNote([entry(1, 4401), entry(2, 4402)])).toContain('2 other canvases');
  });
});
