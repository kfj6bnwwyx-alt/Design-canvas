import { describe, expect, it, vi } from 'vitest';
import {
  type CommandResult,
  checkConnection,
  checkNode,
  checkPorts,
  connectArgs,
  isSignedIn,
  type Probes,
  report,
  runChecks,
} from './checks.ts';

const done = (stdout = '', code: number | null = 0, stderr = ''): CommandResult => ({ code, stdout, stderr });

/** A machine with everything, but for what a test changes. */
function machine(answers: Record<string, CommandResult> = {}, more: Partial<Probes> = {}) {
  const run = vi.fn(async (_bin: string, args: string[]) => {
    const key = args.slice(0, 2).join(' ');
    return answers[key] ?? done(key === 'auth status' ? '{"loggedIn":true}' : '');
  });
  const probes: Probes = {
    nodeVersion: 'v22.1.0',
    claudeBin: 'claude',
    run,
    screenshotsWork: async () => true,
    whyNoSandbox: async () => null,
    portsInUse: async () => [],
    otherAgents: async () => [],
    ...more,
  };
  return { probes, run };
}

const named = (checks: { name: string }[], name: string) => checks.find((c) => c.name === name);

describe('checkNode', () => {
  it('wants 20 or newer', () => {
    expect(checkNode('v20.0.0').ok).toBe(true);
    expect(checkNode('v24.3.1').ok).toBe(true);
    expect(checkNode('v18.19.0')).toMatchObject({ ok: false, fix: expect.stringContaining('nodejs.org') });
    expect(checkNode('odd').ok).toBe(false);
  });
});

describe('isSignedIn', () => {
  it('reads only that', () => {
    expect(isSignedIn('{"loggedIn":true,"email":"a@b.c"}')).toBe(true);
    expect(isSignedIn('{"loggedIn":false}')).toBe(false);
    expect(isSignedIn('not json')).toBe(false);
  });
});

describe('connectArgs', () => {
  it('connects every folder, not just the one it was run in', () => {
    expect(connectArgs(4400)).toEqual([
      'mcp',
      'add',
      '--scope',
      'user',
      '--transport',
      'http',
      'canvas',
      'http://localhost:4400/__canvas/mcp',
    ]);
  });
});

describe('checkConnection', () => {
  it('connects when it has not been', async () => {
    const { probes, run } = machine();
    expect((await checkConnection(probes, 4400, true)).ok).toBe(true);
    expect(run).toHaveBeenCalledWith('claude', connectArgs(4400));
  });

  it('leaves one that is there alone, however it got there', async () => {
    const listed = 'plugin:canvas:canvas: http://localhost:4400/__canvas/mcp (HTTP) - ✗ Failed to connect';
    const { probes, run } = machine({ 'mcp list': done(listed) });
    expect((await checkConnection(probes, 4400, true)).ok).toBe(true);
    expect(run).not.toHaveBeenCalledWith('claude', connectArgs(4400));
  });

  it('wants another for another port', async () => {
    const { probes, run } = machine({ 'mcp list': done('canvas: http://localhost:4400/__canvas/mcp') });
    await checkConnection(probes, 4500, true);
    expect(run).toHaveBeenCalledWith('claude', connectArgs(4500));
  });

  it('changes nothing when only looking, and says what to run', async () => {
    const { probes, run } = machine();
    const check = await checkConnection(probes, 4400, false);
    expect(check.ok).toBe(false);
    expect(check.fix).toContain('--scope user');
    expect(run).not.toHaveBeenCalledWith('claude', connectArgs(4400));
  });

  it('says why when it fails', async () => {
    const { probes } = machine({ 'mcp add': done('', 1, 'already exists') });
    expect(await checkConnection(probes, 4400, true)).toMatchObject({ ok: false, detail: 'already exists' });
  });
});

describe('checkPorts', () => {
  it('only says so when one is taken', async () => {
    const { probes } = machine({}, { portsInUse: async () => [4400] });
    expect(await checkPorts(probes, 4400)).toMatchObject({ ok: false, optional: true });
  });
});

describe('runChecks', () => {
  it('passes a machine with everything', async () => {
    const { probes } = machine();
    expect(report(await runChecks(probes, 4400, true), 4400).ok).toBe(true);
  });

  it('tells someone without Claude Code to install it, and tries nothing that needs it', async () => {
    const { probes, run } = machine({ '--version': done('', null, 'ENOENT') });
    const checks = await runChecks(probes, 4400, true);
    expect(named(checks, 'Claude Code')).toMatchObject({ ok: false, fix: expect.stringContaining('claude.com') });
    expect(run).toHaveBeenCalledTimes(1);
    expect(report(checks, 4400).ok).toBe(false);
  });

  it('fails someone who is not signed in, and connects them anyway', async () => {
    const { probes, run } = machine({ 'auth status': done('{"loggedIn":false}') });
    const checks = await runChecks(probes, 4400, true);
    expect(named(checks, 'Claude Code sign-in')).toMatchObject({ ok: false, fix: 'Run: claude auth login' });
    expect(run).toHaveBeenCalledWith('claude', connectArgs(4400));
    expect(report(checks, 4400).ok).toBe(false);
  });

  it('passes without what only costs a feature', async () => {
    const { probes } = machine({}, { screenshotsWork: async () => false, whyNoSandbox: async () => 'no sandbox' });
    const { ok, text } = report(await runChecks(probes, 4400, true), 4400);
    expect(ok).toBe(true);
    expect(text).toContain('Install Google Chrome');
  });
});

describe('report', () => {
  it('ends with what to do next, on the right port', async () => {
    const { probes } = machine();
    expect(report(await runChecks(probes, 4500, true), 4500).text).toContain('--port 4500');
    expect(report(await runChecks(probes, 4400, true), 4400).text).not.toContain('--port');
  });
});
