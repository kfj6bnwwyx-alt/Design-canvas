import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { ElementEdit } from '../../src/shared/edit.ts';
import type { ElementSnapshot } from '../../src/shared/protocol.ts';
import { ADDED_UNUSED } from '../../src/shell/addedCheck.ts';
import type { Board } from '../../src/shell/board.ts';
import { formatEditId, recordChange } from '../../src/shell/edits.ts';
import { recordToken } from '../../src/shell/tokenEdits.ts';
import type { Plan } from './sources.ts';
import { readUnsent, withUnsentEdits } from './unsent.ts';

let dir: string;
beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'unsent-'));
  await fs.mkdir(path.join(dir, '.canvas'));
});
afterEach(() => fs.rm(dir, { recursive: true, force: true }));

const el = { id: 'p1', selector: '.h', classes: 'h', text: 'Hi', html: '<div></div>', page: '/' } as ElementSnapshot;
const make = (n: number, prop: string, to: string) =>
  recordChange(
    [],
    el,
    prop,
    { from: '0px', to },
    { from: '0px', to },
    { framework: 'react', css: 'none', idFor: () => formatEditId(n, 'tst0') },
    null,
    'f_home',
  )[0];
const unsent = make(1, 'gap', '4px');
const sent = make(2, 'padding-top', '8px');

const write = (name: string, body: unknown) => fs.writeFile(path.join(dir, '.canvas', name), JSON.stringify(body));

describe('readUnsent', () => {
  it('is the tracked edits that .canvas/edits.json does not have', async () => {
    await write('tracked-edits.json', { version: 1, edits: [unsent, sent] });
    await write('edits.json', { edits: [{ ...sent.edit, status: 'pending' }] });
    const read = await readUnsent(dir);
    expect(read.edits.map((t) => t.edit.id)).toEqual([unsent.edit.id]);
    expect(read.notices).toEqual([]);
  });

  it('keeps a new token no page uses yet, where an unsent edit uses it', async () => {
    const ctx = { framework: 'react' as const, css: 'none' as const, idFor: () => formatEditId(7, 'tst0') };
    const [added] = recordToken([], { name: '--clay', from: '', to: '#cd6f49', added: true }, ctx);
    const [fill] = recordChange(
      [],
      el,
      'background-color',
      { from: '#fff', to: 'var(--clay)' },
      { from: '#fff', to: 'var(--clay)', token: '--clay' },
      { ...ctx, idFor: () => formatEditId(8, 'tst0') },
      null,
      'f_home',
    );
    const verified = { ...added.edit, status: 'verified', reason: ADDED_UNUSED };
    await write('tracked-edits.json', { version: 1, edits: [added, fill] });
    await write('edits.json', { edits: [verified] });
    const read = await readUnsent(dir);
    expect(read.edits.map((t) => t.edit.id)).toEqual([fill.edit.id]);
    expect(read.borrowed?.map((t) => t.edit.id)).toEqual([added.edit.id]);
    const board: Board = {
      frames: [{ id: 'f_home', path: '/', device: 'Laptop', x: 0, y: 0 }],
      notes: [],
      connectors: [],
    };
    const plans = new Map<string, Plan>([['f_home', { kind: 'capture' } as Plan]]);
    const out = withUnsentEdits(board, plans, read.edits, read.borrowed);
    expect(out.plans.get('f_home')).toMatchObject({ tokens: [{ name: '--clay', value: '#cd6f49' }] });
    expect(out.report.tokens).toBe(0);
  });

  it('is nothing with no files, and says so when one cannot be read', async () => {
    expect(await readUnsent(dir)).toEqual({ edits: [], notices: [] });
    await fs.writeFile(path.join(dir, '.canvas', 'tracked-edits.json'), '<<<<<<< HEAD');
    expect((await readUnsent(dir)).notices[0]).toMatch(/couldn’t be read/);
  });
});

describe('withUnsentEdits', () => {
  const board: Board = {
    frames: [
      { id: 'f_home', path: '/', device: 'Laptop', x: 0, y: 0 },
      { id: 'f_live', path: '/', device: 'Mobile', x: 1, y: 0 },
      { id: 'f_draft', path: '/__canvas-draft/p', device: 'Mobile', x: 2, y: 0 },
    ],
    notes: [],
    connectors: [],
  };

  it('gives pictures a stylesheet, and says which screens could not wear it', () => {
    const plans = new Map<string, Plan>([
      ['f_home', { kind: 'capture', url: 'http://localhost:5173/' }],
      ['f_live', { kind: 'live', url: 'https://example.com/' }],
      ['f_draft', { kind: 'draft', slug: 'p', html: '<html><head></head></html>' }],
    ]);
    const { plans: out, report } = withUnsentEdits(board, plans, [unsent]);
    expect(out.get('f_home')).toMatchObject({ kind: 'capture', css: '.h { gap: 4px !important; }' });
    expect(out.get('f_live')).toBe(plans.get('f_live'));
    expect(report).toEqual({
      applied: [{ screen: 'f_home', changes: 1 }],
      notApplied: ['f_live'],
      insideDrafts: [],
      tokens: 0,
    });
    // The draft is of another page, so there is nothing for it.
    expect(out.get('f_draft')).toBe(plans.get('f_draft'));
  });

  it('gives a picture the edits inside web components, and says a draft goes without them', () => {
    const at = (page: string) => ({
      ...unsent,
      edit: {
        ...unsent.edit,
        element: { ...(unsent.edit as ElementEdit).element, page, selector: 'x-card >>> .h' },
      } as ElementEdit,
    });
    const plans = new Map<string, Plan>([
      ['f_home', { kind: 'capture', url: 'http://localhost:5173/' }],
      ['f_draft', { kind: 'draft', slug: 'p', html: '<html><head></head></html>' }],
    ]);
    const { plans: out, report } = withUnsentEdits(board, plans, [at('/'), at('/__canvas-draft/p')]);
    expect(out.get('f_home')).toMatchObject({ shadow: [{ hosts: ['x-card'], css: '.h { gap: 4px !important; }' }] });
    expect(out.get('f_draft')).toBe(plans.get('f_draft'));
    expect(report).toEqual({
      applied: [{ screen: 'f_home', changes: 1 }],
      notApplied: [],
      insideDrafts: ['f_draft'],
      tokens: 0,
    });
  });

  it('puts a draft’s edits in its page', () => {
    const edit = {
      ...unsent,
      edit: {
        ...unsent.edit,
        element: { ...(unsent.edit as ElementEdit).element, page: '/__canvas-draft/p' },
      } as ElementEdit,
    };
    const plans = new Map<string, Plan>([
      ['f_draft', { kind: 'draft', slug: 'p', html: '<html><head></head></html>' }],
    ]);
    const { plans: out } = withUnsentEdits(board, plans, [edit]);
    expect(out.get('f_draft')).toMatchObject({ html: expect.stringContaining('.h { gap: 4px !important; }') });
  });
});
