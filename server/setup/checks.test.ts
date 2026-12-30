import { describe, expect, it, vi } from 'vitest';
import {
  type CommandResult,
  checkConnection,
  checkGitHub,
  checkNode,
  checkPorts,
  checkScreenshots,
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
    ghBin: 'gh',
    run,
    screenshots: async () => 'works',
    fromClone: true,
    whyNoSandbox: async () => null,
    portsInUse: async () => [],
    otherAgents: async () => [],
    ...more,
  };
  return { probes, run };
}

const named = (checks: { name: string }[], name: string) => checks.find((c) => c.name === name);

describe('checkNode', () => {
  it('wants 22 or newer', () => {
    expect(checkNode('v22.0.0').ok).toBe(true);
    expect(checkNode('v24.3.1').ok).toBe(true);
    expect(checkNode('v20.19.0')).toMatchObject({ ok: false, fix: expect.stringContaining('Node 22') });
    expect(checkNode('v21.7.0').ok).toBe(false);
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

describe('checkScreenshots', () => {
  it('tells a missing package from a missing Chrome', async () => {
    const missing = (state: 'no-package' | 'no-chrome') => machine({}, { screenshots: async () => state }).probes;
    expect(await checkScreenshots(missing('no-package'))).toMatchObject({
      ok: false,
      optional: true,
      fix: expect.stringContaining('npm install'),
    });
    expect(await checkScreenshots(missing('no-chrome'))).toMatchObject({ fix: 'Install Google Chrome' });
  });

  it('asks an installed canvas to be installed again, having no folder to run npm install in', async () => {
    const { probes } = machine({}, { screenshots: async () => 'no-package', fromClone: false });
    const check = await checkScreenshots(probes);
    expect(check.fix).toBe('Install the canvas again, the way you installed it');
  });
});

describe('checkGitHub', () => {
  it('is optional, and says what canvas issues loses', async () => {
    const { probes } = machine({ '--version': done('', null, 'ENOENT') });
    expect(await checkGitHub(probes)).toMatchObject({
      ok: false,
      optional: true,
      fix: expect.stringContaining('cli.github.com'),
    });
  });

  it('wants it signed in', async () => {
    const { probes, run } = machine({ 'auth status': done('', 1, 'not logged in') });
    expect(await checkGitHub(probes)).toMatchObject({ ok: false, optional: true, fix: 'Run: gh auth login' });
    expect(run).toHaveBeenCalledWith('gh', ['auth', 'status']);
  });

  it('passes with both', async () => {
    expect((await checkGitHub(machine().probes)).ok).toBe(true);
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

  it('tells someone without Claude Code to install it, and says what is lost, without failing', async () => {
    const { probes, run } = machine({ '--version': done('', null, 'ENOENT') });
    const checks = await runChecks(probes, 4400, true);
    expect(named(checks, 'Claude Code')).toMatchObject({
      ok: false,
      optional: true,
      detail: expect.stringContaining('from the board still does'),
      fix: expect.stringContaining('claude.com'),
    });
    expect(run.mock.calls.filter(([bin]) => bin === 'claude')).toHaveLength(1);
    expect(report(checks, 4400).ok).toBe(true);
  });

  it('tells someone who is not signed in, and connects them anyway, without failing', async () => {
    const { probes, run } = machine({ 'auth status': done('{"loggedIn":false}') });
    const checks = await runChecks(probes, 4400, true);
    expect(named(checks, 'Claude Code sign-in')).toMatchObject({
      ok: false,
      optional: true,
      fix: 'Run: claude auth login',
    });
    expect(run).toHaveBeenCalledWith('claude', connectArgs(4400));
    expect(report(checks, 4400).ok).toBe(true);
  });

  it('still fails what the canvas cannot run without', async () => {
    const { probes } = machine({}, { nodeVersion: 'v18.0.0' });
    expect(report(await runChecks(probes, 4400, true), 4400).ok).toBe(false);
  });

  it('passes without what only costs a feature', async () => {
    const { probes } = machine({}, { screenshots: async () => 'no-chrome', whyNoSandbox: async () => 'no sandbox' });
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
