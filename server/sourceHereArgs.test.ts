import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { problemWithSourceHere } from './sourceHereArgs.ts';

let dir: string;
beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'canvas-source-args-'));
});
afterEach(() => fs.rm(dir, { recursive: true, force: true }));

const remote = () => ({
  project: dir,
  noApp: false,
  review: false,
  noClaude: false,
  agent: undefined as 'claude' | 'codex' | 'devin' | undefined,
  target: new URL('https://staging.example.invalid'),
});
const local = () => ({ ...remote(), target: new URL('http://localhost:5173') });

describe('--source-here', () => {
  it('says nothing when it is not used, whatever else is on the line', async () => {
    const all = { ...local(), noApp: true, noClaude: true, agent: 'codex' as const, project: os.homedir() };
    expect(await problemWithSourceHere(false, all)).toBeNull();
  });

  it('goes with a site elsewhere, with or without --review, and with a local address under it', async () => {
    expect(await problemWithSourceHere(true, remote())).toBeNull();
    expect(await problemWithSourceHere(true, { ...remote(), review: true })).toBeNull();
    expect(await problemWithSourceHere(true, { ...local(), review: true })).toBeNull();
    expect(await problemWithSourceHere(true, { ...remote(), agent: 'claude' })).toBeNull();
  });

  it.each([
    ['no app', { noApp: true }, '--no-app'],
    ['an app on this machine', { target: new URL('http://127.0.0.1:5173') }, 'this machine'],
    ['Claude off', { noClaude: true }, '--no-claude'],
    ['Codex', { agent: 'codex' as const }, '--agent codex'],
    ['Devin', { agent: 'devin' as const }, '--agent devin'],
    ['a home folder', { project: os.homedir() }, 'home or root folder'],
    ['the root folder', { project: path.parse(os.tmpdir()).root }, '--project'],
  ])('is an error, in one line, with %s', async (_what, more, says) => {
    const said = await problemWithSourceHere(true, { ...remote(), ...more });
    expect(said).toContain('--source-here');
    expect(said).toContain(says);
    expect(said).not.toContain('\n');
  });
});
