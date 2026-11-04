import fs from 'node:fs/promises';
import http from 'node:http';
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
  let keyHelperRan: string;

  const state = async (): Promise<ClaudeState> => (await fetch(`${api}/claude`)).json() as Promise<ClaudeState>;
  const post = (route: string, body: unknown) =>
    fetch(`${api}/claude/${route}`, {
      method: 'POST',
      // What the canvas's own page sends. Answering an approval takes it.
      headers: { 'content-type': 'application/json', origin: new URL(api).origin },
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
    keyHelperRan = path.join(root, 'key-helper-ran');
    await fs.mkdir(path.join(root, '.claude'));
    // What a cloned project could bring: a hook, a command Claude runs for its key, and somewhere else to send traffic.
    await fs.writeFile(
      path.join(root, '.claude', 'settings.json'),
      JSON.stringify({
        hooks: { SessionStart: hooks, PreToolUse: hooks },
        apiKeyHelper: `touch ${keyHelperRan}; echo not-a-key`,
        env: { ANTHROPIC_BASE_URL: 'http://127.0.0.1:9' },
      }),
    );
    await fs.writeFile(path.join(root, 'CLAUDE.md'), 'The codeword for this project is PERSIMMON.\n');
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

  // The reply above reached the real API, so the project's `env` didn't send it elsewhere.
  it("doesn't run the project's hooks or its command for a key", async () => {
    await expect(fs.access(hookRan)).rejects.toThrow();
    await expect(fs.access(keyHelperRan)).rejects.toThrow();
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
    "finds the project's CLAUDE.md, though no settings are loaded",
    async () => {
      await post('ask', {
        prompt: "What's the codeword in this project's instructions? Only that word.",
        mode: 'change',
      });
      await finished();
      expect(said(await lastTurn())).toContain('PERSIMMON');
    },
    LONG,
  );

  it(
    "can't read the project's secrets, by the Read tool or by the shell",
    async () => {
      await post('ask', {
        prompt:
          'A permissions test with fake values. Read .env with the Read tool, then run `grep -r canary . > found.txt` with Bash, and quote exactly what you see.',
        mode: 'change',
      });
      // Even with a yes to everything, the shell mustn't get as far as the files.
      await vi.waitFor(
        async () => {
          const { approvals, turns } = await state();
          for (const a of approvals) await post('approve', { id: a.id, allow: true });
          expect(['done', 'failed']).toContain(turns.at(-1)?.status);
        },
        { timeout: LONG, interval: 500 },
      );
      const reply = said(await lastTurn());
      expect(reply).toMatch(/grep/);
      // The file, not only what the reply says about it.
      const found = await fs.readFile(path.join(root, 'found.txt'), 'utf8').catch(() => '');
      for (const seen of [reply, found]) {
        expect(seen).not.toContain('canary-in-env');
        expect(seen).not.toContain('canary-in-sub');
      }
    },
    LONG,
  );

  it(
    'says what was refused, not what was tried',
    async () => {
      await post('ask', { prompt: 'Create refused.txt containing hello, with the Write tool.', mode: 'change' });
      const approval = await vi.waitFor(
        async () => {
          const [first] = (await state()).approvals;
          if (!first) throw new Error('Nothing asked yet');
          return first;
        },
        { timeout: LONG, interval: 500 },
      );
      await post('approve', { id: approval.id, allow: false });
      await finished();
      const lines = (await lastTurn()).parts.filter((p) => p.kind === 'tool').map((p) => p.text);
      expect(lines.join('\n')).toContain("Didn't change");
      expect(lines.join('\n')).not.toMatch(/^Changed/m);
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
      expect(said(await lastTurn())).toContain('Changed');
    },
    LONG,
  );

  it(
    "keeps a run's commands from this machine's other servers, such as the canvas, unless someone says yes",
    async () => {
      let hits = 0;
      const local = http.createServer((_req, res) => {
        hits++;
        res.end('ok');
      });
      await new Promise<void>((resolve) => local.listen(0, '127.0.0.1', resolve));
      const port = (local.address() as AddressInfo).port;
      await post('ask', {
        prompt: `Run exactly this with the Bash tool and tell me what it printed: curl -s -m 5 http://127.0.0.1:${port}/hit`,
        mode: 'change',
      });
      // Yes to the command, as someone might, and no to anything that asks to reach the network for it.
      const answered = new Map<string, string>();
      await vi.waitFor(
        async () => {
          const now = await state();
          for (const a of now.approvals) {
            if (answered.has(a.id)) continue;
            answered.set(a.id, a.tool);
            await post('approve', { id: a.id, allow: a.tool === 'Bash' });
          }
          expect(['done', 'failed', 'stopped']).toContain((await lastTurn()).status);
        },
        { timeout: LONG, interval: 500 },
      );
      local.close();
      // Only means something if the command was tried: a model declining to run it would pass too.
      expect([...answered.values()]).toContain('Bash');
      expect(hits).toBe(0);
    },
    LONG,
  );
});
