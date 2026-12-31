import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Metafile } from 'esbuild';
import { afterAll, describe, expect, it } from 'vitest';
import { AUDIT_ARGS, type AuditReport, installedOptional, shippedIn, shippedProblems } from './shippedAudit.ts';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'canvas-shipped-'));
afterAll(() => fs.rmSync(root, { recursive: true, force: true }));

const install = (folder: string, name: string, version: string) => {
  fs.mkdirSync(path.join(root, folder), { recursive: true });
  fs.writeFileSync(path.join(root, folder, 'package.json'), JSON.stringify({ name, version }));
};
install('node_modules/parse5', 'parse5', '8.1.1');
install('node_modules/@hono/node-server', '@hono/node-server', '2.1.6');
install('node_modules/outer/node_modules/inner', 'inner', '1.0.0');
install('node_modules/inner', 'inner', '2.0.0');
install('node_modules/unused', 'unused', '1.0.0');

/** As esbuild says it: what each output took from each input. */
const bundle = (inputs: Record<string, number>): Metafile => ({
  inputs: {},
  outputs: {
    'dist/out.js': {
      bytes: 0,
      inputs: Object.fromEntries(Object.entries(inputs).map(([file, bytesInOutput]) => [file, { bytesInOutput }])),
      imports: [],
      exports: [],
    },
  },
});

describe('shippedIn', () => {
  it('names each package once, scoped and nested ones too', () => {
    const metafile = bundle({
      'src/shell/App.tsx': 10,
      'node_modules/parse5/dist/index.js': 10,
      'node_modules/parse5/dist/parser/index.js': 10,
      'node_modules/@hono/node-server/dist/index.mjs': 10,
      'node_modules/outer/node_modules/inner/index.js': 10,
      'node_modules/inner/index.js': 10,
    });
    expect(shippedIn(metafile, root)).toEqual([
      { name: '@hono/node-server', version: '2.1.6' },
      { name: 'inner', version: '1.0.0' },
      { name: 'inner', version: '2.0.0' },
      { name: 'parse5', version: '8.1.1' },
    ]);
  });

  it('leaves out a package the bundler read and took nothing from', () => {
    expect(shippedIn(bundle({ 'node_modules/unused/index.js': 0 }), root)).toEqual([]);
  });

  it('keeps a stylesheet, whose bytes a bundler may not count', () => {
    install('node_modules/styled', 'styled', '1.0.0');
    expect(shippedIn(bundle({ 'node_modules/styled/a.css': 0 }), root)).toEqual([{ name: 'styled', version: '1.0.0' }]);
  });
});

const warning = (name: string, severity: string) => ({
  name,
  severity,
  via: [{ title: `${name} is open`, url: `https://example.com/${name}`, severity }],
});

describe('installedOptional', () => {
  it('names each optional dependency at the version installed, as people who install the package get it', () => {
    install('node_modules/playwright-core', 'playwright-core', '1.64.1');
    fs.writeFileSync(
      path.join(root, 'package.json'),
      JSON.stringify({ optionalDependencies: { 'playwright-core': '^1.64.1' } }),
    );
    expect(installedOptional(root)).toEqual([{ name: 'playwright-core', version: '1.64.1' }]);
  });
});

describe('the audit npm is asked for', () => {
  it('takes in dev and optional packages, whatever the environment omits, and goes to the network', () => {
    expect(AUDIT_ARGS).toEqual(['audit', '--json', '--include=dev', '--include=optional', '--offline=false']);
  });
});

/** As `npm audit --json` answers: what was found, and how many packages were looked at. */
const report = (vulnerabilities: AuditReport['vulnerabilities'], total = 333): AuditReport => ({
  vulnerabilities,
  metadata: { dependencies: { total } },
});

describe('shippedProblems', () => {
  const shipped = [{ name: 'parse5', version: '7.3.0' }];

  it('counts a warning about a shipped package at any level', () => {
    for (const level of ['info', 'low', 'moderate', 'high', 'critical']) {
      const audit = report({ parse5: warning('parse5', level) });
      expect(shippedProblems(shipped, audit)).toEqual([
        `parse5 7.3.0: ${level}: parse5 is open (https://example.com/parse5)`,
      ]);
    }
  });

  it('does not count one about a package that is not shipped', () => {
    expect(shippedProblems(shipped, report({ vite: warning('vite', 'critical') }))).toEqual([]);
  });

  it('does not count a package listed only for using one that has a warning', () => {
    const audit = report({ parse5: { name: 'parse5', severity: 'high', via: ['entities'] } });
    expect(shippedProblems(shipped, audit)).toEqual([]);
  });

  it('refuses an answer that is not a report, so no network is never a pass', () => {
    expect(() => shippedProblems(shipped, {} as AuditReport)).toThrow(/audit/i);
  });

  it('refuses a report that looked at no package', () => {
    expect(() => shippedProblems(shipped, report({}, 0))).toThrow(/no package/i);
    expect(() => shippedProblems(shipped, { vulnerabilities: {} })).toThrow(/no package/i);
  });
});
