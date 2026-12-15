import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { detectVersions, versionIn, versionsNote } from './versions.ts';

const made: string[] = [];

afterEach(async () => {
  for (const dir of made.splice(0)) await fs.rm(dir, { recursive: true, force: true });
});

async function folder(installed: Record<string, string> = {}): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'canvas-versions-'));
  made.push(dir);
  for (const [name, version] of Object.entries(installed)) {
    await fs.mkdir(path.join(dir, 'node_modules', name), { recursive: true });
    await fs.writeFile(path.join(dir, 'node_modules', name, 'package.json'), JSON.stringify({ version }));
  }
  return dir;
}

describe('versionIn', () => {
  it('takes the first version a range names', () => {
    expect(versionIn('^18.2.0')).toBe('18.2.0');
    expect(versionIn('~5.3')).toBe('5.3');
    expect(versionIn('>=3 <4')).toBe('3');
    expect(versionIn('latest')).toBeNull();
    expect(versionIn('workspace:*')).toBeNull();
    expect(versionIn(18)).toBeNull();
  });
});

describe('detectVersions', () => {
  it('prefers the installed package to the declared range', async () => {
    const dir = await folder({ react: '18.3.1' });
    const found = await detectVersions(dir, { react: '^18.0.0', vue: '~3.4.1', bootstrap: 'latest', lodash: '4' });
    expect(found).toEqual({
      react: { version: '18.3.1', installed: true },
      vue: { version: '3.4.1', installed: false },
    });
  });

  it('reads Angular from @angular/core, in a scope folder', async () => {
    const dir = await folder({ '@angular/core': '20.2.0' });
    expect(await detectVersions(dir, { '@angular/core': '^20.0.0' })).toEqual({
      angular: { version: '20.2.0', installed: true },
    });
  });

  it('ignores an installed package the project does not depend on', async () => {
    expect(await detectVersions(await folder({ vue: '3.0.0' }), {})).toEqual({});
  });
});

describe('versionsNote', () => {
  it('says where each came from, and nothing when there are none', () => {
    expect(
      versionsNote({
        react: { version: '18.3.1', installed: true },
        bootstrap: { version: '5.3.0', installed: false },
      }),
    ).toBe("Versions: React 18.3.1 (installed), Bootstrap 5.3.0 (from package.json's range).");
    expect(versionsNote({})).toBeNull();
  });
});
