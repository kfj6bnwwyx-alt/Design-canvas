// `npm run audit:shipped`: fails for a known problem, of any level, in a package whose code is in what `npm pack`
// carries. What ships is what the bundlers say they included (scripts/bundled.mjs), not what package.json lists, since
// everything but playwright-core is a dev dependency and bundled; playwright-core is installed beside the package as an
// optional dependency, so it's audited too. Run after a build; it asks npm, so needs the network.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Metafile } from 'esbuild';
import { readRecords, shippedPackages } from './bundled.mjs';

export interface Shipped {
  name: string;
  version: string;
}

/** As much of `npm audit --json` as is read. `via` names a dependency, or is an advisory of the package's own. */
export interface AuditReport {
  vulnerabilities: Record<
    string,
    { name: string; severity: string; via: (string | { title: string; url: string; severity: string })[] }
  >;
  metadata?: { dependencies?: { total?: number } };
}

/** Said outright, so an environment that omits dev packages or works offline can't make the audit look at nothing. */
export const AUDIT_ARGS = ['audit', '--json', '--include=dev', '--include=optional', '--offline=false'];

const ROOT = fileURLToPath(new URL('..', import.meta.url));

/** Each package whose code is in the outputs, once for each version (bundled.mjs, which the notices read too). */
export const shippedIn = (metafile: Metafile, root = ROOT): Shipped[] =>
  shippedPackages(metafile, root).map(({ name, version }) => ({ name, version }));

/** The package's optional dependencies, which the people who install it get, at the versions installed here. */
export function installedOptional(root = ROOT): Shipped[] {
  const { optionalDependencies = {} } = JSON.parse(fs.readFileSync(path.resolve(root, 'package.json'), 'utf8'));
  return Object.keys(optionalDependencies).map((name) => {
    const manifest = path.resolve(root, 'node_modules', name, 'package.json');
    return { name, version: JSON.parse(fs.readFileSync(manifest, 'utf8')).version };
  });
}

/** One line for each advisory against a shipped package. Throws for an answer that isn't a report of an audit. */
export function shippedProblems(shipped: Shipped[], audit: AuditReport): string[] {
  if (!audit.vulnerabilities) throw new Error(`npm audit gave no report: ${JSON.stringify(audit).slice(0, 500)}`);
  if (!audit.metadata?.dependencies?.total) throw new Error('npm audit looked at no package at all.');
  return shipped.flatMap(({ name, version }) =>
    (audit.vulnerabilities[name]?.via ?? [])
      .filter((via) => typeof via !== 'string')
      .map((via) => `${name} ${version}: ${via.severity}: ${via.title} (${via.url})`),
  );
}

/** npm exits with 1 when it finds anything, so its answer is read whatever it exits with. */
function npmAudit(): AuditReport {
  const run = spawnSync('npm', AUDIT_ARGS, { cwd: ROOT, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 });
  if (!run.stdout) throw new Error(`npm audit said nothing: ${run.error?.message ?? run.stderr}`);
  return JSON.parse(run.stdout);
}

async function main() {
  const inBundles = shippedIn(await readRecords());
  if (!inBundles.length) throw new Error('The build records name no package at all.');
  const shipped = [...inBundles, ...installedOptional()];
  const problems = shippedProblems(shipped, npmAudit());
  console.log(`${shipped.length} packages ship: ${shipped.map((p) => `${p.name}@${p.version}`).join(' ')}`);
  console.log(problems.length ? `\n${problems.join('\n')}` : 'None has a known problem.');
  process.exitCode = problems.length ? 1 : 0;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
