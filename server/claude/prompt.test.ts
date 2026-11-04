import { describe, expect, it } from 'vitest';
import { parseAskRequest } from '../../src/shared/claude.ts';
import { claudeArgs, claudeEnv } from './command.ts';
import { aboutTarget, buildPrompt } from './prompt.ts';

const draft = { page: '/__canvas-draft/plan', device: 'Laptop', name: 'Plan' };
const home = { page: '/', device: 'Tablet', name: 'Home' };

describe('buildPrompt', () => {
  it('says where they are and what they asked', () => {
    const prompt = buildPrompt({ prompt: 'Tighter', mode: 'change', target: home });
    expect(prompt).toContain('"Home" (page /, Tablet)');
    expect(prompt).toContain('Their request: Tighter');
  });

  it('names the selected element', () => {
    const element = { selector: '.card', text: 'Hi', html: '<b>Hi</b>' };
    const prompt = buildPrompt({ prompt: 'Bolder', mode: 'change', target: { ...home, element } });
    expect(prompt).toContain('Selector: .card');
    expect(prompt).toContain('<b>Hi</b>');
  });

  it('rewrites a draft in place', () => {
    const prompt = buildPrompt({ prompt: 'Build it', mode: 'change', target: draft });
    expect(prompt).toContain('.canvas/drafts/plan.html');
    expect(prompt).toContain('replaces: "/__canvas-draft/plan"');
  });

  it('asks for options when exploring, and for no source changes', () => {
    const prompt = buildPrompt({ prompt: 'Try some', mode: 'explore', count: 4, target: draft });
    expect(prompt).toContain('Make 4 clearly different options');
    expect(prompt).toContain('option_of: "/__canvas-draft/plan"');
    expect(prompt).toContain("Change nothing in the project's source");
    expect(prompt).not.toContain('propose_variant');
  });

  it('offers variants for style-only options of an app page', () => {
    const prompt = buildPrompt({ prompt: 'Try some', mode: 'explore', count: 2, target: home });
    expect(prompt).toContain('propose_variant');
  });
});

describe('aboutTarget', () => {
  it('names the screen, or the element on it', () => {
    expect(aboutTarget(home)).toBe('Home');
    expect(aboutTarget({ ...home, element: { selector: '.a', text: '', html: '' } })).toBe('.a on Home');
    expect(aboutTarget()).toBeUndefined();
  });
});

describe('parseAskRequest', () => {
  it('needs a prompt', () => {
    expect(parseAskRequest({ prompt: '  ' })).toBeNull();
    expect(parseAskRequest(null)).toBeNull();
  });

  it('keeps the number of options in range', () => {
    expect(parseAskRequest({ prompt: 'x', mode: 'explore', count: 50 })?.count).toBe(5);
    expect(parseAskRequest({ prompt: 'x', mode: 'explore', count: 0 })?.count).toBe(2);
    expect(parseAskRequest({ prompt: 'x', mode: 'explore' })?.count).toBe(3);
  });

  it('treats anything else as a change, and drops a target that is not a page', () => {
    expect(parseAskRequest({ prompt: 'x', mode: 'nonsense', target: { page: 'http://evil' } })).toEqual({
      prompt: 'x',
      mode: 'change',
    });
  });
});

describe('claudeArgs', () => {
  const args = claudeArgs({ mcpUrl: 'http://localhost:1/mcp', token: 't' });

  it('uses the canvas as its only MCP server, and asks it for permission', () => {
    const at = args.indexOf('--mcp-config') + 1;
    expect(JSON.parse(args[at]).mcpServers.canvas.headers['x-canvas-run']).toBe('t');
    expect(args).toContain('--strict-mcp-config');
    expect(args[args.indexOf('--permission-prompt-tool') + 1]).toBe('mcp__canvas__approve_tool');
  });

  it("never skips permissions, or allows more than the canvas's own tools", () => {
    expect(args[args.indexOf('--permission-mode') + 1]).toBe('default');
    expect(args[args.indexOf('--allowedTools') + 1]).toBe('mcp__canvas__*');
    expect(args).not.toContain('--dangerously-skip-permissions');
  });

  it('carries on a conversation when there is one', () => {
    expect(args).not.toContain('--resume');
    const resumed = claudeArgs({ mcpUrl: 'x', token: 't', sessionId: 's1' });
    expect(resumed[resumed.indexOf('--resume') + 1]).toBe('s1');
  });

  it("doesn't look like a nested session", () => {
    expect(claudeEnv({ CLAUDECODE: '1', PATH: '/bin' })).toEqual({ PATH: '/bin' });
  });
});
