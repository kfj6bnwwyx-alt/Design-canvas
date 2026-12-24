import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ClaudeState } from '../../src/shared/claude.ts';
import { ClaudeRuns } from './runs.ts';

// Real servers, files and processes: how long they take is the machine's, which five test runs at once make ten times slower.
vi.setConfig({ testTimeout: 30_000 });

let root: string;
let bin: string;

/** A `claude` that runs this script: `--version` works, and the prompt arrives on stdin. */
const S1 = '11111111-1111-4111-8111-111111111111';
const S2 = '22222222-2222-4222-8222-222222222222';
const OLD = '00000000-0000-4000-8000-000000000000';

async function fakeClaude(script: string) {
  bin = path.join(root, 'fake-claude.mjs');
  await fs.writeFile(
    bin,
    `#!/usr/bin/env node
if (process.argv.includes('--version')) process.exit(0);
const emit = (v) => console.log(JSON.stringify(v));
const say = (text) => emit({ type: 'stream_event', event: { delta: { type: 'text_delta', text } } });
let prompt = '';
for await (const c of process.stdin) prompt += c;
const args = process.argv.slice(2);
${script}`,
  );
  await fs.chmod(bin, 0o755);
}

function runs(more: Partial<ConstructorParameters<typeof ClaudeRuns>[0]> = {}) {
  const states: ClaudeState[] = [];
  const setStatus = vi.fn();
  const r = new ClaudeRuns({
    root,
    bin,
    mcpUrl: () => 'http://localhost:1/mcp',
    token: 't',
    onState: (s) => states.push(s),
    setStatus,
    ...more,
  });
  return { r, states, setStatus };
}

const settled = (r: ClaudeRuns) =>
  vi.waitFor(() => expect(r.state().turns.every((t) => !['queued', 'running'].includes(t.status))).toBe(true), {
    timeout: 5000,
  });

beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'canvas-runs-'));
});
afterEach(() => fs.rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 }));

describe('ClaudeRuns', () => {
  it('holds each run to the person’s own deny rules as they are when it starts, and says how many', async () => {
    const home = path.join(root, 'home');
    vi.stubEnv('CANVAS_CLAUDE_HOME', home);
    await fakeClaude("say('ok');");
    const { r } = runs();
    await r.load();
    expect(r.state().notice ?? '').not.toContain('deny rule');

    await fs.mkdir(path.join(home, '.claude'), { recursive: true });
    const deny = ['Bash(rm *)', 'Edit(.canvas/drafts/**)'];
    await fs.writeFile(path.join(home, '.claude/settings.json'), JSON.stringify({ permissions: { deny } }));
    r.ask({ prompt: 'Hi', mode: 'change' });
    expect(r.state().notice).toContain('2 of your own Claude Code deny rules apply');
    for (const rule of deny) expect(JSON.stringify(r.state())).not.toContain(rule);
    const draft = { file_path: path.join(root, '.canvas/drafts/a.html'), content: '' };
    expect(await r.approvals.request('Write', draft)).toMatchObject({ behavior: 'deny' });
    await settled(r);
    vi.unstubAllEnvs();
  });

  it('streams a reply into the conversation', async () => {
    await fakeClaude(`emit({ type: 'system', subtype: 'init', session_id: '${S1}' }); say('Hel'); say('lo');
emit({ type: 'assistant', message: { content: [{ type: 'tool_use', id: 'c1', name: 'Read', input: { file_path: 'a.ts' } }] } }); emit({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 'c1' }] } });`);
    const { r, setStatus } = runs();
    await r.load();
    expect(r.ask({ prompt: 'Hi', mode: 'change', target: { page: '/', device: 'Laptop', name: 'Home' } })).toBeNull();
    await settled(r);

    const [turn] = r.state().turns;
    expect(turn).toMatchObject({ prompt: 'Hi', about: 'Home', page: '/', status: 'done' });
    expect(turn.parts).toEqual([
      { kind: 'text', text: 'Hello' },
      { kind: 'tool', text: 'Read a.ts' },
    ]);
    expect(setStatus).toHaveBeenCalledWith({ text: 'Read a.ts', page: '/' });
    expect(setStatus).toHaveBeenLastCalledWith(null);
  });

  it('sends the full prompt, while the panel shows what was typed', async () => {
    await fakeClaude(`say(prompt);`);
    const { r } = runs();
    await r.load();
    r.ask({ prompt: 'Hi', mode: 'change', target: { page: '/', device: 'Laptop', name: 'Home' } });
    await settled(r);
    expect(r.state().turns[0].prompt).toBe('Hi');
    expect(r.state().turns[0].parts[0].text).toContain(
      'They are looking at the screen <page-content>Home</page-content>',
    );
  });

  it('runs one request at a time, in order', async () => {
    await fakeClaude(`say(prompt);`);
    const { r } = runs();
    await r.load();
    r.ask({ prompt: 'first', mode: 'change' });
    r.ask({ prompt: 'second', mode: 'change' });
    expect(r.state().turns.map((t) => t.status)).toEqual(['running', 'queued']);
    await settled(r);
    expect(r.state().turns.map((t) => t.status)).toEqual(['done', 'done']);
  });

  it('carries on the conversation, and remembers it across a restart', async () => {
    await fakeClaude(`emit({ type: 'system', subtype: 'init', session_id: '${S1}' }); say(args.join(' '));`);
    const first = runs();
    await first.r.load();
    first.r.ask({ prompt: 'one', mode: 'change' });
    await settled(first.r);
    await vi.waitFor(() => fs.access(path.join(root, '.canvas', 'claude.json')));
    await new Promise((resolve) => setTimeout(resolve, 20));

    const second = runs();
    await second.r.load();
    expect(second.r.state().turns).toHaveLength(1);
    second.r.ask({ prompt: 'two', mode: 'change' });
    await settled(second.r);
    expect(second.r.state().turns[1].parts[0].text).toContain(`--resume ${S1}`);
  });

  it('starts afresh when the saved conversation is gone', async () => {
    await fakeClaude(`if (args.includes('--resume')) { console.error('No conversation found'); process.exit(1); }
emit({ type: 'system', subtype: 'init', session_id: '${S2}' }); say('fresh');`);
    await fs.mkdir(path.join(root, '.canvas'));
    await fs.writeFile(path.join(root, '.canvas', 'claude.json'), JSON.stringify({ sessionId: OLD, turns: [] }));
    const { r } = runs();
    await r.load();
    r.ask({ prompt: 'hi', mode: 'change' });
    await settled(r);
    expect(r.state().turns[0]).toMatchObject({ status: 'done', parts: [{ kind: 'text', text: 'fresh' }] });
  });

  it('reports a failure, with what Claude said', async () => {
    await fakeClaude(`emit({ type: 'result', is_error: true, result: 'Out of credit' });`);
    const { r } = runs();
    await r.load();
    r.ask({ prompt: 'hi', mode: 'change' });
    await settled(r);
    expect(r.state().turns[0]).toMatchObject({ status: 'failed', error: 'Out of credit' });
  });

  it('reports a crash, with its error output', async () => {
    await fakeClaude(`console.error('Not logged in'); process.exit(1);`);
    const { r } = runs();
    await r.load();
    r.ask({ prompt: 'hi', mode: 'change' });
    await settled(r);
    expect(r.state().turns[0]).toMatchObject({ status: 'failed', error: 'Not logged in' });
  });

  it('stops the run in progress and what is queued, and refuses what it was waiting on', async () => {
    await fakeClaude(`say('going'); await new Promise(() => setInterval(() => {}, 1000));`);
    const { r } = runs();
    await r.load();
    r.ask({ prompt: 'one', mode: 'change' });
    r.ask({ prompt: 'two', mode: 'change' });
    const decision = r.approvals.request('Bash', { command: 'ls' });
    r.stop();
    await expect(decision).resolves.toMatchObject({ behavior: 'deny' });
    expect(r.state().turns.map((t) => t.status)).toEqual(['stopped', 'stopped']);
  });

  it('refuses what a run was waiting on once it ends by itself', async () => {
    await fakeClaude(`say('ok');`);
    const { r } = runs();
    await r.load();
    r.ask({ prompt: 'one', mode: 'change' });
    const decision = r.approvals.request('Bash', { command: 'ls' });
    await settled(r);
    await expect(decision).resolves.toMatchObject({ behavior: 'deny' });
    expect(r.approvals.list()).toEqual([]);
  });

  it('ignores what a stopped run says on its way out', async () => {
    await fakeClaude(`
      process.on('SIGTERM', () => { say('too late'); setTimeout(() => process.exit(0), 50); });
      say('going');
      await new Promise(() => setInterval(() => {}, 1000));
    `);
    const { r } = runs();
    await r.load();
    r.ask({ prompt: 'one', mode: 'change' });
    await vi.waitFor(
      () =>
        expect(
          r
            .state()
            .turns[0].parts.map((p) => p.text)
            .join(''),
        ).toContain('going'),
      {
        timeout: 5000,
      },
    );
    r.stop();
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(
      r
        .state()
        .turns[0].parts.map((p) => p.text)
        .join(''),
    ).not.toContain('too late');
  });

  it('says when a keyed request is over, however it ended', async () => {
    await fakeClaude(`say('ok');`);
    const { r } = runs();
    const ended: string[] = [];
    r.onRequestEnded((key) => ended.push(key));
    await r.load();
    r.ask({ prompt: 'one', mode: 'change' }, 'thread:t1');
    await settled(r);
    r.ask({ prompt: 'two', mode: 'change' }, 'thread:t2');
    r.stop();
    expect(ended).toEqual(['thread:t1', 'thread:t2']);
  });

  it('queues work handed over repeatedly only once while it waits', async () => {
    await fakeClaude(`say('ok');`);
    const { r } = runs();
    await r.load();
    r.ask({ prompt: 'running', mode: 'change' });
    r.ask({ prompt: 'edits', mode: 'change' }, 'edits');
    r.ask({ prompt: 'edits', mode: 'change' }, 'edits');
    expect(r.state().turns).toHaveLength(2);
    await settled(r);
    r.ask({ prompt: 'edits', mode: 'change' }, 'edits');
    expect(r.state().turns).toHaveLength(3);
    await settled(r);
  });

  it('says why when the command is missing, or Claude is switched off', async () => {
    const missing = runs({ bin: path.join(root, 'nope') });
    await missing.r.load();
    expect(missing.r.state().unavailable).toContain("isn't installed");
    expect(missing.r.ask({ prompt: 'hi', mode: 'change' })).toContain("isn't installed");

    await fakeClaude('');
    const off = runs({ disabled: 'Reviewing.' });
    await off.r.load();
    expect(off.r.state().unavailable).toBe('Reviewing.');
  });

  it('says which element a turn is about, for showing the work on it', async () => {
    await fakeClaude(`say('ok');`);
    const { r } = runs();
    await r.load();
    const element = { selector: '.a', text: 'Hi', html: '<b>Hi</b>' };
    r.ask({ prompt: 'hi', mode: 'change', target: { page: '/', device: 'Laptop', name: 'Home', element } });
    expect(r.state().turns[0]).toMatchObject({ page: '/', selector: '.a' });
    await settled(r);
  });

  it('clears the conversation', async () => {
    await fakeClaude(`emit({ type: 'system', subtype: 'init', session_id: '${S1}' }); say('ok');`);
    const { r } = runs();
    await r.load();
    r.ask({ prompt: 'hi', mode: 'change' });
    await settled(r);
    r.clear();
    expect(r.state().turns).toEqual([]);
  });
});
