import { describe, expect, it } from 'vitest';
import type { ComponentIndex, ElementAsked, Owner } from '../../src/shared/components.ts';
import { ComponentReader, type Reading } from './componentReader.ts';
import { ModuleGraph } from './moduleGraph.ts';
import type { ProjectRead } from './projectRead.ts';

const NONE: ComponentIndex = { components: [], pages: [], maybePages: [], routes: {}, complete: true };
const projectOf = (more: Partial<ProjectRead> = {}): ProjectRead => ({
  index: NONE,
  graph: new ModuleGraph('/project', new Map(), () => []),
  hurried: false,
  takesSheet: [],
  ...more,
});

const el = (classes: string): ElementAsked => ({ classes, html: '<p>', text: '', source: null });
const pageAt = (line: number): Owner => ({ kind: 'page', file: 'src/A.tsx', line });

/** A reader that counts its reads and its questions. */
function reader(stamp: () => number | null, by: Partial<Reading> = {}) {
  const counts = { reads: 0, asks: 0 };
  const read = async () => {
    counts.reads++;
    return projectOf();
  };
  const ask = async () => pageAt(++counts.asks);
  return { counts, reader: new ComponentReader('/project', stamp, { read, ask, ...by }) };
}

describe('ComponentReader: the project is kept until its code changes', () => {
  it('reads once for questions asked together, and again only after a change', async () => {
    let changes = 0;
    const { reader: r, counts } = reader(() => changes);
    await Promise.all([r.owner(el('a')), r.owner(el('b'))]);
    const project = await r.project();
    await r.owner(el('c'));
    expect(counts.reads).toBe(1);
    expect(await r.project()).toBe(project);
    changes = 1;
    await r.owner(el('a'));
    expect(counts.reads).toBe(2);
  });

  it('keeps it a few seconds only where nobody hears the code change', async () => {
    let time = 0;
    const { reader: r, counts } = reader(() => null, { now: () => time });
    await r.owner(el('a'));
    time = 4000;
    await r.owner(el('b'));
    expect(counts.reads).toBe(1);
    time = 6000;
    await r.owner(el('c'));
    expect(counts.reads).toBe(2);
  });

  it('reads again a project there was no time to read whole', async () => {
    let time = 0;
    let reads = 0;
    const read = async () => projectOf({ hurried: ++reads === 1 });
    const { reader: r } = reader(() => 1, { read, now: () => time });
    await r.owner(el('a'));
    await r.owner(el('b'));
    expect(reads).toBe(1);
    time = 6000;
    await r.owner(el('a'));
    time = 60_000;
    await r.owner(el('b'));
    expect(reads).toBe(2);
  });

  it('keeps nothing of a read that failed', async () => {
    let reads = 0;
    const read = async () => {
      if (++reads === 1) throw new Error('gone');
      return projectOf();
    };
    const { reader: r } = reader(() => 1, { read });
    await expect(r.owner(el('a'))).rejects.toThrow('gone');
    expect(await r.owner(el('a'))).toEqual(pageAt(1));
  });
});

describe('ComponentReader: what was asked is remembered', () => {
  it('asks once for the same element, until the code changes', async () => {
    let changes = 0;
    const { reader: r, counts } = reader(() => changes);
    expect(await r.owner(el('a'))).toEqual(pageAt(1));
    expect(await r.owner(el('a'))).toEqual(pageAt(1));
    expect(await r.owner({ ...el('a'), text: 'Other' })).toEqual(pageAt(2));
    changes = 1;
    expect(await r.owner(el('a'))).toEqual(pageAt(3));
    expect(counts.asks).toBe(3);
  });

  it('looks for one element at a time', async () => {
    let going = 0;
    let most = 0;
    const ask = async () => {
      most = Math.max(most, ++going);
      await new Promise((done) => setTimeout(done, 1));
      going--;
      return pageAt(1);
    };
    const { reader: r } = reader(() => 1, { ask });
    await Promise.all(['a', 'b', 'c'].map((c) => r.owner(el(c))));
    expect(most).toBe(1);
  });
});
