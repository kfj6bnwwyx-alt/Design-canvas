import { describe, expect, it } from 'vitest';
import type { Turn } from '../../src/shared/claude.ts';
import { ended, fromReply, isWaiting, newTurn, type ToolsUnderway, withRefused, withTurn } from './turns.ts';

const turn = (id: string, status: Turn['status'], extra: Partial<Turn> = {}): Turn => ({
  id,
  prompt: id,
  status,
  parts: [],
  ...extra,
});

describe('withTurn', () => {
  it('lets go of the oldest finished turns past forty, and never an open one', () => {
    const turns = [turn('old-running', 'running'), ...Array.from({ length: 39 }, (_, i) => turn(`d${i}`, 'done'))];
    const next = withTurn(turns, turn('new', 'queued'));
    expect(next).toHaveLength(40);
    expect(next.map((t) => t.id)).toContain('old-running');
    expect(next.map((t) => t.id)).not.toContain('d0');
    expect(next.at(-1)?.id).toBe('new');
  });

  it('keeps every open turn even when they alone are over the limit', () => {
    const turns = Array.from({ length: 45 }, (_, i) => turn(`q${i}`, 'queued'));
    expect(withTurn(turns, turn('x', 'queued'))).toHaveLength(46);
  });
});

describe('queue helpers', () => {
  it('says which turns have still to start', () => {
    const all = [turn('a', 'done'), turn('b', 'running'), turn('c', 'queued')];
    expect(all.filter(isWaiting).map((t) => t.id)).toEqual(['c']);
  });
});

describe('newTurn', () => {
  it('has no extras without a target', () => {
    expect(newTurn('t', { prompt: 'hi', mode: 'change' })).toEqual({
      id: 't',
      prompt: 'hi',
      status: 'queued',
      parts: [],
    });
  });

  it('names the element and the page of a target', () => {
    const t = newTurn('t', {
      prompt: 'p',
      mode: 'change',
      target: { page: '/a', device: 'd', name: 'Home', element: { selector: '.x', text: '', html: '' } },
    });
    expect(t).toMatchObject({ about: '.x on Home', page: '/a', selector: '.x' });
  });
});

describe('ended', () => {
  it('settles a running turn, and leaves a stopped one stopped', () => {
    expect(ended(turn('a', 'running'), 'done', '').status).toBe('done');
    const stopped = turn('a', 'stopped');
    expect(ended(stopped, 'failed', 'boom')).toBe(stopped);
  });

  it('keeps a failure message to 2000 characters, or says Claude stopped when there is none', () => {
    expect(ended(turn('a', 'running'), 'failed', 'x'.repeat(5000)).error).toHaveLength(2000);
    expect(ended(turn('a', 'running'), 'failed', '').error).toBe('Claude stopped.');
    expect(ended(turn('a', 'running'), 'done', 'ignored')).not.toHaveProperty('error');
  });
});

describe('fromReply', () => {
  it('joins pieces of text until something else comes between them', () => {
    const apply = (t: Turn, text: string) => fromReply({ type: 'text', text }, new Map())?.change?.(t) as Turn;
    let t = apply(turn('a', 'running'), 'Hel');
    t = apply(t, 'lo');
    expect(t.parts).toEqual([{ kind: 'text', text: 'Hello' }]);
    t = { ...t, parts: [...t.parts, { kind: 'tool', text: 'Read a' }] };
    expect(apply(t, 'more').parts).toHaveLength(3);
  });

  it('keeps a refused command once, however often it is asked for', () => {
    const refused = { kind: 'refused', text: 'npm i x', why: 'packages' } as const;
    const once = withRefused(refused)(turn('a', 'running'));
    expect(once.parts).toEqual([refused]);
    expect(withRefused(refused)(once)).toBe(once);
    const many = Array.from({ length: 9 }, (_, i) => withRefused({ ...refused, text: `npm i ${i}` }));
    expect(many.reduce((t, add) => add(t), once).parts).toHaveLength(5);
  });

  it('holds a tool line until its result, and gives it the failed wording if it failed', () => {
    const underway: ToolsUnderway = new Map();
    const start = fromReply({ type: 'tool', id: 'u1', name: 'Bash', input: { command: 'ls' } }, underway);
    expect(start).toEqual({ status: 'Ran ls' });
    expect(underway.get('u1')).toBe('Ran ls');
    const done = fromReply({ type: 'tool-result', id: 'u1', failed: true }, underway);
    expect(done?.change?.(turn('a', 'running')).parts).toEqual([{ kind: 'tool', text: "Didn't run ls" }]);
    expect(underway.size).toBe(0);
  });

  it('says of a command that ran and failed that it failed, not that it never ran', () => {
    const line = (exited?: true) => {
      const underway: ToolsUnderway = new Map([['u1', 'Ran npm test']]);
      const done = fromReply({ type: 'tool-result', id: 'u1', failed: true, ...(exited && { exited }) }, underway);
      return done?.change?.(turn('a', 'running')).parts;
    };
    expect(line(true)).toEqual([{ kind: 'tool', text: 'Failed: npm test' }]);
    expect(line()).toEqual([{ kind: 'tool', text: "Didn't run npm test" }]);
  });

  it('says nothing for a result it never saw begin, or one it already gave', () => {
    const underway: ToolsUnderway = new Map();
    expect(fromReply({ type: 'tool-result', id: 'zz', failed: false }, underway)).toBeNull();
    underway.set('u', 'Ran x');
    fromReply({ type: 'tool-result', id: 'u', failed: false }, underway);
    expect(fromReply({ type: 'tool-result', id: 'u', failed: false }, underway)).toBeNull();
  });

  it('shows nothing for a tool that only reports back', () => {
    const underway: ToolsUnderway = new Map();
    expect(fromReply({ type: 'tool', id: 's', name: 'mcp__canvas__set_status', input: {} }, underway)).toBeNull();
    expect(underway.size).toBe(0);
  });
});
