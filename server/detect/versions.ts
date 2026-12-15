import path from 'node:path';
import type { PackageVersion, PackageVersions, VersionedPackage } from '../../src/shared/project.ts';
import { readJson } from './files.ts';

/** The npm package that says which version of each is in use. */
const PACKAGES: Record<VersionedPackage, string> = {
  react: 'react',
  vue: 'vue',
  angular: '@angular/core',
  bootstrap: 'bootstrap',
};

/** The first version a range names (`^18.2.0` is `18.2.0`), or null for `latest`, `workspace:*` and the like. */
export function versionIn(range: unknown): string | null {
  return typeof range === 'string' ? (/\d+(?:\.\d+){0,2}/.exec(range)?.[0] ?? null) : null;
}

async function versionOf(root: string, name: string, deps: Record<string, unknown>): Promise<PackageVersion | null> {
  const installed = versionIn((await readJson(path.join(root, 'node_modules', name, 'package.json')))?.version);
  if (installed) return { version: installed, installed: true };
  const declared = versionIn(deps[name]);
  return declared ? { version: declared, installed: false } : null;
}

/**
 * The versions of React, Vue, Angular and Bootstrap: the installed package's own package.json when node_modules has
 * it, else the first version of the range package.json declares. Read as text, never run.
 */
export async function detectVersions(root: string, deps: Record<string, unknown>): Promise<PackageVersions> {
  const found: PackageVersions = {};
  for (const [key, name] of Object.entries(PACKAGES) as [VersionedPackage, string][]) {
    if (!(name in deps)) continue;
    const version = await versionOf(root, name, deps);
    if (version) found[key] = version;
  }
  return found;
}

const LABELS: Record<VersionedPackage, string> = {
  react: 'React',
  vue: 'Vue',
  angular: 'Angular',
  bootstrap: 'Bootstrap',
};

/** One line of what was found, for the notes: `React 18.3.1 (installed), Vue 3.4.0 (from package.json's range)`. */
export function versionsNote(versions: PackageVersions): string | null {
  const parts = (Object.keys(PACKAGES) as VersionedPackage[]).flatMap((key) => {
    const v = versions[key];
    return v ? [`${LABELS[key]} ${v.version} (${v.installed ? 'installed' : "from package.json's range"})`] : [];
  });
  return parts.length ? `Versions: ${parts.join(', ')}.` : null;
}
