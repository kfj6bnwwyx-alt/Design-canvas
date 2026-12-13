import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { boardSheets, opticalSize, viewerSheets } from './zoomStyle.ts';

const boardRules = (z: number) => boardSheets(z).sizes;
const viewerRules = (z: number) => viewerSheets(z).sizes;

/** The declarations of the rule for exactly this selector. */
const rule = (css: string, selector: string) => {
  const start = css.indexOf(`${selector} {`);
  if (start < 0) throw new Error(`no rule for ${selector}`);
  return css.slice(start + selector.length + 2, css.indexOf('}', start)).trim();
};

describe('at the lowest zoom', () => {
  it('writes finite rules, keeping lines and outlines their width on screen', () => {
    const z = 0.01;
    const css = boardRules(z) + viewerRules(z) + boardSheets(z).optical;
    expect(css).not.toMatch(/NaN|Infinity|e[+-]\d/);
    expect(rule(boardRules(z), '.connector-line')).toBe('stroke-width: 200px;');
    // A label is as wide on screen as its screen, so it never reaches over the next one's; what doesn't fit is cut.
    expect(rule(boardRules(z), '.device-label')).toBe('transform: scale(100); max-width: calc(1%);');
    // Every part beside the name gives way, the name last.
    expect(boardRules(z)).toContain(
      '@container screen (width < 15000px) { .device-label .device-meta { display: none; } }',
    );
  });
});

describe('boardRules', () => {
  it('keeps lines and outlines their width on screen', () => {
    // A spread shadow, which Chrome doesn't round to whole px as it does an outline's width.
    expect(rule(boardRules(0.5), '.device')).toBe('box-shadow: 0 0 0 2px var(--device-line), var(--device-shadow);');
    expect(rule(boardRules(4), '.device.is-selected, .device.is-link-target')).toBe(
      'box-shadow: 0 0 0 0.5px var(--device-line), var(--device-shadow);',
    );
    expect(rule(boardRules(0.25), '.connector-line')).toBe('stroke-width: 8px;');
    expect(rule(boardRules(4), '.note.is-selected, .note.is-link-target')).toBe(
      'outline-width: 0.5px; outline-offset: 0.5px;',
    );
  });

  it("sets the ring round a screen's edge 2px out on screen, and half a pixel in at the right and bottom only, its left and top a hair outside the page", () => {
    expect(rule(boardRules(0.5), '.device::before')).toBe('--edge: 4px; --in: 1px; --hair: 0.02px;');
  });

  it('scales a screen name back by the zoom, as wide on screen as its screen', () => {
    expect(rule(boardRules(0.1), '.device-label')).toBe('transform: scale(10); max-width: calc(10%);');
    expect(rule(boardRules(2), '.device-label')).toBe('transform: scale(0.5); max-width: calc(200%);');
  });

  it('lets a name bar give up the size, then the held mark, as its screen gets narrow on screen', () => {
    // A screen 150 px across on screen at a zoom of 0.1 is 1500 px wide.
    const rules = boardRules(0.1);
    expect(rules).toContain('@container screen (width < 1500px) { .device-label .device-meta { display: none; } }');
    expect(rules).toContain(
      '@container screen (width < 1200px) { .device-name:has(+ .device-path) { display: none; } }',
    );
    expect(rules).toContain('@container screen (width < 900px) { .device-held { display: none; } }');
    expect(boardRules(2)).toContain('@container screen (width < 75px) { .device-label .device-meta');
  });

  it('keeps the edges that drag centred on the edge, 10px across on screen', () => {
    expect(rule(boardRules(0.5), '.device-height')).toBe('transform: scaleY(2) translateY(50%);');
    expect(rule(boardRules(0.5), '.doc-card-width')).toBe('transform: scaleX(2) translateX(50%);');
  });

  it("gives a snapshot's tag its inset on screen, and the width left of the screen", () => {
    expect(rule(boardRules(0.5), '.device-snapshot-tag')).toBe(
      'transform: scale(2) translate(8px, 8px); max-width: calc(50% - 16px);',
    );
  });

  it('writes finite numbers at the zoom limits', () => {
    for (const z of [0.1, 0.33, 4]) expect(viewerRules(z)).not.toMatch(/NaN|Infinity|\de-\d/);
  });
});

describe('opticalSize', () => {
  it("cuts a name as the font was cut for its size in world px, only where the font's cut changes", () => {
    expect(opticalSize(11, 1)).toBeNull();
    expect(opticalSize(11, 0.65)).toBeNull();
    expect(opticalSize(11, 0.5)).toBe(22);
    expect(opticalSize(11, 0.39)).toBe(28);
    expect(opticalSize(11, 0.1)).toBe(28);
  });

  it('writes no rule where the font is cut as it is at its own size', () => {
    expect(boardSheets(1).optical).toBe('');
    expect(boardSheets(0.1).optical).toBe(boardSheets(0.2).optical);
    expect(boardSheets(0.5).optical).toContain('"opsz" 22');
  });

  it('spaces the letters as the font was at the size the text stood for, where it was measured', () => {
    const tracking = { 11: { sizes: [2, 11, 22], em: [0.034, 0, -0.018] }, 12: { sizes: [3, 12], em: [0.03, 0] } };
    expect(boardSheets(4, tracking).optical).toBe('.device-label, .device-snapshot-tag { letter-spacing: 0.032em; }\n');
    expect(boardSheets(0.5, tracking).optical).toBe(
      '.device-label, .device-snapshot-tag { font-variation-settings: "opsz" 22; letter-spacing: -0.018em; }\n',
    );
    expect(viewerSheets(4, tracking).optical).toContain('.device-notice { letter-spacing: 0.03em; }');
  });
});

describe('viewerRules', () => {
  it("adds the viewer's own to the board's", () => {
    const css = viewerRules(0.5);
    expect(css).toContain(boardRules(0.5));
    expect(rule(css, '.device-aside')).toBe('transform: scale(2) translateY(6px); max-width: calc(50%);');
    expect(rule(css, '.device-notice')).toBe(
      'transform: translate(-50%, -50%) scale(2); max-width: min(280px, calc(46%));',
    );
  });
});

describe('the stylesheets', () => {
  it('leave sizes that follow the zoom to these rules, not to a variable the whole world inherits', () => {
    const root = join(__dirname, '..');
    for (const dir of ['shell', 'viewer']) {
      for (const name of readdirSync(join(root, dir)).filter((n) => n.endsWith('.css'))) {
        expect(readFileSync(join(root, dir, name), 'utf8'), `${dir}/${name}`).not.toContain('var(--z)');
      }
    }
  });
});
