import { describe, expect, it, vi } from 'vitest';
import { bareStart, freeSet, isBare, type Looks, planBare } from './bareStart.ts';
import type { FoundApp } from './findApp.ts';

const url = (port: number) => new URL(`http://localhost:${port}/`);

describe('bareStart', () => {
  it('says where it found a running app, and starts on it', () => {
    expect(bareStart({ kind: 'running', url: url(5173) }, [])).toEqual({
      target: url(5173),
      say: 'Found your app at http://localhost:5173',
    });
  });

  it('starts on one that isn’t running, to be started from the board', () => {
    expect(bareStart({ kind: 'startable', url: url(4321), script: 'dev' }, [])).toEqual({
      target: url(4321),
      say: "Your app isn't running. Start it from the board.",
    });
  });

  it('lists several as commands to copy, with what was typed, and ends with 1', () => {
    const several = bareStart({ kind: 'several', urls: [url(3000), url(5173)] }, ['--safe']);
    expect(several).toMatchObject({ code: 1 });
    expect(several.say).toContain('\n  canvas --target http://localhost:3000 --safe --open\n');
    expect(several.say).toContain('\n  canvas --target http://localhost:5173 --safe --open');
  });

  it('quotes an address a shell would read otherwise, and leaves --open or --no-open as typed', () => {
    const urls = [new URL('http://[::1]:5173/'), url(3000)];
    expect(bareStart({ kind: 'several', urls }, []).say).toContain("canvas --target 'http://[::1]:5173' --open");
    expect(bareStart({ kind: 'several', urls }, ['--no-open']).say).not.toContain('--open ');
    expect(bareStart({ kind: 'several', urls }, ['--open']).say).not.toContain('--open --open');
  });

  it('says a late app may still be starting', () => {
    const plan = bareStart({ kind: 'running', url: url(5173), late: true }, []);
    expect(plan.say).toBe(
      "Your app at http://localhost:5173 hasn't answered yet: it may still be starting. The board is on it.",
    );
  });

  it('says where it couldn’t tell whose app holds the usual port', () => {
    const plan = bareStart({ kind: 'startable', url: url(5174), script: 'dev', unsure: 5173 }, []);
    expect(plan.say).toContain("Couldn't tell whose app is on port 5173");
    expect(plan.say).toContain('canvas --target http://localhost:5173');
    expect(plan.say).not.toContain("isn't running");
  });

  it('says there is no app here, without the list of options, and ends with 1', () => {
    expect(bareStart({ kind: 'none' }, [])).toEqual({
      say: "No app here. Go to your app's folder and run canvas again, or run canvas --no-app for drafts only.",
      code: 1,
    });
  });
});

describe('an app running from a folder inside this one', () => {
  const nested = [{ folder: '.claude/worktrees/x', url: url(5173) }];
  const startable: FoundApp = { kind: 'startable', url: url(5174), script: 'dev', nested };
  const at = { project: '/work/shop', cwd: '/work/shop' };

  it('is said, with the command that opens it on that folder', () => {
    expect(bareStart(startable, ['--safe'], at).say).toBe(
      "Your app isn't running. Start it from the board.\n\n" +
        "An app is running from .claude/worktrees/x, inside this folder, so it isn't taken for this folder's. " +
        'To open it:\n\n  canvas --target http://localhost:5173 --project .claude/worktrees/x --safe --open',
    );
  });

  it('is said where there is nothing to start too, and still ends with 1', () => {
    const plan = bareStart({ kind: 'none', nested }, [], at);
    expect(plan).toMatchObject({ code: 1 });
    expect(plan.say).toContain('No app here.');
    expect(plan.say).toContain('--project .claude/worktrees/x');
  });

  it('gives the whole path where --project was typed from elsewhere, and drops what was typed', () => {
    const away = { project: '/work/shop', cwd: '/work' };
    for (const args of [
      ['--project', 'shop', '--no-open'],
      ['--project=shop', '--no-open'],
    ]) {
      const { say } = bareStart(startable, args, away);
      expect(say).toMatch(/--project \/work\/shop\/\.claude\/worktrees\/x --no-open$/);
      expect(say).not.toContain('shop --');
    }
  });

  it('quotes a folder a shell would read otherwise, and shows no control characters', () => {
    const odd = [{ folder: 'my app\u001b[2J', url: url(5173) }];
    const { say } = bareStart({ kind: 'none', nested: odd }, [], at);
    expect(say).toContain("--project 'my app?[2J'");
    expect(say).not.toContain('\u001b');
  });
});

describe('isBare', () => {
  const plain = { target: undefined, noApp: false, ofSite: false };

  it('is canvas with no address, whatever else is typed', () => {
    expect(isBare(plain)).toBe(true);
  });

  it('isn’t with an address, with --no-app, or for what is about a deployed site', () => {
    expect(isBare({ ...plain, target: 'localhost:3000' })).toBe(false);
    expect(isBare({ ...plain, noApp: true })).toBe(false);
    expect(isBare({ ...plain, ofSite: true })).toBe(false);
  });
});

describe('freeSet', () => {
  const taken =
    (...ports: number[]) =>
    async (port: number) =>
      ports.includes(port);

  it('is the usual three where they are free', async () => {
    expect(await freeSet(taken())).toBe(4400);
  });

  it('moves past a whole set when any of the three is taken', async () => {
    expect(await freeSet(taken(4400))).toBe(4403);
    expect(await freeSet(taken(4402, 4404))).toBe(4406);
  });
});

function looks(over: Partial<Looks> = {}): Looks {
  return {
    running: async () => null,
    find: async (): Promise<FoundApp> => ({ kind: 'running', url: url(5173) }),
    taken: async () => false,
    safe: async () => false,
    ...over,
  };
}

const ask = { project: '/work/shop', args: [] as string[], portsGiven: false };

describe('planBare', () => {
  it('gives the address of a canvas already open for this folder, and ends well', async () => {
    const find = vi.fn(looks().find);
    const plan = await planBare(ask, looks({ running: async () => 4403, find }));
    expect(plan).toEqual({
      say: 'A canvas is already open for this folder: http://localhost:4403/__canvas/',
      code: 0,
      open: 'http://localhost:4403/__canvas/',
    });
    expect(find).not.toHaveBeenCalled();
  });

  it('says to stop it first where other options were asked for', async () => {
    const plan = await planBare({ ...ask, args: ['--no-claude'] }, looks({ running: async () => 4400 }));
    expect(plan.say).toContain('stop that one first');
  });

  it('doesn’t open a canvas that isn’t in safe mode for someone who asked for it', async () => {
    const plan = await planBare({ ...ask, args: ['--safe'] }, looks({ running: async () => 4400 }));
    expect(plan).toMatchObject({ code: 1 });
    expect(plan).not.toHaveProperty('open');
    expect(plan.say).toContain('without safe mode');
  });

  it('opens one that is in safe mode', async () => {
    const safe = looks({ running: async () => 4400, safe: async () => true });
    const plan = await planBare({ ...ask, args: ['--safe'] }, safe);
    expect(plan).toMatchObject({ code: 0, open: 'http://localhost:4400/__canvas/' });
    expect(plan.say).not.toContain('stop that one');
  });

  it('keeps the usual port, and says only what it found', async () => {
    const plan = await planBare(ask, looks());
    expect(plan).toEqual({ target: url(5173), say: 'Found your app at http://localhost:5173' });
  });

  it('takes the next free three where the usual are in use, and says so and how to connect Claude', async () => {
    const plan = await planBare(ask, looks({ taken: async (port) => port === 4401 }));
    expect(plan).toMatchObject({ port: 4403 });
    expect(plan.say).toContain('Port 4400 is in use, so this board is on 4403');
    expect(plan.say).toContain('canvas setup --port 4403');
  });

  it('leaves a port the person named alone', async () => {
    const plan = await planBare({ ...ask, portsGiven: true }, looks({ taken: async () => true }));
    expect(plan).not.toHaveProperty('port');
  });

  it('looks for no port where there is nothing to start', async () => {
    const plan = await planBare(ask, looks({ find: async () => ({ kind: 'none' }), taken: async () => true }));
    expect(plan).toMatchObject({ code: 1 });
    expect(plan.say).not.toContain('Port');
  });
});
