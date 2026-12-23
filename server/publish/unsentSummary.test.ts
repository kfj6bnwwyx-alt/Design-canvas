import { describe, expect, it } from 'vitest';
import { describeUnsent } from './unsentSummary.ts';

const labels = { s1: 'Home (/)', s2: 'Pricing' };

describe('describeUnsent', () => {
  it('names each screen that wears edits, with its count', () => {
    const out = describeUnsent({
      report: {
        applied: [
          { screen: 's1', changes: 1 },
          { screen: 's2', changes: 3 },
        ],
        notApplied: [],
        insideDrafts: [],
        tokens: 0,
      },
      edits: 2,
      labels,
    });
    expect(out).toContain('Home (/) (1 change), Pricing (3 changes)');
    expect(out).toContain('(2 edits)');
    expect(out).not.toContain('Not shown');
  });

  it('falls back to the id for a screen with no label, in both lists', () => {
    const out = describeUnsent({
      report: {
        applied: [{ screen: 'gone', changes: 1 }],
        notApplied: ['also-gone', 's2'],
        insideDrafts: [],
        tokens: 0,
      },
      edits: 1,
      labels,
    });
    expect(out).toContain('gone (1 change)');
    expect(out).toContain('Not shown, since a live page can’t wear them: also-gone, Pricing.');
  });

  it('says why nothing is published when edits exist but none belongs to the board', () => {
    expect(
      describeUnsent({ report: { applied: [], notApplied: [], insideDrafts: [], tokens: 0 }, edits: 2, labels }),
    ).toContain('none belongs to a picture or a draft');
  });

  it('says there are none when there are none, and always that variants are not published', () => {
    const out = describeUnsent({
      report: { applied: [], notApplied: [], insideDrafts: [], tokens: 0 },
      edits: 0,
      labels,
    });
    expect(out).toContain('There are no edits not yet sent');
    expect(out.endsWith('A variant’s own edits are never published.')).toBe(true);
  });
});

describe('describeUnsent, with token edits', () => {
  it('says how many of the edits change a design token', () => {
    const report = { applied: [{ screen: 's1', changes: 2 }], notApplied: [], insideDrafts: [], tokens: 1 };
    expect(describeUnsent({ report, edits: 3, labels })).toContain(
      '1 token change is among them, on every picture and draft but a variant’s.',
    );
    expect(describeUnsent({ report: { ...report, tokens: 0 }, edits: 3, labels })).not.toContain('token');
  });
});
