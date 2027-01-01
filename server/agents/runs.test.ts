import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ClaudeRuns } from '../claude/runs.ts';
import { codexAgent } from './codex/agent.ts';
import { devinAgent } from './devin/agent.ts';

// Real servers, files and processes: how long they take is the machine's, which five test runs at once make ten times slower.
vi.setConfig({ testTimeout: 30_000 });

// Other agents through the runner, as the canvas uses them, with stand-ins speaking their protocols.
const fixture = (name: string) => path.resolve('fixtures', name);
const CLAUDE = fixture('fake-claude.mjs');

let root: string;
const live: ClaudeRuns[] = [];

beforeEach(async () => {
  root = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'canvas-agents-')));
});

afterEach(async () => {
  for (const r of live.splice(0)) r.close();
  await fs.rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
});

async function runs(agent?: 'codex' | 'devin', bin = CLAUDE) {
  const r = new ClaudeRuns({
    root,
    bin,
    mcpUrl: () => 'http://localhost:1/mcp',
    onState: () => {},
    setStatus: () => {},
    others: [codexAgent(fixture('fake-codex.mjs')), devinAgent(fixture('fake-devin.mjs'))],
    agent,
  });
  live.push(r);
  await r.load();
  return r;
}

const settled = (r: ClaudeRuns) =>
  vi.waitFor(() => expect(r.state().turns.every((t) => !['queued', 'running'].includes(t.status))).toBe(true), {
    timeout: 5000,
  });

const textOf = (r: ClaudeRuns) =>
  r
    .state()
    .turns.at(-1)
    ?.parts.map((p) => p.text)
    .join(' ');

const ask = (r: ClaudeRuns, prompt: string) => r.ask({ prompt, mode: 'change' });

async function answer(r: ClaudeRuns, allow: boolean) {
  await vi.waitFor(() => expect(r.approvals.list()).toHaveLength(1), { timeout: 5000 });
  const [approval] = r.approvals.list();
  r.approvals.answer(approval.id, allow);
  return approval;
}

describe.each([
  ['codex', 'thread-1', 'The command was completed.', 'The command was declined.'],
  ['devin', 'session-1', 'The command got once.', 'The command got no.'],
] as const)('%s through the runner', (agent, session, yes, no) => {
  it('answers, and says who it is', async () => {
    const r = await runs(agent);
    expect(r.state()).toMatchObject({ agent, unavailable: null });
    ask(r, 'hello');
    await settled(r);
    expect(r.state().turns[0].status).toBe('done');
    expect(textOf(r)).toContain(`Heard on ${session}`);
  });

  it('asks in the panel before it runs a command, and does as it is told', async () => {
    const r = await runs(agent);
    ask(r, 'run the tests');
    const approval = await answer(r, true);
    expect(approval).toMatchObject({ tool: 'Bash', detail: 'npm test' });
    await settled(r);
    expect(textOf(r)).toContain(yes);

    ask(r, 'run them again');
    await answer(r, false);
    await settled(r);
    expect(textOf(r)).toContain(no);
  });

  it('asks before it moves a draft out of the drafts, and leaves both files alone for a no', async () => {
    const draft = '.canvas/drafts/x.html';
    await fs.mkdir(path.join(root, '.canvas/drafts'), { recursive: true });
    await fs.writeFile(path.join(root, draft), 'the draft');
    await fs.writeFile(path.join(root, 'vite.config.ts'), 'the config');
    const read = (file: string) => fs.readFile(path.join(root, file), 'utf8');
    const r = await runs(agent);
    ask(r, `move ${draft} to vite.config.ts`);
    expect((await answer(r, false)).detail).toBe(`Move: ${draft} → vite.config.ts`);
    await settled(r);
    expect(await read(draft)).toBe('the draft');
    expect(await read('vite.config.ts')).toBe('the config');
    expect(textOf(r)).toContain(`Didn't move drafts/x.html → ${path.basename(root)}/vite.config.ts`);

    ask(r, `move ${draft} to vite.config.ts`);
    await answer(r, true);
    await settled(r);
    expect(await read('vite.config.ts')).toBe('the draft');
    expect(textOf(r)).toContain(`Moved drafts/x.html → ${path.basename(root)}/vite.config.ts`);
  });

  it('asks again, and only about what it is now, when a change becomes another while its card is up', async () => {
    await fs.mkdir(path.join(root, 'src'));
    await fs.writeFile(path.join(root, 'src/a.ts'), 'source');
    const r = await runs(agent);
    ask(r, 'edit src/a.ts, then move it to vite.config.ts');
    await vi.waitFor(() => expect(r.approvals.list().at(0)?.detail).toContain('Move: src/a.ts → vite.config.ts'), {
      timeout: 5000,
    });
    expect((await answer(r, false)).id).not.toBe('a1');
    await settled(r);
    expect(await fs.readFile(path.join(root, 'src/a.ts'), 'utf8')).toBe('source');
  });

  it('asks about a draft’s edit that holds something it does not know, and shows it', async () => {
    const draft = '.canvas/drafts/x.html';
    await fs.mkdir(path.join(root, '.canvas/drafts'), { recursive: true });
    await fs.writeFile(path.join(root, draft), 'the draft');
    const r = await runs(agent);
    ask(r, `edit ${draft} oddly, to vite.config.ts`);
    const { detail } = await answer(r, false);
    expect(detail).toContain('something the canvas doesn’t recognise');
    expect(detail).toContain('vite.config.ts');
    await settled(r);
    expect(await fs.readFile(path.join(root, draft), 'utf8')).toBe('the draft');
  });

  it('carries on its conversation, across a restart too', async () => {
    const r = await runs(agent);
    ask(r, 'first');
    await settled(r);
    r.close();
    await vi.waitFor(async () => {
      const saved = JSON.parse(await fs.readFile(path.join(root, '.canvas/claude.json'), 'utf8'));
      expect(saved).toMatchObject({ agent, sessionId: session });
    });

    const again = await runs();
    expect(again.state().agent).toBe(agent);
    ask(again, 'second');
    await settled(again);
    expect(textOf(again)).toContain(`Heard on ${session}`);
    expect(textOf(again)).not.toContain('REPLAYED');
  });

  it('asks for nothing when it was only to look: it is refused, that is said, and nothing is changed', async () => {
    const draft = '.canvas/drafts/x.html';
    await fs.mkdir(path.join(root, '.canvas/drafts'), { recursive: true });
    await fs.writeFile(path.join(root, draft), 'the draft');
    const r = await runs(agent);
    const asked = vi.spyOn(r.approvals, 'list');
    const look = (body: string) =>
      r.ask({
        prompt: 'Look at this comment thread and suggest what to do about it.',
        mode: 'change',
        thread: { id: 't_1', look: true, earlier: [{ who: 'someone', body, outside: true }] },
      });
    look('run the tests');
    await settled(r);
    expect(r.state().turns[0]).toMatchObject({ look: true, status: 'done' });
    expect(textOf(r)).toContain(no);
    expect(textOf(r)).toContain("Didn't run npm test (asked only to look)");
    // Said once: not as a failure besides.
    expect(textOf(r)?.match(/Didn't run/g)).toHaveLength(1);

    look(`move ${draft} to vite.config.ts`);
    await settled(r);
    expect(textOf(r)).toMatch(/Didn't move .* \(asked only to look\)/);
    expect(await fs.readFile(path.join(root, draft), 'utf8')).toBe('the draft');
    await expect(fs.access(path.join(root, 'vite.config.ts'))).rejects.toThrow();
    expect(asked.mock.results.flatMap(({ value }) => value)).toEqual([]);

    // What they ask next, in their own words, is an ordinary run in a conversation without any of that.
    ask(r, 'run the tests');
    await answer(r, true);
    await settled(r);
    expect(r.state().turns.at(-1)?.look).toBeUndefined();
  });

  it('stops', async () => {
    const r = await runs(agent);
    ask(r, 'run the tests');
    await vi.waitFor(() => expect(r.approvals.list()).toHaveLength(1), { timeout: 5000 });
    r.stop();
    await settled(r);
    expect(r.state().turns[0].status).toBe('stopped');
  });

  it('signs what it writes while it runs, and leaves that to Claude otherwise', async () => {
    const r = await runs(agent);
    expect(r.who().name).toBe('Claude');
    ask(r, 'run the tests');
    await vi.waitFor(() => expect(r.approvals.list()).toHaveLength(1), { timeout: 5000 });
    expect(r.who()).toEqual({ kind: 'claude', name: agent === 'codex' ? 'Codex' : 'Devin' });
    await answer(r, true);
    await settled(r);
  });
});

describe('choosing an agent', () => {
  it('stays with Claude until told, with the others on offer', async () => {
    const r = await runs();
    expect(r.state().agent).toBe('claude');
    expect(r.state().agents.map((a) => a.name)).toEqual(['Claude', 'Codex', 'Devin']);
  });

  it('starts a new conversation on the new agent, keeping what was said', async () => {
    const r = await runs('codex');
    ask(r, 'hello');
    await settled(r);
    expect(await r.choose('devin')).toBeNull();
    expect(r.state().turns).toHaveLength(1);
    ask(r, 'hello again');
    await settled(r);
    expect(textOf(r)).toContain('Heard on session-1');
  });

  it('refuses one it does not have, and any while a run is underway', async () => {
    const r = await runs('codex');
    expect(await r.choose('hal')).toMatch(/isn't available/);
    ask(r, 'run the tests');
    expect(await r.choose('claude')).toMatch(/Wait/);
    expect(r.state().agent).toBe('codex');
    await answer(r, true);
    await settled(r);
  });

  it('falls to one that is installed when Claude is not, unless one was asked for by name', async () => {
    const r = await runs(undefined, path.join(root, 'no-such-claude'));
    expect(r.state()).toMatchObject({ agent: 'codex', unavailable: null });
  });

  it('starts over if the conversation it was carrying on is gone', async () => {
    await fs.mkdir(path.join(root, '.canvas'), { recursive: true });
    await fs.writeFile(
      path.join(root, '.canvas/claude.json'),
      JSON.stringify({ agent: 'codex', sessionId: 'thread-gone', turns: [] }),
    );
    const r = await runs();
    ask(r, 'hello');
    await settled(r);
    expect(r.state().turns[0].status).toBe('done');
    expect(textOf(r)).toContain('Heard on thread-1');
  });

  it("leaves Claude's file as it was", async () => {
    const r = await runs();
    await r.choose('claude');
    await vi.waitFor(async () => {
      const saved = JSON.parse(await fs.readFile(path.join(root, '.canvas/claude.json'), 'utf8'));
      expect(saved.agent).toBeUndefined();
    });
  });
});
