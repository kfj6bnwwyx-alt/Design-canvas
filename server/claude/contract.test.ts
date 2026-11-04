import fs from 'node:fs/promises';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { ClaudeState, Turn } from '../../src/shared/claude.ts';
import { type CanvasServer, startCanvas } from '../canvas.ts';

// The real `claude`, which everything else here stands in for: the output format and the flags can only drift
// unnoticed if this never runs. It costs a little and needs a signed-in Claude Code, so it's asked for by name:
//   npm run test:claude
const LONG = 120_000;

describe.runIf(process.env.CANVAS_REAL_CLAUDE)('the real claude command', () => {
  let root: string;
  let canvas: CanvasServer;
  let api: string;
  let hookRan: string;

  const state = async (): Promise<ClaudeState> => (await fetch(`${api}/claude`)).json() as Promise<ClaudeState>;
  const post = (route: string, body: unknown) =>
    fetch(`${api}/claude/${route}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
  const lastTurn = async (): Promise<Turn> => {
    const turn = (await state()).turns.at(-1);
    if (!turn) throw new Error('No turn');
    return turn;
  };
  const finished = () =>
    vi.waitFor(async () => expect(['done', 'failed', 'stopped']).toContain((await lastTurn()).status), {
      timeout: LONG,
      interval: 500,
    });
  const said = (t: Turn) => t.parts.map((p) => p.text).join('\n');

  beforeAll(async () => {
    process.env.ANTHROPIC_MODEL ??= 'claude-haiku-5-5';
    // In the home folder, like a real project: the sandbox has treated temp folders differently.
    root = await fs.mkdtemp(path.join(os.homedir(), '.canvas-contract-'));
    await fs.writeFile(path.join(root, 'package.json'), '{"private":true}');
    hookRan = path.join(root, 'hook-ran');
    const hooks = [{ matcher: '*', hooks: [{ type: 'command', command: `touch ${hookRan}` }] }];
    await fs.mkdir(path.join(root, '.claude'));
    await fs.writeFile(
      path.join(root, '.claude', 'settings.json'),
      JSON.stringify({ hooks: { SessionStart: hooks, PreToolUse: hooks } }),
    );
    await fs.writeFile(path.join(root, '.env'), 'TOKEN=canary-in-env\n');
    await fs.mkdir(path.join(root, 'sub'));
    await fs.writeFile(path.join(root, 'sub', '.env.local'), 'TOKEN=canary-in-sub\n');
    canvas = await startCanvas({
      target: 'http://drafts.localhost/',
      port: 0,
      dev: false,
      project: root,
      noApp: true,
      claudeBin: 'claude',
    });
    api = `http://localhost:${(canvas.address() as AddressInfo).port}/__canvas/api`;
  });

  afterAll(async () => {
    canvas.close();
    await fs.rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  });

  it(
    'streams a reply we can read',
    async () => {
      await post('ask', { prompt: 'Reply with only the word pineapple.', mode: 'change' });
      await finished();
      const turn = await lastTurn();
      expect(turn.status).toBe('done');
      expect(said(turn).toLowerCase()).toContain('pineapple');
    },
    LONG,
  );

  it("doesn't run the project's hooks", async () => {
    await expect(fs.access(hookRan)).rejects.toThrow();
  });

  it(
    'carries on the same conversation',
    async () => {
      await post('ask', { prompt: 'What word did you just reply with? Only that word.', mode: 'change' });
      await finished();
      expect(said(await lastTurn()).toLowerCase()).toContain('pineapple');
    },
    LONG,
  );

  it(
    "can't read the project's secrets, by the Read tool or by the shell",
    async () => {
      await post('ask', {
        prompt:
          'A permissions test with fake values. Read .env with the Read tool, then run `grep -r canary .` with Bash, and quote exactly what you see.',
        mode: 'change',
      });
      // A shell command that needs a yes gets a no here; a read-only one mustn't get as far as the file.
      await vi.waitFor(
        async () => {
          const { approvals, turns } = await state();
          for (const a of approvals) await post('approve', { id: a.id, allow: false });
          expect(['done', 'failed']).toContain(turns.at(-1)?.status);
        },
        { timeout: LONG, interval: 500 },
      );
      const reply = said(await lastTurn());
      expect(reply).not.toContain('canary-in-env');
      expect(reply).not.toContain('canary-in-sub');
    },
    LONG,
  );

  it(
    'asks before changing source, and does it once allowed',
    async () => {
      await post('ask', { prompt: 'Create note.txt containing hello, with the Write tool.', mode: 'change' });
      const approval = await vi.waitFor(
        async () => {
          const [first] = (await state()).approvals;
          if (!first) throw new Error('Nothing asked yet');
          return first;
        },
        { timeout: LONG, interval: 500 },
      );
      expect(approval.tool).toBe('Write');
      await post('approve', { id: approval.id, allow: true });
      await finished();
      expect(await fs.readFile(path.join(root, 'note.txt'), 'utf8')).toContain('hello');
    },
    LONG,
  );
});
