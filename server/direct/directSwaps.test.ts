import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Actor } from '../../src/shared/activity.ts';
import type { ElementEdit } from '../../src/shared/edit.ts';
import { EditStore } from '../edits.ts';
import { DirectSwaps } from './directSwaps.ts';
import { planFor } from './findSwap.ts';

// The whole of it against a real project on disk: found, written, noted and put back.

const HTML = '\uFEFF<div class="card p-4">\r\n  é 😀\r\n</div>\n<p class="m-2 p-4 note">\r';
const TSX = "export const Tag = (p) => <b className={cn('px-2 rounded', p.className)} />;\n";
const PAGE = 'web/page.html';
let root: string;
let edits: EditStore;
let working: boolean;
let log: string[];
let sent: number;
let direct: DirectSwaps;

const at = (rel: string) => path.join(root, rel);
const bytes = (rel = PAGE) => fs.readFile(at(rel));
const edit = (id: string, classes: string, from: string, to: string, tag = 'div'): ElementEdit => ({
  id,
  framework: 'unknown',
  css: 'tailwind',
  status: 'pending',
  element: { source: null, page: '/', selector: '.x', classes, text: '', html: `<${tag} class="${classes}">` },
  changes: [{ prop: 'padding-top', from, to }],
});
const card = edit('e1', 'card p-4', 'p-4', 'p-12');
const note = edit('e2', 'note p-4 m-2', 'm-2', 'm-0.5', 'p');

beforeEach(async () => {
  root = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'canvas-direct-')));
  await fs.mkdir(at('web'));
  await fs.writeFile(at('package.json'), '{}');
  await fs.writeFile(at(PAGE), HTML);
  await fs.writeFile(at('web/Tag.tsx'), TSX);
  await fs.chmod(at(PAGE), 0o640);
  working = false;
  log = [];
  sent = 0;
  const said = (event: string, e: { id: string }, who: Actor, detail?: string) =>
    void log.push(`${who.name} ${event} ${e.id}: ${detail}`);
  edits = new EditStore(
    null,
    () => {},
    said,
    () => void sent++,
  );
  direct = new DirectSwaps({ root, edits, isWorking: () => working });
});

afterEach(async () => {
  vi.restoreAllMocks();
  await fs.rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
});

const why = async (answer: Promise<object>) => {
  const a = (await answer) as { refused?: { reason: string } };
  return a.refused?.reason ?? null;
};

describe('writing', () => {
  it('changes the one class and no other byte, and keeps the mode', async () => {
    expect(await direct.write(card)).toEqual({
      written: { file: PAGE, line: 1, swaps: [{ from: 'p-4', to: 'p-12' }] },
    });
    expect(await bytes()).toEqual(Buffer.from(HTML.replace('p-4', 'p-12')));
    expect((await fs.stat(at(PAGE))).mode & 0o777).toBe(0o640);
    expect(await fs.readdir(at('web'))).toEqual(['Tag.tsx', 'page.html']);
  });

  it('writes a helper’s string', async () => {
    await direct.write(edit('e3', 'px-2 rounded shadow', 'px-2', 'px-4', 'b'));
    expect(await bytes('web/Tag.tsx')).toEqual(Buffer.from(TSX.replace('px-2', 'px-4')));
  });

  it('is an applied edit of the canvas’s, never one that waits for anyone', async () => {
    await direct.write(card);
    const words = `Written by the canvas: ${PAGE}:1 p-4 → p-12`;
    expect(edits.get('e1')).toMatchObject({ status: 'applied', note: words, sentAt: expect.any(Number) });
    expect(edits.pending()).toEqual([]);
    expect(sent).toBe(0);
    expect(log).toEqual([`Canvas applied e1: ${words}`]);
  });

  it('is refused where the file changed after it was searched, whatever changed', async () => {
    const theirs = `${HTML}<!-- theirs -->`;
    const plan: typeof planFor = async (...of) => {
      const found = await planFor(...of);
      await fs.writeFile(at(PAGE), theirs);
      return found;
    };
    const late = new DirectSwaps({ root, edits, isWorking: () => false, plan });
    expect(await why(late.write(card))).toBe('changed');
    expect(await bytes()).toEqual(Buffer.from(theirs));
    expect(edits.list()).toEqual([]);
  });

  it('is refused while an agent works from the board, from before the search or since', async () => {
    working = true;
    expect(await why(direct.write(card))).toBe('working');
    working = false;
    const plan: typeof planFor = (...of) => {
      working = true;
      return planFor(...of);
    };
    expect(await why(new DirectSwaps({ root, edits, isWorking: () => working, plan }).write(card))).toBe('working');
    expect(await bytes()).toEqual(Buffer.from(HTML));
  });

  it('is refused for an edit that waits for Claude, and for one that is Claude’s', async () => {
    edits.send([card]);
    expect(await why(direct.write(card))).toBe('pending');
    expect(await why(direct.write(edit('e4', 'card p-4', 'p-4', 'pt-6')))).toBe('utility');
    expect(await why(direct.write(edit('e4', 'gone p-4', 'p-4', 'p-6')))).toBe('none');
    expect(edits.get('e1')?.status).toBe('pending');
    expect(await bytes()).toEqual(Buffer.from(HTML));
  });

  it('says a file could not be written without its path', async () => {
    vi.spyOn(fs, 'rename').mockRejectedValueOnce(Object.assign(new Error(at(PAGE)), { code: 'EACCES' }));
    const answer = await direct.write(card);
    expect(answer).toMatchObject({ refused: { reason: 'refused' } });
    expect(JSON.stringify(answer)).not.toContain(root);
    expect(await bytes()).toEqual(Buffer.from(HTML));
    // And the next one isn't held up by it.
    expect(await direct.write(card)).toHaveProperty('written');
  });
});

describe('two at once', () => {
  it('are made one after the other, in one file', async () => {
    let [now, most] = [0, 0];
    const plan: typeof planFor = async (...of) => {
      most = Math.max(most, ++now);
      const found = await planFor(...of);
      now--;
      return found;
    };
    const both = new DirectSwaps({ root, edits, isWorking: () => false, plan });
    const answers = await Promise.all([both.write(card), both.write(note)]);
    for (const answer of answers) expect(answer).toHaveProperty('written');
    expect(most).toBe(1);
    expect(await bytes()).toEqual(Buffer.from(HTML.replace('p-4', 'p-12').replace('m-2', 'm-0.5')));
    // Either can be put back, whichever was first.
    for (const id of ['e1', 'e2']) expect(await both.putBack(id)).toHaveProperty('putBack');
    expect(await bytes()).toEqual(Buffer.from(HTML));
  });

  it('of the same edit write once', async () => {
    const answers = await Promise.all([why(direct.write(card)), why(direct.write(card))]);
    expect(answers).toEqual([null, 'none']);
  });
});

describe('an edit that takes back what was written for it, as undo leaves', () => {
  const undone = { ...card, changes: [{ prop: 'padding-top', from: 'p-12', to: 'p-4' }] };

  it('goes to the exact place, though a search finds more than one', async () => {
    await direct.write(card);
    // The same card again, in a file of its own: where the write was isn't in doubt.
    await fs.writeFile(at('web/other.html'), HTML.replace('p-4', 'p-12'));
    expect(await direct.find(undone)).toEqual({
      found: { file: PAGE, line: 1, swaps: [{ from: 'p-12', to: 'p-4' }] },
    });
    expect(await direct.write(undone)).toHaveProperty('written.file', PAGE);
    expect(await bytes()).toEqual(Buffer.from(HTML));
    expect(edits.get('e1')).toMatchObject({ status: 'applied', changes: undone.changes });
    // And that is a write of its own, which goes back too.
    expect(await direct.write(card)).toHaveProperty('written.file', PAGE);
  });

  it('is looked for as any other once the file is not what was written', async () => {
    await direct.write(card);
    const now = { ...undone, element: { ...undone.element, classes: 'card p-12' } };
    await fs.writeFile(at(PAGE), `<!-- theirs -->\n${await bytes()}`);
    expect(await direct.write(now)).toMatchObject({ written: { file: PAGE, line: 2 } });
    await direct.write(card);
    await fs.writeFile(at(PAGE), 'nothing left');
    expect(await why(direct.find(now))).toBe('none');
  });

  it('is not one that asks for anything else', async () => {
    await direct.write(card);
    const other = { ...undone, changes: [{ prop: 'padding-top', from: 'p-12', to: 'p-2' }] };
    expect(await why(direct.find(other))).toBe('value');
  });
});

describe('putting back', () => {
  it('says on a failed edit that its change is still in the source, once, when it cannot', async () => {
    await direct.write(card);
    edits.setStatus('e1', 'failed', 'padding-top: wanted 48px, got 16px.');
    await fs.appendFile(at(PAGE), 'x');
    for (let i = 0; i < 2; i++) expect(await why(direct.putBack('e1'))).toBe('changed');
    expect(edits.get('e1')?.reason).toBe(
      'padding-top: wanted 48px, got 16px. Still in the source, not put back: the file changed since the canvas looked at it.',
    );
  });

  it('leaves the file as it was, to the byte, and the edit as one that isn’t in the source', async () => {
    await direct.write(card);
    expect(await direct.putBack('e1')).toEqual({
      putBack: { file: PAGE, line: 1, swaps: [{ from: 'p-12', to: 'p-4' }] },
    });
    expect(await bytes()).toEqual(Buffer.from(HTML));
    expect((await fs.stat(at(PAGE))).mode & 0o777).toBe(0o640);
    const words = `Put back by the canvas: ${PAGE}:1 p-12 → p-4`;
    expect(edits.get('e1')).toMatchObject({ status: 'failed', reason: words });
    expect(await why(direct.putBack('e1'))).toBe('unknown');
  });

  it('keeps why the check failed', async () => {
    await direct.write(card);
    edits.setStatus('e1', 'failed', 'padding-top: wanted 48px, got 16px.');
    await direct.putBack('e1');
    expect(edits.get('e1')?.reason).toMatch(/^padding-top: wanted 48px, got 16px\. Put back by the canvas/);
  });

  it('is refused once the file is not what was written, while an agent works, and after a resend', async () => {
    await direct.write(card);
    const theirs = Buffer.concat([await bytes(), Buffer.from('x')]);
    working = true;
    expect(await why(direct.putBack('e1'))).toBe('working');
    working = false;
    await fs.writeFile(at(PAGE), theirs);
    expect(await why(direct.putBack('e1'))).toBe('changed');
    expect(edits.get('e1')?.status).toBe('applied');
    edits.send([card]);
    expect(await why(direct.putBack('e1'))).toBe('pending');
    expect(await bytes()).toEqual(theirs);
  });

  it('is refused for what this canvas did not write', async () => {
    edits.send([card]);
    edits.setStatus('e1', 'applied', `Written by the canvas: ${PAGE}:1 p-4 → p-12`);
    expect(await why(direct.putBack('e1'))).toBe('unknown');
    expect(await why(direct.putBack('../../e1'))).toBe('unknown');
  });
});
