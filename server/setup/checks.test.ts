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
  writtenPort,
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
    whyPassedOver: () => null,
    folderServers: async () => '',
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

describe('a machine with another agent and no Claude Code', () => {
  it('says that agent can write the changes', async () => {
    const { probes } = machine({ '--version': done('', null, 'ENOENT') }, { otherAgents: async () => ['Codex'] });
    const text = report(await runChecks(probes, 4400, true), 4400).text;
    expect(text).toContain("Claude Code isn't installed. Codex can still write your changes, from the board.");
    expect(text).not.toContain("can't write them");
  });
});

describe('report', () => {
  const said = async (probes: Probes, options: Parameters<typeof report>[2] = {}, port = 4400) =>
    report(await runChecks(probes, port, true), port, options).text;
  const connected = () => done('canvas: http://localhost:4400/__canvas/mcp (HTTP)');

  it('says what works in one line, and nothing else', async () => {
    const { probes } = machine({ 'mcp list': connected() });
    expect(await said(probes)).toBe("\n  ✓ Node, Claude Code, Chrome\n\nReady. In your app's folder, run: canvas\n");
  });

  it('says it from an app’s folder as one step', async () => {
    const { probes } = machine({ 'mcp list': connected() });
    expect(await said(probes, { inApp: true })).toMatch(/\nReady\. Run: canvas\n$/);
  });

  it('names another port', async () => {
    const { probes } = machine();
    expect(await said(probes, {}, 4500)).toContain('run: canvas --port 4500');
    expect(await said(probes)).not.toContain('--port');
  });

  it('says when it has just connected Claude', async () => {
    const { probes } = machine();
    expect(await said(probes)).toContain('✓ Connected Claude Code to the canvas, for every folder');
  });

  it('gives what needs doing its own lines, with one fix, and leaves it out of the line', async () => {
    const { probes } = machine({ 'mcp list': connected() }, { screenshots: async () => 'no-chrome' });
    const text = await said(probes);
    expect(text).toContain('  ✓ Node, Claude Code\n');
    expect(text).toMatch(/– Screenshots \(Chrome\): .*\n {6}Install Google Chrome\n/);
  });

  it('says what having no Claude Code loses', async () => {
    const { probes } = machine({ '--version': done('', null, 'ENOENT') });
    const text = await said(probes);
    expect(text).toContain(
      "– Claude Code isn't installed. You can look and change things, but Claude can't write them to your code.\n" +
        '      Install Claude Code from https://claude.com/claude-code\n',
    );
    expect(text).toContain('✓ Node, Chrome\n');
  });

  it('leaves gh and other agents out where they aren’t there, and tells them with --all', async () => {
    const { probes } = machine({ '--version': done('', null, 'ENOENT') });
    const quiet = await said(probes);
    expect(quiet).not.toMatch(/gh|Other agents|Sandbox/);
    const all = await said(probes, { all: true });
    expect(all).toContain('GitHub CLI (gh)');
    expect(all).toContain('Other agents');
    expect(all).toContain('Sandbox');
    expect(all).toContain('✓ Node: v22.1.0');
  });

  it('tells a gh that is there and isn’t signed in', async () => {
    const { probes } = machine({ 'auth status': done('{"loggedIn":true}', 1), 'mcp list': connected() });
    expect(await said(probes)).toContain('Run: gh auth login');
  });

  it('tells a sandbox that is missing to someone with Claude Code', async () => {
    const { probes } = machine({ 'mcp list': connected() }, { whyNoSandbox: async () => 'no sandbox' });
    expect(await said(probes)).toContain("Sandbox for Claude's commands: no sandbox");
  });
});

describe('checkConnection for one folder', () => {
  const servers = (url: string) => async () => JSON.stringify({ mcpServers: { canvas: { type: 'http', url } } });

  it('sees the connection in the folder’s .mcp.json, says it is for that folder only, and adds none', async () => {
    const { probes, run } = machine({}, { folderServers: servers('http://localhost:4400/__canvas/mcp') });
    const check = await checkConnection(probes, 4400, true);
    expect(check).toMatchObject({ ok: true, told: expect.stringMatching(/this folder only.*\.mcp\.json/) });
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('takes no other server there for it, nor a file it can’t read', async () => {
    for (const text of [
      'http://localhost:4400/__canvas/mcp',
      'null',
      '{"mcpServers":[null]}',
      '{"mcpServers":{"a":null}}',
    ])
      expect((await checkConnection(machine({}, { folderServers: async () => text }).probes, 4400, false)).ok).toBe(
        false,
      );
    const other = machine({}, { folderServers: servers('http://localhost:4500/__canvas/mcp') });
    expect((await checkConnection(other.probes, 4400, false)).ok).toBe(false);
  });

  it('says what it looked at', async () => {
    const check = await checkConnection(machine().probes, 4400, false);
    expect(check.detail).toMatch(/every folder.*\.mcp\.json.*--scope local/);
  });
});

describe('a tool that only the project has', () => {
  it('is said to be there, in place of not installed, with no other fix', async () => {
    const whyPassedOver = (tool: string) => `${tool} is only in this project`;
    const { probes } = machine({ '--version': done('', null, 'ENOENT') }, { whyPassedOver });
    const text = report(await runChecks(probes, 4400, true), 4400, { all: true }).text;
    for (const tool of ['claude', 'gh', 'codex', 'devin']) expect(text).toContain(`${tool} is only in this project`);
    expect(text).not.toContain("isn't installed");
    expect(text).not.toContain('https://claude.com');
  });
});

/** What `claude mcp get canvas` prints, as Claude Code 2.1.316 does. */
const got = (url: string, { scope = 'User config (available in all your projects)', type = 'http', more = '' } = {}) =>
  `canvas:\n  Scope: ${scope}\n  Status: ✘ Failed to connect\n  Issue: ECONNREFUSED: Unable to connect.\n` +
  `  Type: ${type}\n  URL: ${url}\n${more}\nTo remove this server, run: claude mcp remove canvas -s user\n`;
const ENDPOINT = 'http://localhost:4400/__canvas/mcp';

describe('writtenPort', () => {
  it('is the port of the entry this command writes', () => {
    expect(writtenPort(got(ENDPOINT))).toBe(4400);
  });

  it('is none for anything else by that name, or in another scope', () => {
    for (const text of [
      '',
      'No MCP server named "canvas". Run `claude mcp add` to add one.',
      got(ENDPOINT, { scope: 'Local config (private to you in this project)' }),
      got(ENDPOINT, { scope: 'Project config (shared via .mcp.json)' }),
      got(ENDPOINT, { type: 'sse' }),
      got('http://example.com:4400/__canvas/mcp'),
      got('http://localhost.example.com:4400/__canvas/mcp'),
      got('http://127.0.0.1:4400/__canvas/mcp'),
      got('https://localhost:4400/__canvas/mcp'),
      got('http://localhost:4400/mcp'),
      got(`${ENDPOINT}?key=1`),
      got(ENDPOINT, { more: '  Headers:\n    X-A: b\n' }),
      got(ENDPOINT, { more: '  OAuth: client_id configured\n' }),
      'canvas:\n  Scope: User config\n  Type: stdio\n  Command: canvas\n',
    ])
      expect(writtenPort(text), text).toBeNull();
  });
});

describe('checkConnection with another port already connected', () => {
  /** A Claude Code that keeps one server of a name, and fails what `fails` picks. */
  function claude(entry: string, fails: (args: string) => boolean = () => false) {
    let there: string | null = entry;
    const url = () => /URL: (\S+)/.exec(there ?? '')?.[1];
    const verbs: Record<string, (args: string[]) => CommandResult> = {
      list: () => done(there ? `canvas: ${url()} (HTTP)` : ''),
      get: () => done(there ?? '', there ? 0 : 1),
      remove: () => {
        there = null;
        return done('Removed');
      },
      add: (args) => {
        if (there) return done('', 1, 'MCP server canvas already exists in user config');
        there = got(args[args.length - 1]);
        return done('Added');
      },
    };
    const run = vi.fn(async (_bin: string, args: string[]) =>
      fails(args.join(' ')) ? done('', 1, 'it broke') : verbs[args[1]](args),
    );
    return { probes: machine({}, { run }).probes, run, url };
  }
  const changes = (run: ReturnType<typeof claude>['run']) =>
    run.mock.calls.map(([, args]) => args).filter(([, verb]) => verb === 'add' || verb === 'remove');
  const remove = ['mcp', 'remove', '--scope', 'user', 'canvas'];
  const byHand = `Run: claude mcp remove --scope user canvas && claude ${connectArgs(4403).join(' ')}`;

  it('replaces its own, and says which port for which', async () => {
    const { probes, run, url } = claude(got(ENDPOINT));
    const check = await checkConnection(probes, 4403, true);
    expect(check).toMatchObject({ ok: true, told: expect.stringMatching(/port 4400.*port 4403/) });
    expect(changes(run)).toEqual([connectArgs(4403), remove, connectArgs(4403)]);
    expect(url()).toBe('http://localhost:4403/__canvas/mcp');
    expect(report([check], 4403).text).toContain('✓ Replaced');
  });

  it('only looks with --check', async () => {
    const { probes, run } = claude(got(ENDPOINT));
    expect((await checkConnection(probes, 4403, false)).ok).toBe(false);
    expect(changes(run)).toEqual([]);
  });

  it('leaves anything else by that name alone, and says how to take it off', async () => {
    for (const entry of [
      got('http://example.com/mcp'),
      got(ENDPOINT, { more: '  Headers:\n    X-A: b\n' }),
      got(ENDPOINT, { scope: 'Local config (private to you in this project)' }),
    ]) {
      const { probes, run } = claude(entry);
      expect(await checkConnection(probes, 4403, true)).toMatchObject({ ok: false, fix: byHand });
      expect(changes(run)).toEqual([connectArgs(4403)]);
    }
  });

  it('changes nothing where the old one can’t be taken off', async () => {
    const { probes, run, url } = claude(got(ENDPOINT), (args) => args.startsWith('mcp remove'));
    expect(await checkConnection(probes, 4403, true)).toMatchObject({ ok: false, detail: 'it broke', fix: byHand });
    expect(changes(run)).toEqual([connectArgs(4403), remove]);
    expect(url()).toBe(ENDPOINT);
  });

  it('puts the old one back where the new one can’t be added, and says so', async () => {
    let adds = 0;
    const { probes, run, url } = claude(got(ENDPOINT), (args) => args.endsWith(':4403/__canvas/mcp') && ++adds > 1);
    const check = await checkConnection(probes, 4403, true);
    expect(check).toMatchObject({
      ok: false,
      detail: expect.stringMatching(/it broke.*4400 was put back/),
      fix: byHand,
    });
    expect(changes(run)).toEqual([connectArgs(4403), remove, connectArgs(4403), connectArgs(4400)]);
    expect(url()).toBe(ENDPOINT);
  });

  it('says how to put the old one back where it couldn’t', async () => {
    let adds = 0;
    const { probes } = claude(got(ENDPOINT), (args) => args.startsWith('mcp add') && ++adds > 1);
    const check = await checkConnection(probes, 4403, true);
    expect(check.detail).toContain("couldn't be put back");
    expect(check.detail).toContain(`claude ${connectArgs(4400).join(' ')}`);
    expect(check.fix).toBe(`Run: claude ${connectArgs(4403).join(' ')}`);
  });
});
