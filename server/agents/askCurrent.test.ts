import { describe, expect, it } from 'vitest';
import { Approvals } from '../claude/approvals.ts';
import { NO_RULES } from '../claude/denyRules.ts';
import { CurrentRequests } from './askCurrent.ts';

const FIRST = { tool: 'Edit', input: { file_path: 'src/a.ts', content: '+1' } };
const MOVED = { tool: 'Edit', input: { changes: [{ kind: 'move', path: 'src/a.ts', to: 'vite.config.ts' }] } };

function setup() {
  const approvals = new Approvals('/project', () => {});
  const requests = new CurrentRequests(approvals.of('r', NO_RULES));
  let now: typeof FIRST | typeof MOVED | null = FIRST;
  const answer = requests.ask(() => now);
  const change = (to: typeof now) => {
    now = to;
    requests.changed();
  };
  return { approvals, answer, change, card: () => approvals.list().at(0) };
}
const soon = () => new Promise((resolve) => setImmediate(resolve));

describe('CurrentRequests', () => {
  it('asks once for a request that stays as it is, and keeps its card when nothing asked about changed', async () => {
    const { approvals, answer, change, card } = setup();
    const id = card()?.id;
    change(FIRST);
    await soon();
    expect(card()?.id).toBe(id);
    approvals.answer(String(id), true);
    await expect(answer).resolves.toBe(true);
  });

  it('takes back the card of a request that changed, and asks about what it is now', async () => {
    const { approvals, answer, change, card } = setup();
    const first = String(card()?.id);
    change(MOVED);
    // A yes on its way to the old card finds nothing to answer.
    expect(approvals.answer(first, true)).toBe(false);
    await soon();
    expect(approvals.list()).toHaveLength(1);
    expect(card()?.detail).toBe('Move: src/a.ts → vite.config.ts');
    approvals.answer(String(card()?.id), false);
    await expect(answer).resolves.toBe(false);
  });

  it('never gives a yes for one version to the next, though the change comes right behind the yes', async () => {
    const { approvals, answer, change, card } = setup();
    approvals.answer(String(card()?.id), true);
    change(MOVED);
    await soon();
    expect(card()?.detail).toBe('Move: src/a.ts → vite.config.ts');
    approvals.answer(String(card()?.id), true);
    await expect(answer).resolves.toBe(true);
  });

  it('asks nobody once it has become something that needs no yes', async () => {
    const { approvals, answer, change } = setup();
    change(null);
    await expect(answer).resolves.toBe(true);
    expect(approvals.list()).toEqual([]);
  });

  it('is over with the run', async () => {
    const { approvals, answer, change } = setup();
    approvals.endRun('r', 'over');
    change(MOVED);
    await expect(answer).resolves.toBe(false);
    expect(approvals.list()).toEqual([]);
  });
});
