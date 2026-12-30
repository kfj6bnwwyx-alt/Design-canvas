import { afterEach, describe, expect, it } from 'vitest';
import { componentIndex } from './componentIndex.ts';
import { ComponentReader } from './componentReader.ts';
import { removeProject, writeProject } from './project.testing.ts';

const made: string[] = [];
afterEach(async () => {
  await Promise.all(made.splice(0).map(removeProject));
});

const at = (file: string) => ({ classes: '', html: '<div>', text: '', source: `${file}:1:1` });
const project = { 'src/Card.tsx': 'export function Card() {}\n' };

async function reader(stamp: () => number | null, now = () => 0) {
  const root = await writeProject(project);
  made.push(root);
  let reads = 0;
  const read = () => {
    reads++;
    return componentIndex(root);
  };
  return { root, reads: () => reads, reader: new ComponentReader(root, stamp, read, now) };
}

describe('ComponentReader: the index is kept until the code changes', () => {
  it('reads once for questions asked together, and again only after a change', async () => {
    let changes = 0;
    const { reader: r, reads } = await reader(() => changes);
    await Promise.all([r.owner(at('src/Card.tsx')), r.owner(at('src/Card.tsx'))]);
    await r.owner(at('src/Card.tsx'));
    expect(reads()).toBe(1);
    changes = 1;
    await r.owner(at('src/Card.tsx'));
    expect(reads()).toBe(2);
  });

  it('answers from the new code after a change', async () => {
    let changes = 0;
    const { reader: r, root } = await reader(() => changes);
    expect(await r.owner(at('src/Card.tsx'))).toMatchObject({ name: 'Card' });
    await writeProject({ 'src/Card.tsx': 'export function Panel() {}\n' }, root);
    changes = 1;
    expect(await r.owner(at('src/Card.tsx'))).toMatchObject({ name: 'Panel' });
  });

  it('keeps it a few seconds only where nobody hears the code change', async () => {
    let time = 0;
    const { reader: r, reads } = await reader(
      () => null,
      () => time,
    );
    await r.owner(at('src/Card.tsx'));
    time = 4000;
    await r.owner(at('src/Card.tsx'));
    expect(reads()).toBe(1);
    time = 6000;
    await r.owner(at('src/Card.tsx'));
    expect(reads()).toBe(2);
  });
});
