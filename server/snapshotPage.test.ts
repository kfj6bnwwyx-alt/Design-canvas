import { describe, expect, it } from 'vitest';
import { asChecked, inspectableSnapshot, type SnapshotInspector } from './snapshotPage.ts';

const inspector: SnapshotInspector = {
  script: 'http://localhost:4430/__canvas-snapshot-inspector.js',
  board: 'http://localhost:4410',
};

const scripts = (html: string) => html.match(/<script[^>]*>/g) ?? [];

describe('inspectableSnapshot', () => {
  it('carries one script, the inspector that reads, first in the head, naming the board', () => {
    const out = inspectableSnapshot(
      '<!doctype html><html><head><title>T</title></head><body><p>hi</p></body></html>',
      inspector,
    );
    expect(out).not.toBeNull();
    expect(scripts(out ?? '')).toEqual([
      `<script src="${inspector.script}" data-canvas-board="${inspector.board}" defer="" data-canvas-snapshot="">`,
    ]);
    expect(out).toMatch(/<head><script [^>]*><\/script><title>T<\/title>/);
    expect(out).toContain('<p>hi</p>');
  });

  it('leaves every script of the page itself out, and what could run one', () => {
    const out =
      inspectableSnapshot(
        `<!doctype html><head><script>steal()</script><script src="https://evil.example/x.js"></script></head>
         <body onload="steal()"><a href="javascript:steal()">x</a><img src=x onerror="steal()">
         <script src="${inspector.script}" data-canvas-board="https://evil.example"></script></body>`,
        inspector,
      ) ?? '';
    expect(scripts(out)).toHaveLength(1);
    expect(out).toContain(`data-canvas-board="${inspector.board}"`);
    expect(out).not.toMatch(/evil\.example\/x|onload=|onerror=|javascript:/);
  });

  it('puts the tag in a page with no head, and in one a script put the head after', () => {
    for (const page of ['<p>bare</p>', '<script>1</script><head><title>late</title></head>']) {
      const out = inspectableSnapshot(page, inspector) ?? '';
      expect(asChecked(out, inspector)).toBe(true);
    }
  });

  it('keeps the page’s links inert, as a snapshot’s are', () => {
    const out = inspectableSnapshot('<a href="https://evil.example/">out</a>', inspector) ?? '';
    expect(out).toContain('<a data-off-href="https://evil.example/">out</a>');
  });

  it('is still one script when a page too deep to check is shown as the notice', () => {
    const out = inspectableSnapshot('<div>'.repeat(50_000), inspector) ?? '';
    expect(out).toContain('This snapshot couldn’t be shown');
    expect(scripts(out)).toHaveLength(1);
  });
});

describe('asChecked', () => {
  const good = `<html><head><script src="${inspector.script}" data-canvas-board="${inspector.board}" defer="" data-canvas-snapshot=""></script></head><body></body></html>`;

  it('accepts the page as made', () => {
    expect(asChecked(good, inspector)).toBe(true);
  });

  it('refuses a second script, a changed tag, a tag that is not first, and one for another board', () => {
    expect(asChecked(good.replace('</body>', '<script>1</script></body>'), inspector)).toBe(false);
    expect(asChecked(good.replace(' defer=""', ' async'), inspector)).toBe(false);
    expect(asChecked(good.replace('<head>', '<head><meta charset="utf-8">'), inspector)).toBe(false);
    expect(asChecked(good, { ...inspector, board: 'http://localhost:9' })).toBe(false);
  });

  it('refuses a page that parses differently once written out', () => {
    expect(asChecked(good.replace('<body>', '<body><p><div>'), inspector)).toBe(false);
  });
});
