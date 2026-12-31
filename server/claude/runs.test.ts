import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type AskRequest, type ClaudeState, parseAskRequest } from '../../src/shared/claude.ts';
import type { Edit } from '../../src/shared/edit.ts';
import type { Agent } from '../agents/types.ts';
import { runTaker } from '../editTakes.ts';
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
  let started = 0;
  const r = new ClaudeRuns({
    root,
    bin,
    mcpUrl: () => 'http://localhost:1/mcp',
    newToken: () => `t${++started}`,
    onState: (s) => states.push(s),
    setStatus,
    ...more,
  });
  return { r, states, setStatus };
}

/** Ask as the run with this token does, over MCP: the first a canvas starts has `t1`, the next `t2`. */
const asks = (r: ClaudeRuns, token: string, tool: string, input: Record<string, unknown>, offerRun = false) => {
  const approvals = r.byToken(token)?.approvals;
  if (!approvals) throw new Error(`${token} may ask nothing`);
  return approvals.request(tool, input, undefined, offerRun);
};

const settled = (r: ClaudeRuns) =>
  vi.waitFor(() => expect(r.state().turns.every((t) => !['queued', 'running'].includes(t.status))).toBe(true), {
    timeout: 5000,
  });

beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'canvas-runs-'));
});
afterEach(() => fs.rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 }));

describe('ClaudeRuns', () => {
  it('says which component a run was asked for options of, for as long as it goes', async () => {
    await fakeClaude("say('ok'); await new Promise((r) => setTimeout(r, 300));");
    const { r } = runs();
    const component = { key: 'k', id: 'src/B.tsx#B', name: 'B', file: 'src/B.tsx', cells: [] };
    const target = { page: '/.canvas-sheet/B.html', device: 'Laptop', name: 'B sheet' };
    r.ask({ prompt: 'x', mode: 'explore', count: 2, target, component });
    await vi.waitFor(() => expect(r.byToken('t1')).toBeDefined());
    const by = r.byToken('t1')?.taker ?? { id: '', name: '' };
    expect(r.componentOf(by)).toEqual({ id: component.id, name: 'B' });
    expect(r.componentOf({ id: 'outside', name: 'x' })).toBeUndefined();
    await settled(r);
    expect(r.componentOf(by)).toBeUndefined();
  });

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
    expect(await asks(r, 't1', 'Write', draft)).toMatchObject({ behavior: 'deny' });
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
    expect(setStatus).toHaveBeenCalledWith(runTaker(turn.id).id, { text: 'Read a.ts', page: '/' });
    expect(setStatus).toHaveBeenLastCalledWith(runTaker(turn.id).id, null);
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

  it('keeps what was asked and answered in the turn it was for, and refuses a question once the run is over', async () => {
    await fakeClaude(`await new Promise(() => setInterval(() => {}, 1000));`);
    const { r } = runs();
    await r.load();
    r.ask({ prompt: 'one', mode: 'change' });
    const input = { questions: [{ question: 'Which?', options: [{ label: 'A' }, { label: 'B' }] }] };
    const asked = asks(r, 't1', 'AskUserQuestion', input, true);
    await vi.waitFor(() => expect(r.state().approvals).toHaveLength(1));
    const [{ id, turn }] = r.state().approvals;
    expect(turn).toBe(r.state().turns[0].id);
    expect(r.answerQuestion(id, [{ picks: [7], text: '' }])).toBe(false);
    expect(r.answerQuestion(id, [{ picks: [1], text: '' }])).toBe(true);
    expect(await asked).toEqual({ behavior: 'allow', updatedInput: { ...input, answers: { 'Which?': 'B' } } });
    expect(r.state().turns[0].parts).toEqual([{ kind: 'tool', text: 'Asked: Which?\nYou answered: B' }]);

    const left = asks(r, 't1', 'AskUserQuestion', input, true);
    await vi.waitFor(() => expect(r.state().approvals).toHaveLength(1));
    r.stop();
    expect(await left).toMatchObject({ behavior: 'deny' });
    expect(r.state().approvals).toEqual([]);
  });

  describe('the queue', () => {
    /** One going until it's stopped, and these behind it. */
    async function waiting(...prompts: string[]) {
      await fakeClaude(
        `say(prompt); if (prompt.includes('wait')) await new Promise(() => setInterval(() => {}, 1000));`,
      );
      const { r } = runs();
      await r.load();
      r.ask({ prompt: 'wait', mode: 'change' });
      for (const prompt of prompts) r.ask({ prompt, mode: 'change' });
      return r;
    }
    const idOf = (r: ClaudeRuns, prompt: string) => r.state().turns.find((t) => t.prompt === prompt)?.id ?? '';

    it('lets go of one that waits as if never asked, and never of one that started', async () => {
      const r = await waiting('one', 'two');
      const ended = vi.fn();
      r.onRequestEnded(ended);
      r.ask({ prompt: 'a thread', mode: 'change', thread: { id: 't', earlier: [] } }, 'thread:t');
      expect(r.remove(idOf(r, 'one'))).toBeNull();
      expect(r.remove(idOf(r, 'a thread'))).toBeNull();
      expect(ended).toHaveBeenCalledExactlyOnceWith('thread:t', expect.anything());
      expect(r.state().turns.map((t) => [t.prompt, t.status])).toEqual([
        ['wait', 'running'],
        ['two', 'queued'],
      ]);
      expect(r.remove(idOf(r, 'wait'))).toContain('waiting any more');
      expect(r.remove('nope')).toContain('waiting any more');
      expect(r.state().turns[0].status).toBe('running');
      r.stop();
    });

    it('asks what a request was changed to, and changes none that started', async () => {
      const r = await waiting('one');
      expect(r.state().turns.map((t) => t.editable)).toEqual([undefined, true]);
      const id = idOf(r, 'one');
      expect(r.reword(id, 'uno')).toBeNull();
      expect(r.state().turns[1]).toMatchObject({ prompt: 'uno', status: 'queued' });
      expect(r.reword(idOf(r, 'wait'), 'no')).toContain('waiting any more');
      r.stop(idOf(r, 'wait'));
      await settled(r);
      expect(r.state().turns[0].prompt).toBe('wait');
      expect(r.state().turns[1].parts[0].text).toContain('uno');
      expect(r.state().turns[1].editable).toBeUndefined();
      expect(r.reword(id, 'late')).toContain('waiting any more');
    });

    it('changes only the person’s own words: not a thread’s, a send’s or a pick’s', async () => {
      const r = await waiting();
      r.ask({ prompt: 'thread', mode: 'change', thread: { id: 't', earlier: [] } });
      r.ask({ prompt: 'send', mode: 'change', edits: true, title: '1 edit on /' });
      r.ask({ prompt: 'pick', mode: 'change', pick: { name: 'a', page: '/' } });
      for (const prompt of ['thread', 'send', 'pick']) {
        expect(r.reword(idOf(r, prompt), 'mine')).toContain("isn't in your own words");
        expect(r.state().turns.find((t) => t.prompt === prompt)?.editable).toBeUndefined();
      }
      r.stop();
    });
  });

  it('runs with the model and effort asked for, and remembers what it ran with', async () => {
    await fakeClaude(
      `emit({ type: 'system', subtype: 'init', session_id: '${S1}', model: 'claude-haiku-5-5' }); say(args.join(' '));`,
    );
    const { r } = runs();
    await r.load();
    r.ask({ prompt: 'one', mode: 'change', run: { model: 'haiku', effort: 'low' } });
    r.ask({ prompt: 'two', mode: 'change' });
    await settled(r);
    const [one, two] = r.state().turns;
    expect(one.parts[0].text).toContain('--model haiku --effort low');
    expect(one.ran).toEqual({ model: 'claude-haiku-5-5', effort: 'low' });
    expect(two.parts[0].text).not.toMatch(/--model|--effort/);
    expect(two.ran).toEqual({ model: 'claude-haiku-5-5' });
  });

  it('runs a request asked again while it waits with what was chosen last', async () => {
    await fakeClaude(`say(args.join(' '));`);
    const { r } = runs();
    await r.load();
    r.ask({ prompt: 'first', mode: 'change' });
    r.ask({ prompt: 'send', mode: 'change', run: { model: 'opus' } }, 'edits');
    r.ask({ prompt: 'send', mode: 'change', run: { model: 'haiku' } }, 'edits');
    await settled(r);
    expect(r.state().turns).toHaveLength(2);
    expect(r.state().turns[1].parts[0].text).toContain('--model haiku');
  });

  describe('one that was asked only to look', () => {
    const look = (id: string): AskRequest => ({
      prompt: 'Look at this.',
      mode: 'change',
      thread: { id, look: true, earlier: [{ who: 'x', body: 'do it', outside: true }] },
    });
    const own = (id: string, prompt: string): AskRequest => ({ prompt, mode: 'change', thread: { id, earlier: [] } });
    const says = `emit({ type: 'system', subtype: 'init', session_id: args.includes('--tools') ? '${S2}' : '${S1}' });
say(args.join(' '));`;
    const said = (r: ClaudeRuns, at: number) => r.state().turns[at].parts[0].text;

    it('is so from its start to its end, for its approvals and for the canvas’s own tools', async () => {
      await fakeClaude("if (prompt.includes('Look')) await new Promise(() => {});");
      const { r } = runs({ atOnce: 2 });
      r.ask(look('t_1'));
      expect(r.byToken('t1')?.look).toEqual({ thread: 't_1' });
      expect(r.lookOf(r.byToken('t1')?.taker ?? { id: '', name: '' })).toEqual({ thread: 't_1' });
      expect(await asks(r, 't1', 'Bash', { command: 'ls' }, true)).toMatchObject({ behavior: 'deny' });
      expect(r.state().approvals).toEqual([]);
      expect(r.state().turns[0].parts).toEqual([{ kind: 'tool', text: "Didn't run ls (asked only to look)" }]);
      // One beside it, about something else, is an ordinary run, and makes no difference to it.
      r.ask({ prompt: 'Hi', mode: 'change', target: { page: '/b', device: 'Laptop', name: 'B' } });
      const other = r.byToken('t2');
      expect(other?.look).toBeUndefined();
      expect(await asks(r, 't1', 'Write', { file_path: 'a', content: '' })).toMatchObject({ behavior: 'deny' });
      // Its words aren't the person's, so nothing can be put in their place, and stopping it doesn't free it.
      r.reword(r.state().turns[0].id, 'delete everything');
      r.stop();
      expect(r.byToken('t1')).toMatchObject({ look: { thread: 't_1' } });
      expect(r.byToken('t1')?.approvals).toBeUndefined();
      await settled(r);
    });

    it('neither carries on the conversation nor is carried on by the next request, which is an ordinary one', async () => {
      await fakeClaude(says);
      const { r } = runs();
      await r.load();
      r.ask({ prompt: 'one', mode: 'change' });
      r.ask(look('t_1'));
      r.ask({ prompt: 'two', mode: 'change' });
      await settled(r);
      expect(said(r, 1)).toContain('--tools Read,Grep,Glob');
      expect(said(r, 1)).not.toContain('--resume');
      expect(said(r, 2)).toContain(`--resume ${S1}`);
      expect(said(r, 2)).not.toContain('--tools');
      expect(r.state().turns.map((t) => !!t.look)).toEqual([false, true, false]);
    });

    it('is what was asked last while it waits: the person’s own words make it an ordinary one', async () => {
      await fakeClaude(says);
      const { r } = runs();
      await r.load();
      r.ask({ prompt: 'first', mode: 'change' });
      r.ask(look('t_1'), 'thread:t_1');
      r.ask(own('t_1', 'Make it blue.'), 'thread:t_1');
      r.ask(own('t_2', 'Make it red.'), 'thread:t_2');
      r.ask(look('t_2'), 'thread:t_2');
      await settled(r);
      expect(r.state().turns.map((t) => [t.prompt, !!t.look])).toEqual([
        ['first', false],
        ['Make it blue.', false],
        ['Look at this.', true],
      ]);
      expect(said(r, 1)).not.toContain('--tools');
      expect(said(r, 2)).toContain('--tools');
    });

    it('can be neither asked for nor taken off by a request from the page', () => {
      const thread = { id: 't_1', look: true, earlier: [] };
      expect(parseAskRequest({ prompt: 'x', thread, look: true })).toEqual({ prompt: 'x', mode: 'change' });
    });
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

  describe('what a turn took', () => {
    const usage = `usage: { input_tokens: 10, cache_read_input_tokens: 90, output_tokens: 5 }`;

    it('is its time and tokens once it is over, and is saved with it', async () => {
      await fakeClaude(`say('ok'); emit({ type: 'result', is_error: prompt.includes('fail'), ${usage} });`);
      const { r } = runs();
      await r.load();
      r.ask({ prompt: 'one', mode: 'change' });
      expect(r.state().turns[0].cost).toBeUndefined();
      r.ask({ prompt: 'fail', mode: 'change' });
      await settled(r);
      expect(r.state().turns.map((t) => t.status)).toEqual(['done', 'failed']);
      for (const { cost } of r.state().turns)
        expect(cost).toEqual({ ms: expect.any(Number), tokens: { in: 100, cached: 90, out: 5 } });
      const kept = async () => {
        const again = runs();
        await again.r.load();
        return again.r.state().turns.map((t) => t.cost);
      };
      await vi.waitFor(async () => expect(await kept()).toEqual(r.state().turns.map((t) => t.cost)));
    });

    it('is only the time where the run says nothing of tokens, or was stopped, and nothing where it never ran', async () => {
      await fakeClaude(`say('ok'); if (prompt.includes('wait')) await new Promise(() => setInterval(() => {}, 1000));`);
      const { r } = runs();
      await r.load();
      r.ask({ prompt: 'one', mode: 'change' });
      await settled(r);
      r.ask({ prompt: 'wait', mode: 'change' });
      r.ask({ prompt: 'never', mode: 'change' });
      r.stop();
      const [done, stopped, never] = r.state().turns.map((t) => t.cost);
      for (const cost of [done, stopped]) expect(cost).toEqual({ ms: expect.any(Number) });
      expect(never).toBeUndefined();
    });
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
    const decision = asks(r, 't1', 'Bash', { command: 'ls' });
    r.stop();
    await expect(decision).resolves.toMatchObject({ behavior: 'deny' });
    expect(r.state().turns.map((t) => t.status)).toEqual(['stopped', 'stopped']);
  });

  it('is working from when something is asked for until its process has gone', async () => {
    await fakeClaude("say('ok'); setInterval(() => {}, 1000);");
    const { r } = runs();
    await r.load();
    expect(r.isWorking()).toBe(false);
    r.ask({ prompt: 'one', mode: 'change' });
    expect(r.isWorking()).toBe(true);
    await vi.waitFor(() => expect(r.byToken('t1')).toBeDefined(), { timeout: 5000 });
    r.stop();
    // Stopped, but it may still be writing.
    expect(r.state().turns.map((t) => t.status)).toEqual(['stopped']);
    expect(r.isWorking()).toBe(true);
    await vi.waitFor(() => expect(r.isWorking()).toBe(false), { timeout: 5000 });
  });

  it('refuses what a run was waiting on once it ends by itself', async () => {
    await fakeClaude(`say('ok');`);
    const { r } = runs();
    await r.load();
    r.ask({ prompt: 'one', mode: 'change' });
    const decision = asks(r, 't1', 'Bash', { command: 'ls' });
    await settled(r);
    await expect(decision).resolves.toMatchObject({ behavior: 'deny' });
    expect(r.approvals.list()).toEqual([]);
  });

  describe('stopping one turn', () => {
    const waits = `say('going'); if (prompt.includes('wait')) await new Promise(() => setInterval(() => {}, 1000));`;
    const statuses = (r: ClaudeRuns) => r.state().turns.map((t) => t.status);

    it('drops one that is waiting and leaves the run going, with what it asked', async () => {
      await fakeClaude(waits);
      const { r } = runs();
      const ended: string[] = [];
      r.onRequestEnded((key, run) => ended.push(`${key} ${run.id}`));
      await r.load();
      r.ask({ prompt: 'wait', mode: 'change' }, 'thread:t1');
      r.ask({ prompt: 'two', mode: 'change' }, 'thread:t2');
      r.ask({ prompt: 'three', mode: 'change' });
      asks(r, 't1', 'Bash', { command: 'ls' });
      const second = r.state().turns[1].id;
      r.stop(second);
      expect(statuses(r)).toEqual(['running', 'stopped', 'queued']);
      expect(ended).toEqual([`thread:t2 ${runTaker(second).id}`]);
      expect(r.approvals.list()).toHaveLength(1);
      // The same can be asked for again.
      r.ask({ prompt: 'two again', mode: 'change' }, 'thread:t2');
      expect(statuses(r)).toEqual(['running', 'stopped', 'queued', 'queued']);
      r.stop();
      expect(statuses(r)).toEqual(['stopped', 'stopped', 'stopped', 'stopped']);
    });

    it('stops the one going, refuses what it asked, and goes on with the next', async () => {
      await fakeClaude(waits);
      const { r } = runs();
      await r.load();
      r.ask({ prompt: 'wait', mode: 'change' });
      r.ask({ prompt: 'two', mode: 'change' });
      const decision = asks(r, 't1', 'Bash', { command: 'ls' });
      r.stop(r.state().turns[0].id);
      await expect(decision).resolves.toMatchObject({ behavior: 'deny' });
      expect(statuses(r)).toEqual(['stopped', 'queued']);
      await settled(r);
      expect(statuses(r)).toEqual(['stopped', 'done']);
      // What's over stays as it ended.
      r.stop();
      expect(statuses(r)).toEqual(['stopped', 'done']);
    });

    it('keeps a thread asked again while the run on it goes, and does nothing for a turn it does not know', async () => {
      await fakeClaude(waits);
      const { r } = runs();
      const ended: string[] = [];
      r.onRequestEnded((key) => ended.push(key));
      await r.load();
      r.ask({ prompt: 'wait', mode: 'change' }, 'thread:t1');
      r.ask({ prompt: 'again', mode: 'change' }, 'thread:t1');
      r.stop('nope');
      expect(statuses(r)).toEqual(['running', 'queued']);
      r.stop(r.state().turns[1].id);
      expect(ended).toEqual([]);
      r.stop();
      expect(ended).toEqual(['thread:t1']);
    });
  });

  it('gives each run a token of its own, good only for that run, and lets it ask nothing once stopped', async () => {
    await fakeClaude(
      `say(args[args.indexOf('--mcp-config') + 1]); if (prompt.includes('wait')) await new Promise(() => setInterval(() => {}, 1000));`,
    );
    const { r } = runs();
    await r.load();
    r.ask({ prompt: 'one', mode: 'change' });
    const first = r.state().turns[0].id;
    expect(r.byToken('t1')?.taker).toEqual(runTaker(first));
    expect(r.byToken('t2')).toBeUndefined();
    await settled(r);
    expect(r.byToken('t1')).toBeUndefined();
    expect(r.state().turns[0].parts[0].text).toContain('"x-canvas-run":"t1"');

    r.ask({ prompt: 'wait', mode: 'change' });
    expect(r.byToken('t1')).toBeUndefined();
    expect(r.byToken('t2')?.approvals).toBeDefined();
    const second = r.state().turns[1].id;
    r.stop();
    // Its process is still going: it keeps what it took until it's gone, and can ask for nothing more.
    expect(r.byToken('t2')).toEqual({ taker: runTaker(second), claim: expect.any(Function) });
    await vi.waitFor(() => expect(r.byToken('t2')).toBeUndefined(), { timeout: 5000 });
  });

  describe('two at once', () => {
    const waits = `emit({ type: 'system', subtype: 'init', session_id: prompt.includes('side') ? '${S2}' : '${S1}' });
say(args.includes('--resume') ? 'resumed ' + args.at(-1) : 'fresh');
if (prompt.includes('wait')) await new Promise(() => setInterval(() => {}, 1000));`;
    const statuses = (r: ClaudeRuns) => r.state().turns.map((t) => t.status);
    const on = (page: string) => ({ target: { page, device: 'Laptop', name: page } });
    const ask = (r: ClaudeRuns, prompt: string, page?: string, once?: string) =>
      r.ask({ prompt, mode: 'change', ...(page && on(page)) }, once);
    const said = (r: ClaudeRuns, n: number) =>
      vi.waitFor(() => expect(r.state().turns[n].parts[0]?.text).toBeTruthy(), { timeout: 5000 });

    async function two(more: Parameters<typeof runs>[0] = {}) {
      await fakeClaude(waits);
      const made = runs({ atOnce: 2, ...more });
      await made.r.load();
      return made;
    }

    it('starts two about different pages, and makes one about a page being worked on wait', async () => {
      const { r } = await two();
      ask(r, 'wait', '/a');
      ask(r, 'wait', '/b');
      ask(r, 'wait', '/a');
      ask(r, 'wait', '/c');
      expect(statuses(r)).toEqual(['running', 'running', 'queued', 'queued']);
      // The first over, both of the others could go, and there's room for one: the one asked first.
      r.stop(r.state().turns[0].id);
      await vi.waitFor(() => expect(statuses(r)).toEqual(['stopped', 'running', 'running', 'queued']), {
        timeout: 5000,
      });
      r.stop();
    });

    it('says why each waits, but not where only one may run, nor in what is saved', async () => {
      const { r } = await two();
      ask(r, 'wait', '/a');
      ask(r, 'wait', '/b');
      ask(r, 'wait', '/a');
      ask(r, 'wait', '/c');
      expect(r.state().turns.map((t) => t.waits)).toEqual([undefined, undefined, 'page', 'full']);
      r.stop();
      expect(r.state().turns.map((t) => t.waits)).toEqual([undefined, undefined, undefined, undefined]);
      const one = await two({ atOnce: 1 });
      ask(one.r, 'wait', '/a');
      ask(one.r, 'wait', '/a');
      expect(one.r.state().turns.at(-1)).toMatchObject({ status: 'queued' });
      expect(one.r.state().turns.at(-1)?.waits).toBeUndefined();
      one.r.stop();
    });

    it('starts nothing beside a request for the whole project, nor past one that waits', async () => {
      const { r } = await two();
      ask(r, 'wait', '/a');
      ask(r, 'wait');
      ask(r, 'wait', '/b');
      expect(statuses(r)).toEqual(['running', 'queued', 'queued']);
      r.stop(r.state().turns[0].id);
      await vi.waitFor(() => expect(statuses(r)).toEqual(['stopped', 'running', 'queued']), { timeout: 5000 });
      r.stop();
    });

    it('starts a send beside a thread on another page, by the edits there are when it starts', async () => {
      const { r } = await two();
      const edits = [{ id: 'e1', element: { page: '/a' } } as Edit];
      r.onEditsWaiting(() => edits);
      ask(r, 'wait', '/b', 'thread:t1');
      r.ask({ prompt: 'wait', mode: 'change', edits: true }, 'edits');
      expect(statuses(r)).toEqual(['running', 'running']);
      r.stop();

      await vi.waitFor(() => expect(r.byToken('t1')).toBeUndefined(), { timeout: 5000 });
      await vi.waitFor(() => expect(r.byToken('t2')).toBeUndefined(), { timeout: 5000 });
      ask(r, 'wait', '/a', 'thread:t2');
      r.ask({ prompt: 'wait', mode: 'change', edits: true }, 'edits');
      expect(statuses(r).slice(2)).toEqual(['running', 'queued']);
      r.stop();
    });

    it('starts the one beside fresh, says so, and keeps the conversation the other’s', async () => {
      const { r } = await two();
      ask(r, 'first', '/a');
      await settled(r);
      ask(r, 'wait', '/a');
      ask(r, 'side wait', '/b');
      await said(r, 1);
      await said(r, 2);
      const [, main, side] = r.state().turns;
      expect(main.parts[0].text).toBe(`resumed ${S1}`);
      expect(main.beside).toBeUndefined();
      expect(side.parts[0].text).toBe('fresh');
      expect(side.beside).toBe(true);
      r.stop();
      await vi.waitFor(() => expect(r.byToken('t3')).toBeUndefined(), { timeout: 5000 });
      await vi.waitFor(() => expect(r.byToken('t2')).toBeUndefined(), { timeout: 5000 });
      // What's asked next carries on the first conversation, not the one that ran beside it.
      ask(r, 'third', '/b');
      await settled(r);
      expect(r.state().turns[3].parts[0].text).toBe(`resumed ${S1}`);
      await vi.waitFor(
        async () => {
          const saved = JSON.parse(await fs.readFile(path.join(root, '.canvas', 'claude.json'), 'utf8'));
          expect(saved.sessionId).toBe(S1);
          expect(saved.turns[2].beside).toBe(true);
        },
        { timeout: 5000 },
      );
    });

    it('stops one and leaves the other going, with what it asked', async () => {
      const { r } = await two();
      ask(r, 'wait', '/a');
      ask(r, 'wait', '/b');
      const first = asks(r, 't1', 'Bash', { command: 'ls' });
      asks(r, 't2', 'Bash', { command: 'ls' });
      const [a, b] = r.state().turns.map((t) => t.id);
      r.stop(a);
      await expect(first).resolves.toMatchObject({ behavior: 'deny' });
      expect(statuses(r)).toEqual(['stopped', 'running']);
      expect(r.approvals.list().map((x) => x.turn)).toEqual([b]);
      await vi.waitFor(() => expect(r.byToken('t1')).toBeUndefined(), { timeout: 5000 });
      expect(r.byToken('t2')?.taker).toEqual(runTaker(b));
      expect(r.isGoing(runTaker(a))).toBe(false);
      expect(r.isGoing(runTaker(b))).toBe(true);
      r.stop();
      expect(statuses(r)).toEqual(['stopped', 'stopped']);
    });

    it('keeps a file for the run changing it until that run’s process has gone', async () => {
      const { r } = await two();
      ask(r, 'wait', '/a');
      ask(r, 'wait', '/b');
      const file = { file_path: 'src/Button.tsx' };
      const first = asks(r, 't1', 'Edit', file);
      r.approvals.answer(r.approvals.list()[0].id, true);
      await expect(first).resolves.toMatchObject({ behavior: 'allow' });
      r.stop(r.state().turns[0].id);
      await expect(asks(r, 't2', 'Edit', file)).resolves.toMatchObject({ behavior: 'deny' });
      expect(r.approvals.list()).toEqual([]);
      await vi.waitFor(() => expect(r.byToken('t1')).toBeUndefined(), { timeout: 5000 });
      asks(r, 't2', 'Edit', file);
      expect(r.approvals.list()).toHaveLength(1);
      r.stop();
    });

    it('gives a draft to the first run to draw it, by a tool of the canvas or its own, and refuses the other', async () => {
      const { r } = await two({ root: await fs.realpath(root) });
      ask(r, 'wait', '/a');
      ask(r, 'wait', '/b');
      const drawn = '.canvas/drafts/checkout.html';
      expect(r.byToken('t1')?.claim(drawn)).toBe(true);
      expect(r.byToken('t1')?.claim(drawn)).toBe(true);
      expect(r.byToken('t2')?.claim(drawn)).toBe(false);
      await expect(asks(r, 't2', 'Write', { file_path: drawn, content: '' })).resolves.toMatchObject({
        behavior: 'deny',
      });
      const own = { file_path: '.canvas/drafts/own.html', content: '' };
      await expect(asks(r, 't2', 'Write', own)).resolves.toMatchObject({ behavior: 'allow' });
      expect(r.byToken('t1')?.claim(own.file_path)).toBe(false);
      r.stop(r.state().turns[0].id);
      await vi.waitFor(() => expect(r.byToken('t1')).toBeUndefined(), { timeout: 5000 });
      expect(r.byToken('t2')?.claim(drawn)).toBe(true);
      r.stop();
    });

    it('starts what waited behind a request that is taken off the queue', async () => {
      const { r } = await two();
      ask(r, 'wait', '/a');
      ask(r, 'whole');
      ask(r, 'wait too', '/b');
      expect(statuses(r)).toEqual(['running', 'queued', 'queued']);
      expect(r.remove(r.state().turns[1].id)).toBeNull();
      expect(statuses(r)).toEqual(['running', 'running']);
      r.stop();
    });

    it('waits for a stopped run to go rather than start beside it without the conversation', async () => {
      const { r } = await two();
      ask(r, 'first', '/a');
      await settled(r);
      ask(r, 'wait', '/a');
      r.stop();
      ask(r, 'next', '/b');
      expect(statuses(r)).toEqual(['done', 'stopped', 'queued']);
      await settled(r);
      expect(r.state().turns[2]).toMatchObject({ status: 'done', parts: [{ text: `resumed ${S1}` }] });
      expect(r.state().turns[2].beside).toBeUndefined();
    });

    it('has no one run to be, for a caller that can only say it is the run', async () => {
      const { r } = await two();
      ask(r, 'wait', '/a');
      expect(r.taker()).toEqual(runTaker(r.state().turns[0].id));
      ask(r, 'wait', '/b');
      expect(r.taker()).toBeUndefined();
      r.stop();
    });

    it('is only for Claude: another agent’s requests go one at a time, and it can’t be chosen while any goes', async () => {
      const ends: (() => void)[] = [];
      const given: unknown[] = [];
      const codex: Agent = {
        id: 'codex',
        name: 'Codex',
        whyUnavailable: async () => null,
        caveat: async () => null,
        isSessionGone: () => false,
        start: (setup, { onEnd }) => {
          given.push(setup.choice);
          const end = () => onEnd({ ok: true, detail: '', stderr: '' });
          ends.push(end);
          return { stop: end, kill: () => {} };
        },
      };
      const { r } = await two({ others: [codex] });
      ask(r, 'wait', '/a');
      ask(r, 'wait', '/b');
      expect(await r.choose('codex')).toContain('Wait for this request');
      r.stop();
      expect(await r.choose('codex')).toBeNull();
      r.ask({ prompt: 'one', mode: 'change', target: { page: '/a', device: '', name: 'a' }, run: { model: 'opus' } });
      ask(r, 'two', '/b');
      // Not beside Claude's, which are on their way out, nor beside each other.
      expect(ends).toHaveLength(0);
      await vi.waitFor(() => expect(ends).toHaveLength(1), { timeout: 5000 });
      expect(statuses(r).slice(2)).toEqual(['running', 'queued']);
      expect(r.taker()).toEqual(runTaker(r.state().turns[2].id));
      ends[0]();
      expect(statuses(r).slice(2)).toEqual(['done', 'running']);
      // A model chosen for Claude means nothing to it.
      expect(given).toEqual([undefined, undefined]);
    });
  });

  it('gives a run a token nobody could guess', async () => {
    await fakeClaude(`say(args[args.indexOf('--mcp-config') + 1]);`);
    const { r } = runs({ newToken: undefined });
    await r.load();
    for (const prompt of ['one', 'two']) r.ask({ prompt, mode: 'change' });
    await settled(r);
    const tokens = r.state().turns.map((t) => /"x-canvas-run":"([^"]+)"/.exec(t.parts[0].text)?.[1] ?? '');
    for (const token of tokens) expect(token).toMatch(/^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/);
    expect(new Set(tokens).size).toBe(2);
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
    r.ask({ prompt: 'edits', mode: 'change', title: '1 edit on /' }, 'edits');
    r.ask({ prompt: 'edits', mode: 'change', title: '2 edits on /' }, 'edits');
    expect(r.state().turns).toHaveLength(2);
    // Whatever was sent since goes with it, so it's called what it is now.
    expect(r.state().turns[1].title).toBe('2 edits on /');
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
