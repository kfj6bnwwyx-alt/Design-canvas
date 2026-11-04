import { describe, expect, it } from 'vitest';
import { APPROVAL_TIMEOUT } from './approvals.ts';
import { claudeArgs, claudeEnv, TOOL_TIMEOUT } from './command.ts';

const flag = (args: string[], name: string) => args[args.indexOf(name) + 1];

describe('claudeArgs', () => {
  const args = claudeArgs({ root: '/work/app', mcpUrl: 'http://127.0.0.1:1/mcp', token: 't' });

  it('refuses reading the files that hold secrets, wherever they are', () => {
    const refused = flag(args, '--disallowedTools').split(',');
    expect(refused).toEqual(
      expect.arrayContaining(['AskUserQuestion', 'Read(./.env)', 'Read(./**/.env.*)', 'Read(./**/*.pem)']),
    );
  });

  it('keeps shell commands from those files too, with no way to opt out', () => {
    const { sandbox } = JSON.parse(flag(args, '--settings'));
    expect(sandbox).toMatchObject({ enabled: true, autoAllowBashIfSandboxed: false, allowUnsandboxedCommands: false });
    expect(sandbox.filesystem.denyRead).toEqual(
      expect.arrayContaining(['/work/app/.env', '/work/app/**/.env.*', '~/.ssh']),
    );
  });

  it('carries on a conversation only when given one', () => {
    expect(args).not.toContain('--resume');
    expect(claudeArgs({ root: '/work/app', mcpUrl: 'x', token: 't', sessionId: 's' })).toContain('--resume');
  });
});

describe('claudeEnv', () => {
  it('lets a permission call outlast the wait for an answer', () => {
    const wait = String(TOOL_TIMEOUT);
    expect(claudeEnv({ CLAUDECODE: '1', PATH: '/bin' })).toEqual({
      PATH: '/bin',
      MCP_TOOL_TIMEOUT: wait,
      CLAUDE_CODE_MCP_TOOL_IDLE_TIMEOUT: wait,
    });
    expect(TOOL_TIMEOUT).toBeGreaterThan(APPROVAL_TIMEOUT);
  });
});

describe('a run leaves things out', () => {
  it("doesn't run a project's hooks", () => {
    const args = claudeArgs({ root: '/p', mcpUrl: 'http://x', token: 't' });
    expect(JSON.parse(args[args.indexOf('--settings') + 1]).disableAllHooks).toBe(true);
  });

  it("doesn't pass on tokens from the person's shell", () => {
    const env = claudeEnv({ GITHUB_TOKEN: 'x', STRIPE_SECRET_KEY: 'x', AWS_SECRET_ACCESS_KEY: 'x', PATH: '/bin' });
    expect(Object.keys(env).sort()).toEqual(['CLAUDE_CODE_MCP_TOOL_IDLE_TIMEOUT', 'MCP_TOOL_TIMEOUT', 'PATH']);
  });

  it('keeps what Claude Code signs in with', () => {
    expect(claudeEnv({ ANTHROPIC_API_KEY: 'x' }).ANTHROPIC_API_KEY).toBe('x');
    expect(claudeEnv({ CLAUDE_CODE_OAUTH_TOKEN: 'x' }).CLAUDE_CODE_OAUTH_TOKEN).toBe('x');
    expect(claudeEnv({ CLAUDE_CODE_USE_BEDROCK: '1', AWS_SECRET_ACCESS_KEY: 'x' }).AWS_SECRET_ACCESS_KEY).toBe('x');
  });
});

it("holds a permission call open past both of Claude Code's limits, longer than the canvas waits", () => {
  const env = claudeEnv({});
  expect(Number(env.MCP_TOOL_TIMEOUT)).toBeGreaterThan(APPROVAL_TIMEOUT);
  expect(Number(env.CLAUDE_CODE_MCP_TOOL_IDLE_TIMEOUT)).toBeGreaterThan(APPROVAL_TIMEOUT);
});
