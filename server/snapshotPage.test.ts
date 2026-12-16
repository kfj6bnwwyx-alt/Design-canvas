import { createHash } from 'node:crypto';
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';
import { asChecked, inspectableSnapshot, readerScript, type SnapshotInspector } from './snapshotPage.ts';

const CODE = '(()=>{var tag=document.currentScript;window.__r=1})();';
const script = readerScript(CODE);
if (!script) throw new Error('the test inspector must be a script');
const inspector: SnapshotInspector = { script, board: 'http://localhost:4410' };
const tagOf = `<script data-canvas-board="${inspector.board}" data-canvas-snapshot="">${CODE}</script>`;

const scripts = (html: string) => html.match(/<script[^>]*>/g) ?? [];

describe('inspectableSnapshot', () => {
  it('carries one script, the inspector that reads, first in the head, naming the board', () => {
    const out = inspectableSnapshot(
      '<!doctype html><html><head><title>T</title></head><body><p>hi</p></body></html>',
      inspector,
    );
    expect(out).not.toBeNull();
    expect(scripts(out ?? '')).toEqual([`<script data-canvas-board="${inspector.board}" data-canvas-snapshot="">`]);
    expect(out).toContain(`<head>${tagOf}<title>T</title>`);
    expect(out).toContain('<p>hi</p>');
  });

  it('leaves every script of the page itself out, and what could run one', () => {
    const out =
      inspectableSnapshot(
        `<!doctype html><head><script>steal()</script><script src="https://evil.example/x.js"></script></head>
         <body onload="steal()"><a href="javascript:steal()">x</a><img src=x onerror="steal()">
         <script data-canvas-board="https://evil.example">${CODE}</script></body>`,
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

describe('readerScript', () => {
  it('hashes exactly the text it gives, as a script-src source', () => {
    const made = readerScript('a();\r\nb();');
    expect(made?.code).toBe('a();\nb();');
    const sum = createHash('sha256')
      .update(made?.code ?? '', 'utf8')
      .digest('base64');
    expect(made?.hash).toBe(`'sha256-${sum}'`);
  });

  it('writes </script and <!-- so the parser takes neither for markup, and the code means what it did', () => {
    const source = 'window.a="</script><b>";window.b=/<\\/script/.source;window.c="<!--";window.d=`</SCRIPT x`;';
    const made = readerScript(source);
    expect(made?.code).not.toMatch(/<\/script|<!--/i);
    const run = (code: string) => {
      const window: Record<string, unknown> = {};
      vm.runInNewContext(code, { window });
      return window;
    };
    expect(run(made?.code ?? '')).toEqual(run(source));
  });

  it('is nothing for text a parser would change', () => {
    expect(readerScript('a();\0b();')).toBeNull();
  });

  it('is served between the tags as hashed, whatever the page around it holds', () => {
    const out = inspectableSnapshot('<p>--></p><!-- </script> -->', inspector) ?? '';
    expect(out).toContain(tagOf);
    expect(asChecked(out, inspector)).toBe(true);
  });
});

describe('asChecked', () => {
  const good = `<html><head>${tagOf}</head><body></body></html>`;

  it('accepts the page as made', () => {
    expect(asChecked(good, inspector)).toBe(true);
  });

  it('refuses a second script, a changed tag, a tag that is not first, and one for another board', () => {
    expect(asChecked(good.replace('</body>', '<script>1</script></body>'), inspector)).toBe(false);
    expect(asChecked(good.replace(' data-canvas-snapshot=""', ' async'), inspector)).toBe(false);
    expect(asChecked(good.replace('window.__r=1', 'window.__r=2'), inspector)).toBe(false);
    expect(asChecked(good.replace(CODE, `${CODE}${CODE}`), inspector)).toBe(false);
    expect(asChecked(good.replace('<script ', `<script src="http://localhost/x.js" `), inspector)).toBe(false);
    expect(asChecked(good.replace('<head>', '<head><meta charset="utf-8">'), inspector)).toBe(false);
    expect(asChecked(good, { ...inspector, board: 'http://localhost:9' })).toBe(false);
  });

  it('refuses a page that parses differently once written out', () => {
    expect(asChecked(good.replace('<body>', '<body><p><div>'), inspector)).toBe(false);
  });
});
