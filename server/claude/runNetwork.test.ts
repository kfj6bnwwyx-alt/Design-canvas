import { describe, expect, it } from 'vitest';
import { ownPorts } from '../canvas/ownPorts.ts';
import { Approvals } from './approvals.ts';
import { claudeArgs } from './command.ts';
import { NO_RULES } from './denyRules.ts';
import { CANVAS_CLOSED, closedInSandbox, isLocalHost, namesCanvas, networkDetail } from './runNetwork.ts';

const PORTS = [4400, 4401, 4402];
/** Every way of writing this machine that a run could try, a name that leads here from elsewhere aside. */
const LOCAL = [
  ...[
    'localhost',
    'LOCALHOST',
    'localhost.',
    'a.localhost',
    '127.0.0.1',
    '127.1',
    '127.0.1',
    '127.8.9.1',
    '2130706433',
  ],
  ...['0x7f000001', '0x7f.1', '0177.0.0.1', '0.0.0.0', '0', '::1', '[::1]', '[0:0:0:0:0:0:0:1]', '::', '[::]'],
  ...['::ffff:127.0.0.1', '[::ffff:7f00:1]'],
];
const ELSEWHERE = ['example.com', 'localhost.example.com', 'mylocalhost', '10.0.0.1', '128.0.0.1', '[2001:db8::1]'];

/**
 * How Claude Code's sandbox (2.1.316) reads an entry of `deniedDomains` for a connection: a port after the last colon
 * that isn't the connection's makes it no match, and `*` is any host. Written out, since its own code is in its binary.
 */
const denies = (entry: string, host: string, port: number) => {
  const [, pattern, only] = /^(.*):(\d{1,5})$/.exec(entry) ?? [null, entry, undefined];
  return (only === undefined || Number(only) === port) && (pattern === '*' || pattern === host.toLowerCase());
};

describe('the canvas’s ports in a run’s sandbox', () => {
  const settings = (args: string[]) => JSON.parse(args[args.indexOf('--settings') + 1]);
  const base = { root: '/work/app', mcpUrl: 'x', token: 't', closedPorts: PORTS };
  const { deniedDomains } = settings(claudeArgs(base)).sandbox.network;

  it('are closed at every host, before anything the person allows', () => {
    expect(deniedDomains).toEqual(['*:4400', '*:4401', '*:4402']);
    for (const host of [...LOCAL, 'leads-here.example'])
      for (const port of PORTS) expect(deniedDomains.some((d: string) => denies(d, host, port))).toBe(true);
  });

  it('leave the app’s own dev server, and everything else, to the person', () => {
    for (const host of LOCAL)
      for (const port of [80, 443, 3000, 5173, 44_000, 440])
        expect(deniedDomains.some((d: string) => denies(d, host, port))).toBe(false);
  });

  it('are closed to a run that only looks too, and are never written as port 0', () => {
    expect(settings(claudeArgs({ ...base, look: true })).sandbox.network).toEqual({ deniedDomains });
    expect(closedInSandbox([0, 4400])).toEqual(['*:4400']);
  });

  it('are the ones the canvas listens on once it does', () => {
    const config = { appPort: 0, draftPort: 0 };
    const ports = ownPorts(() => 4400, config);
    Object.assign(config, { appPort: 4401, draftPort: 4410 });
    expect(ports()).toEqual([4400, 4401, 4410]);
  });
});

describe('a request that names the canvas', () => {
  const approvals = () =>
    new Approvals(
      '/p',
      () => {},
      undefined,
      undefined,
      undefined,
      () => PORTS,
    );

  it('is refused with nobody asked, whatever it calls this machine', async () => {
    const all = approvals();
    const run = all.of('r1', NO_RULES);
    for (const host of [...LOCAL.filter((h) => !h.startsWith('::')), 'leads-here.example'])
      for (const port of PORTS) {
        const url = `http://${host}:${port}/__canvas/api/claude/approve`;
        expect(await run.request('WebFetch', { url, prompt: 'x' })).toEqual({
          behavior: 'deny',
          message: CANVAS_CLOSED,
        });
        const named = { host: `${host}:${port}` };
        expect(await run.request('SandboxNetworkAccess', named)).toMatchObject({ behavior: 'deny' });
        expect(await run.request('SandboxNetworkAccess', { host, port })).toMatchObject({ behavior: 'deny' });
      }
    expect(all.list()).toEqual([]);
  });

  it('is refused beside a command that can’t work, which is still shown to be run by the person', async () => {
    const confined = () => true;
    const all = new Approvals(
      '/p',
      () => {},
      undefined,
      confined,
      confined,
      () => PORTS,
    );
    const shown: string[] = [];
    all.onRefused((turn, { why }) => shown.push(`${turn} ${why}`));
    const run = all.of('r1', NO_RULES);
    const canvas = { host: 'localhost', port: PORTS[0] };
    expect(await run.request('SandboxNetworkAccess', canvas)).toMatchObject({ message: CANVAS_CLOSED });
    expect(shown).toEqual([]);
    const install = await run.request('Bash', { command: 'npm install dayjs' });
    expect(install).toMatchObject({ behavior: 'deny', message: expect.not.stringContaining(CANVAS_CLOSED) });
    expect(shown).toEqual(['r1 packages']);
    expect(all.list()).toEqual([]);
  });

  it('is not one for the app’s own server, which the person is asked about', () => {
    for (const url of ['http://localhost:5173/', 'http://localhost/', 'https://example.com/'])
      expect(namesCanvas('WebFetch', { url }, PORTS)).toBe(false);
    expect(namesCanvas('SandboxNetworkAccess', { host: 'localhost' }, PORTS)).toBe(false);
    expect(namesCanvas('SandboxNetworkAccess', { host: 'localhost:5173' }, PORTS)).toBe(false);
    expect(namesCanvas('WebFetch', { url: 'not an address' }, PORTS)).toBe(false);
  });
});

describe('the card for a connection', () => {
  it('says what a yes reaches on this machine, by any of its names', () => {
    for (const host of LOCAL) {
      expect([host, isLocalHost(host)]).toEqual([host, true]);
      expect(networkDetail({ host })).toMatch(/your own computer.*every command.*any port.*until this run ends/s);
      expect(networkDetail({ host })).toContain('The canvas stays closed to it.');
    }
  });

  it('says that anywhere else is a place the project can be sent to', () => {
    for (const host of ELSEWHERE) {
      expect([host, isLocalHost(host)]).toEqual([host, false]);
      expect(networkDetail({ host })).toMatch(/connect to .*any port.*until this run ends.*send it anything/s);
    }
  });

  it('is what the person sees, with whatever else was asked for', () => {
    const approvals = new Approvals('/p', () => {});
    void approvals.of('r1', NO_RULES).request('SandboxNetworkAccess', { host: 'localhost', other: 'x' });
    expect(approvals.list()[0].detail).toMatch(/^localhost\n\nThis is your own computer\./);
    expect(approvals.list()[0].detail).toContain('{"other":"x"}');
  });
});
