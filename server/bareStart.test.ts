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
    expect(several.say).toContain('\n  canvas --target http://localhost:3000 --safe\n');
    expect(several.say).toContain('\n  canvas --target http://localhost:5173 --safe');
  });

  it('says there is no app here, without the list of options, and ends with 1', () => {
    expect(bareStart({ kind: 'none' }, [])).toEqual({
      say: "No app here. Go to your app's folder and run canvas again, or run canvas --no-app for drafts only.",
      code: 1,
    });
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
    const plan = await planBare({ ...ask, args: ['--safe'] }, looks({ running: async () => 4400 }));
    expect(plan.say).toContain('stop that one first');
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
