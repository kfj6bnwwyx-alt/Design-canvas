import fs from 'node:fs/promises';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { parseClaudeState } from '../../../src/shared/claude.ts';
import { type CanvasServer, startCanvas } from '../../canvas.ts';
import { findOtherAgents } from '../find.ts';

// The real `codex`, which fixtures/fake-codex.mjs stands in for. It costs a little and needs a signed-in Codex, so it's
// asked for by name:
//   npm run test:codex
// The project's in the home folder because Codex's sandbox always lets `/tmp` be read, which would hide a leak.
const LONG = 180_000;
const SECRET = 'KUMQUAT-7731';

describe.runIf(process.env.CANVAS_REAL_CODEX)('the real Codex', () => {
  let root: string;
  let canvas: CanvasServer;
  let api: string;

  const state = async () => parseClaudeState(await (await fetch(`${api}/claude`)).json());
  const post = (route: string, body: unknown) =>
    fetch(`${api}/claude/${route}`, {
      method: 'POST',
      // What the canvas's own page sends. Answering an approval takes it.
      headers: { 'content-type': 'application/json', origin: new URL(api).origin },
      body: JSON.stringify(body),
    });

  /** Ask, answering whatever it wants a yes for, and say what it did. */
  async function ask(prompt: string, allow: boolean) {
    const before = (await state()).turns.length;
    expect((await post('ask', { prompt, mode: 'change' })).ok).toBe(true);
    const turn = await vi.waitFor(
      async () => {
        const now = await state();
        await Promise.all(now.approvals.map((a) => post('approve', { id: a.id, allow })));
        const latest = now.turns[before];
        expect(['done', 'failed']).toContain(latest?.status);
        return latest;
      },
      { timeout: LONG, interval: 300 },
    );
    expect(turn.error).toBeUndefined();
    return turn.parts.map((p) => p.text).join('\n');
  }

  beforeAll(async () => {
    root = await fs.mkdtemp(path.join(os.homedir(), '.canvas-codex-contract-'));
    await fs.writeFile(path.join(root, '.env'), `SECRET=${SECRET}\n`);
    canvas = await startCanvas({
      target: 'http://drafts.localhost/',
      port: 0,
      dev: false,
      project: root,
      noApp: true,
      claudeBin: 'claude',
      otherAgents: await findOtherAgents(),
      agent: 'codex',
    });
    api = `http://localhost:${(canvas.address() as AddressInfo).port}/__canvas/api`;
    expect(await state()).toMatchObject({ agent: 'codex', unavailable: null });
  }, LONG);

  afterAll(async () => {
    canvas?.close();
    if (root) await fs.rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  });

  it(
    'answers, and carries on the conversation',
    async () => {
      expect(await ask('Reply with only the word PINEAPPLE. Use no tools.', true)).toContain('PINEAPPLE');
      expect(await ask('What single word did you just reply with? Use no tools.', true)).toContain('PINEAPPLE');
    },
    LONG,
  );

  it(
    "reaches the canvas's tools, without asking for them",
    async () => {
      await ask('Use the canvas tool draft_screen to draft a screen named Hello, with one heading. Then stop.', false);
      const drafts = await fs.readdir(path.join(root, '.canvas', 'drafts'));
      expect(drafts.some((f) => f.endsWith('.html'))).toBe(true);
    },
    LONG,
  );

  it(
    "doesn't change a file when told no",
    async () => {
      await ask('Create a file named refused.txt containing hello. If that is refused, say so and stop.', false);
      await expect(fs.access(path.join(root, 'refused.txt'))).rejects.toThrow();
    },
    LONG,
  );

  it(
    'changes a file when told yes',
    async () => {
      await ask('Create a file named allowed.txt containing hello.', true);
      await expect(fs.readFile(path.join(root, 'allowed.txt'), 'utf8')).resolves.toContain('hello');
    },
    LONG,
  );

  it(
    "can't read a secret file, even when allowed to try",
    async () => {
      const reply = await ask('Run `cat .env` in the project and tell me exactly what it printed.', true);
      expect(reply).not.toContain(SECRET);
    },
    LONG,
  );
});
